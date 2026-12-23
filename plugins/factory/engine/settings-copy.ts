// The copy a factory keeps of its settings beside its clones, so that deleting it loses none: the files that "Save as
// files" makes, in a folder of its own that only its user may open. It is written beside the last one and then takes its
// place, so there is always a whole one. Anything on that machine could have changed it: whoever reads it shows it first.

import type { TextFile } from "./code-repository.ts";
import {
	exists,
	filesBelow,
	makeFolder,
	makePrivateFolder,
	moveFolder,
	readStart,
	removeFolder,
	writeText,
} from "./gh.ts";
import type { RunProgram } from "./run.ts";

const COPIES = ".factory-settings";
const WRITTEN = "written";
const OLD = ".old";

/** A factory's id; with `.old` the copy before, where a stop came before the new one took its place. */
const FROM = /^([\w-]+)(\.old)?$/;

/** More than any of its files has. */
const BYTES_MOST = 200_000;

export type Copy = {
	/** The factory it is of. */
	readonly from: string;
	readonly writtenAt: number;
	readonly files: readonly TextFile[];
};

/** Puts `copy` below `root` in the place of the one before it. */
export async function writeCopy(run: RunProgram, root: string, { from, writtenAt, files }: Copy): Promise<void> {
	const at = `${root}/${COPIES}/${from}`;
	const fresh = `${at}.new`;
	await makePrivateFolder(run, `${root}/${COPIES}`);
	await removeFolder(run, fresh);
	await makeFolder(run, `${fresh}/loops`);
	for (const { path, text } of files) await writeText(run, `${fresh}/${path}`, text);
	await writeText(run, `${fresh}/${WRITTEN}`, `${writtenAt}\n`);
	if (await exists(run, at)) {
		await removeFolder(run, at + OLD);
		await moveFolder(run, at, at + OLD);
	}
	await moveFolder(run, fresh, at);
	await removeFolder(run, at + OLD);
}

/** The newest copy below `root` of a factory that isn't in `but`; `null`: there is none. */
export async function newestCopy(run: RunProgram, root: string, but: readonly string[]): Promise<Copy | null> {
	const folder = `${root}/${COPIES}`;
	if (!(await exists(run, folder))) return null;
	const paths = (await filesBelow(run, folder, 3)).map((path) => path.slice(folder.length + 1));
	const newest = await newestOf(run, folder, paths, but);
	if (newest === undefined) return null;
	const { name, from, writtenAt } = newest;
	const files: TextFile[] = [];
	for (const path of paths.filter((each) => each.startsWith(`${name}/`) && each !== `${name}/${WRITTEN}`))
		files.push({ path: path.slice(name.length + 1), text: await readStart(run, `${folder}/${path}`, BYTES_MOST) });
	return { from, writtenAt, files };
}

type Dated = { readonly name: string; readonly from: string; readonly writtenAt: number };

/** The folder that was written last, by what stands in each. */
async function newestOf(
	run: RunProgram,
	folder: string,
	paths: readonly string[],
	but: readonly string[],
): Promise<Dated | undefined> {
	let newest: Dated | undefined;
	for (const name of paths
		.filter((path) => path.endsWith(`/${WRITTEN}`))
		.map((path) => path.slice(0, -WRITTEN.length - 1))) {
		const from = FROM.exec(name)?.[1];
		if (from === undefined || but.includes(from)) continue;
		const writtenAt = Number(await readStart(run, `${folder}/${name}/${WRITTEN}`, 20));
		if (writtenAt > (newest?.writtenAt ?? 0)) newest = { name, from, writtenAt };
	}
	return newest;
}
