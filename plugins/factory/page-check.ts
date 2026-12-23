// What the factory's script said in the pages of a review, read from its folder when it hands in its report, and what of
// it is new. The answers are a stranger's word, as the pages are: they are bounded before anything reads them.

import { arr, type Context, int, obj, str } from "@earendil-works/pi-roam/v1";
import { objectIn } from "../shared/json.ts";
import { type Looked, MOST_FAULTS, type NewFault, newFaults } from "./engine/page-faults.ts";
import type { HandedIn } from "./engine/reports.ts";
import { fits } from "./fits.ts";
import { type Folder, fileIn, refused } from "./inside-folder.ts";

const BYTES_MAX = 512 * 1024;
/** A scroll bar takes some of the width. */
const NEARLY = 20;

const Name = str({ max: 40 });
const Steps = arr(obj({ element: Name, id: Name, classes: arr(Name, { max: 2 }) }), { max: 4 });
/** What the script answers (`Looked`): both rounds, each a list of faults. */
const Answer = obj({
	width: int({ min: 0, max: 100_000 }),
	rounds: arr(arr(obj({ rule: Name, steps: Steps }), { max: MOST_FAULTS }), { min: 2, max: 2 }),
});

type Looks = NonNullable<HandedIn["review"]["seen"]>;

/** What the pages of `looks` have that they didn't have before, as far as the script ran there. */
export async function faultsIn(folder: Folder, looks: Looks, ctx: Context) {
	const faults: (Omit<NewFault, "at"> & { at: string[] })[] = [];
	for (const { page, width, checked } of looks) {
		if (checked === undefined) continue;
		const before = await answerIn(folder, checked.before, width, ctx);
		const after = await answerIn(folder, checked.after, width, ctx);
		faults.push(...newFaults({ page, width }, before, after).map((fault) => ({ ...fault, at: [...fault.at] })));
	}
	return faults;
}

async function answerIn(folder: Folder, path: string, width: number, ctx: Context): Promise<Looked> {
	const bytes = await fileIn(
		folder,
		path,
		{ most: BYTES_MAX, tooLarge: "any answer of the page check: write it into the file as it is." },
		ctx,
	);
	const said = objectIn(new TextDecoder().decode(bytes));
	if (!fits(Answer, said))
		throw refused(`${path} isn't what the page check answered: write its answer into the file as it is.`);
	if (Math.abs(said.width - width) > NEARLY)
		throw refused(
			`${path} is from a page ${said.width} pixels wide, not ${width}: run the page check at that width.`,
		);
	return said;
}
