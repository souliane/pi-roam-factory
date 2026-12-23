// The pictures of a review, in a comment of its own on the pull request: gh uploads them, and puts their addresses in the
// place of the paths. It takes any file for a picture and can't take one away again, so each is looked at before.

import { askRestPages, commentWithFiles, git, realPath, writeProgram } from "./gh.ts";
import { withoutMarks } from "./marks.ts";
import type { RunProgram } from "./run.ts";
import type { Look, ReviewToPost, Settings } from "./shapes.ts";
import type { Repository } from "./things.ts";
import { Trouble } from "./trouble.ts";

const BIGGEST = 3 * 1024 * 1024;
/** More pages than this are folded. */
const OPEN_PAGES = 2;
/** What a picture's address in the text can hold. */
const PLAIN_PATH = /^[\w.-]+(\/[\w.-]+)*$/;

/** How a picture begins, as text: git gives us no bytes. */
const BEGINNINGS = [/^.PNG\r\n/u, /^.{3,8}(JFIF|Exif)/su, /^RIFF.{1,8}WEBP/su];

/** Letters, digits, dots, `_` and `-`, with slashes between. */
export function isPlainPath(path: string): boolean {
	return PLAIN_PATH.test(path);
}

/** Whether the pictures of a review go onto its pull request. In public only once somebody chose that: GitHub takes none back. */
export function showsOnGitHub({ picturesOnGitHub }: Settings, { isPublic }: Repository): boolean {
	return picturesOnGitHub ?? !isPublic;
}

/** Every file that `looks` name, once it is sure that each is a picture in `folder`. */
export async function picturesIn(run: RunProgram, folder: string, looks: readonly Look[]): Promise<readonly string[]> {
	const paths = new Set(looks.flatMap(({ before, after }) => (before === null ? [after] : [before, after])));
	for (const path of paths) await mustBeAPicture(run, folder, path);
	return [...paths];
}

/** Only what lies in the folder of the review, whatever its path says. */
async function mustBeAPicture(run: RunProgram, folder: string, path: string): Promise<void> {
	if (!isPlainPath(path)) throw new Trouble(`The picture “${path}” needs a plain path in the folder of the review.`);
	const [real, home] = [await realPath(run, `${folder}/${path}`), await realPath(run, folder)];
	if (!real.startsWith(`${home}/`)) throw new Trouble(`The picture ${path} isn't in the folder of the review.`);

	const blob = (await git(run, folder, "hash-object", "-w", "--no-filters", "--", real)).trim();
	if (Number(await git(run, folder, "cat-file", "-s", blob)) > BIGGEST)
		throw new Trouble(`The picture ${path} is bigger than 3 MB.`);
	const start = (await git(run, folder, "cat-file", "blob", blob)).slice(0, 40);
	if (!BEGINNINGS.some((begins) => begins.test(start))) throw new Trouble(`${path} is no PNG, JPEG or WebP.`);
}

/** Once for each review, also when it is called again. */
export async function postPictures(
	run: RunProgram,
	repository: Repository,
	{ pull, verdict, begun }: ReviewToPost,
	folder: string,
	files: readonly string[],
): Promise<void> {
	const mark = `<!-- factory:pictures begun=${begun} -->`;
	const comments = await askRestPages(run, `repos/${repository.name}/issues/${pull.number}/comments?per_page=100`);
	if (comments.some((comment) => comment.at("body").text.includes(mark))) return;

	// The paths in it are read from where it lies.
	const text = `${folder}/.factory-pictures.md`;
	const title = `**What the review of ${verdict.head.slice(0, 7)} saw**`;
	await writeProgram(run, text, [title, galleryOf(verdict.seen), mark].join("\n\n"));
	const attached = files.map((file) => `${folder}/${file}`);
	await commentWithFiles(run, repository.name, pull.number, text, attached);
}

/** What was looked at, in words. They stand in the review itself. */
export function looksInWords({ verdict: { seen, browserTests } }: ReviewToPost): string {
	const looks = seen.map(({ page, what, width }) => `- \`${plain(page)}\`, ${width} wide: ${plain(what)}`);
	const tests = browserTests.map(({ test, passed }) => `\`${plain(test)}\` ${passed ? "passed" : "failed"}`);
	return [
		...(looks.length === 0 ? [] : [["What was looked at:", "", ...looks].join("\n")]),
		...(tests.length === 0 ? [] : [`Browser tests: ${tests.join(", ")}.`]),
	].join("\n\n");
}

/** By page, before and after side by side, the phone first. */
function galleryOf(looks: readonly Look[]): string {
	const pages = [...Map.groupBy(looks, ({ page }) => page)].map(([page, own]) => pageOf(page, own));
	const all = pages.join("\n\n");
	if (pages.length <= OPEN_PAGES) return all;
	return `<details><summary>${pages.length} pages</summary>\n\n${all}\n\n</details>`;
}

function pageOf(page: string, looks: readonly Look[]): string {
	const rows = looks
		.toSorted((a, b) => a.width - b.width)
		.map(({ what, width, before, after }) => {
			const former = before === null ? "(new)" : `![before](${before})`;
			return `| ${plain(what)}, ${width} wide | ${former} | ![after](${after}) |`;
		});
	return [`**\`${plain(page)}\`**`, "", "| | Before | After |", "|:--|:--|:--|", ...rows].join("\n");
}

/** Within a table and a line of its own. */
function plain(text: string): string {
	return withoutMarks(text)
		.replace(/[|`<>[\]]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}
