// How many settings people have to understand, read from what is really there: the rows of a drawn page, and the keys of a
// schema. The names stand in `scripts/quality/settings.txt`; `FEW_SETTINGS=write` before a test writes what it finds.
// That the list doesn't grow unasked is held by the commit check (`scripts/quality/fewer.ts`).

import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../../../scripts/quality/settings.txt", import.meta.url);

/** What a test says when the list is another one. */
export const CHANGED =
	"Run this test once with FEW_SETTINGS=write; a longer list needs its reason in the commit (CONTRIBUTING.md).";

/** What the list says of `part`, for a test to compare; written anew where that was asked for. */
export function listed(part: string, names: readonly string[]): readonly string[] {
	const start = `${part} | `;
	const lines = readFileSync(FILE, "utf8")
		.split("\n")
		.filter((line) => line !== "");
	const mine = lines.filter((line) => line.startsWith(start)).map((line) => line.slice(start.length));
	if (process.env.FEW_SETTINGS !== "write") return mine;
	const others = lines.filter((line) => !line.startsWith(start));
	// Each part keeps the order of its page; the parts stand by their names.
	const all = [...others, ...names.map((name) => `${start}${name}`)];
	const partOf = (line: string) => line.slice(0, line.indexOf(" | "));
	writeFileSync(FILE, `${all.toSorted((a, b) => partOf(a).localeCompare(partOf(b))).join("\n")}\n`);
	return names;
}

const FOLD = 'section > div > button[aria-expanded="false"]';
const ROW = "li, fieldset[aria-label], [role=radiogroup]";
const CONTROL = "button, a[href], input, textarea, [role=switch], [role=combobox], [role=radio]";

/**
 * Opens every fold in `root`, then names each row by where it stands: `Steps > Coding > Longest time`. Whatever somebody
 * can press or fill in outside of a row counts as one, so nothing escapes the list by looking different.
 */
export async function rowsIn(root: Element, press: (button: Element) => Promise<unknown>): Promise<readonly string[]> {
	for (let fold = root.querySelector(FOLD); fold !== null; fold = root.querySelector(FOLD)) await press(fold);
	const controls = [...root.querySelectorAll(CONTROL)].filter(
		(control) => control.closest(ROW) === null && !control.matches("section > div > button[aria-expanded]"),
	);
	const rows = [...root.querySelectorAll(ROW)].filter(
		(row) => row.querySelector(CONTROL) !== null || textsIn(row).length > 1,
	);
	const names = [...rows, ...controls].map((row) => [...placesOf(row, root), labelOf(row)].join(" > "));
	// A number in a label is the sample's.
	return [...new Set(names.map((name) => name.replaceAll(/\d+/g, "N")))];
}

function placesOf(row: Element, root: Element): readonly string[] {
	const places: string[] = [];
	for (let at = row.parentElement; at !== null && at !== root; at = at.parentElement) {
		if (!at.matches("section")) continue;
		places.unshift(at.getAttribute("aria-label") ?? textsIn(at.querySelector(":scope > div > button"))[0] ?? "");
	}
	return places.filter((place) => place !== "");
}

function labelOf(row: Element): string {
	const inside = row.querySelector("[aria-label]")?.getAttribute("aria-label");
	return row.getAttribute("aria-label") ?? textsIn(row)[0] ?? inside ?? "without a name";
}

/** The words in `element`, piece by piece: a row begins with its label. */
function textsIn(element: Element | null): readonly string[] {
	if (element === null) return [];
	const pieces: string[] = [];
	const texts = element.ownerDocument.createTreeWalker(element, 4);
	for (let text = texts.nextNode(); text !== null; text = texts.nextNode())
		pieces.push(text.textContent?.trim() ?? "");
	return pieces.filter((piece) => piece !== "");
}

/** A schema as it is stored and sent, which is JSON Schema. */
type JsonSchema = {
	readonly properties?: Readonly<Record<string, JsonSchema>>;
	readonly items?: JsonSchema;
	readonly anyOf?: readonly JsonSchema[];
};

/** The fields somebody can write into a file of `schema`, each by its path; `[]` stands for each entry of a list. */
export function keysOf(schema: object): readonly string[] {
	const json: JsonSchema = JSON.parse(JSON.stringify(schema));
	return keysIn(json, "");
}

function keysIn(schema: JsonSchema, path: string): readonly string[] {
	const named = Object.entries(schema.properties ?? {});
	const inside = [
		...named.flatMap(([name, each]) => keysIn(each, path === "" ? name : `${path}.${name}`)),
		...(schema.items === undefined ? [] : keysIn(schema.items, `${path}[]`)),
		...(schema.anyOf ?? []).flatMap((each) => keysIn(each, path)),
	];
	const deeper = [...new Set(inside)].filter((key) => key !== path);
	return deeper.length > 0 ? deeper : [path];
}
