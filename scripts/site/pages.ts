// Which of the repository's texts are pages of the site, and what is wrong with their links. Each text stands once: the
// README is the start page, and a plugin's README is its page. Pure.

import { posix } from "node:path";
import { anchorsIn, linksIn, withLinks } from "./links.ts";

export const REPOSITORY = "https://github.com/souliane/pi-roam-factory";

const PICTURES = "docs/pictures/";

/** Every file of the repository by its path; a text has its content, anything else `null`. */
export type Files = ReadonlyMap<string, string | null>;

/** The page made of `file`, from the site's top; `null`: it is none. */
export function pageOf(file: string): string | null {
	if (file === "README.md") return "index.md";
	if (file === "CONTRIBUTING.md" || file === "SECURITY.md") return file.toLowerCase();
	const [, plugin, engine] = /^plugins\/([^/]+)\/(engine\/)?README\.md$/.exec(file) ?? [];
	if (plugin !== undefined) return engine === undefined ? `plugins/${plugin}.md` : `plugins/${plugin}-engine.md`;
	return file.startsWith("docs/") && file.endsWith(".md") ? file.slice("docs/".length) : null;
}

/** The text of `file` as its page has it: links lead to other pages, or to the repository for what is none. */
export function pageText(file: string, text: string): string {
	const page = pageOf(file) ?? file;
	return withLinks(text, (target) => {
		const { path, anchor } = parts(file, target);
		if (path === null || path === file) return target;
		const inSite = pageOf(path) ?? (path.startsWith(PICTURES) ? path.slice("docs/".length) : null);
		if (inSite === null) return `${REPOSITORY}/blob/main/${path}${anchor}`;
		return posix.relative(posix.dirname(page), inSite) + anchor;
	});
}

/** What is wrong with the links of the texts in `files`, a sentence each; `nav`: the pages the site's menu names. */
export function faultsOf(files: Files, nav: readonly string[]): readonly string[] {
	const names = [...files.keys()];
	const links = [...files].flatMap(([file, text]) =>
		linksIn(text ?? "").map((target) => ({ file, target, ...parts(file, target) })),
	);
	const used = new Set(links.map(({ path }) => path));
	const pages = names.map(pageOf).filter((page) => page !== null);
	return [
		...links.flatMap(({ file, target, path, anchor }) => {
			const fault = path === null ? null : faultOf(files, path, anchor);
			return fault === null ? [] : [`${file}: ${target} ${fault}`];
		}),
		...names
			.filter((file) => file.startsWith(PICTURES) && !used.has(file))
			.map((file) => `${file} is shown on no page`),
		...pages.filter((page) => !nav.includes(page)).map((page) => `${page} isn't in the site's menu`),
		...nav.filter((page) => !pages.includes(page)).map((page) => `the site's menu names ${page}, which isn't there`),
	];
}

function faultOf(files: Files, path: string, anchor: string): string | null {
	const isFolder = [...files.keys()].some((file) => file.startsWith(`${path.replace(/\/$/, "")}/`));
	if (!files.has(path) && !isFolder) return "leads nowhere";
	const text = files.get(path);
	if (anchor === "" || text === undefined || text === null) return null;
	return anchorsIn(text).has(anchor.slice(1)) ? null : "names a heading that isn't there";
}

/** Where a link in `file` leads; `path`: from the repository's top, `null` for another site. */
function parts(file: string, target: string): { readonly path: string | null; readonly anchor: string } {
	if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return { path: null, anchor: "" };
	const hash = target.indexOf("#");
	const own = hash < 0 ? target : target.slice(0, hash);
	return {
		path: own === "" ? file : posix.normalize(posix.join(posix.dirname(file), own)),
		anchor: hash < 0 ? "" : target.slice(hash),
	};
}
