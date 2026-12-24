// The table of flow.ts as a text and a picture for engine/README.md, and as data for the page.

import { always, type Question } from "./case.ts";
import { PULL, type Row, WORK } from "./flow.ts";
import { HERE } from "./flow-here.ts";

/** `theHeadMoved` as "the head moved". Only for what is made from the source: a build shortens the names. */
export function wordsOf(question: Question): string {
	return question === always ? "" : question.name.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
}

const HERE_TITLE = "What isn't on GitHub yet, in a public repository";

export function flowAsMarkdown(): string {
	const here = chapter(HERE_TITLE, HERE).replace("[*] --> found", "[*] --> built");
	return `${chapter("An issue or a ticket", WORK)}\n${chapter("A pull request", PULL)}\n${here}`;
}

function chapter(title: string, table: readonly Row[]): string {
	return `### ${title}\n\n\`\`\`mermaid\n${picture(table)}\n\`\`\`\n\n${rows(table)}\n`;
}

function rows(table: readonly Row[]): string {
	const lines = table.map(
		({ from, when, only, to, and = [] }) =>
			`| ${from.join(", ")} | ${when} | ${wordsOf(only)} | ${to} | ${and.join(", ")} |`,
	);
	return ["| From | When | Only if | To | And |", "|:--|:--|:--|:--|:--|", ...lines].join("\n");
}

/** Without merged and closed on GitHub: they lead away from everywhere and would hide the rest. */
function picture(table: readonly Row[]): string {
	const arrows = new Map<string, Set<string>>();
	for (const { from, when, only, to } of table) {
		if (when === "merged on GitHub" || when === "closed or taken back") continue;
		for (const state of from) {
			const arrow = `${nodeOf(state)} --> ${nodeOf(to)}`;
			arrows.set(arrow, (arrows.get(arrow) ?? new Set()).add(wordsOf(only) || when));
		}
	}
	const lines = [...arrows].map(([arrow, reasons]) => `  ${arrow}: ${[...reasons].join(" / ")}`);
	return ["stateDiagram-v2", "  [*] --> found", ...lines].join("\n");
}

/** Where most work goes, for who sees it for the first time: without the ways to a person, to an end and back again. */
export function flowInShort(): string {
	return `${shortPicture("An issue or a ticket", WORK)}\n\n${shortPicture("A pull request", PULL)}`;
}

const ASIDE: readonly string[] = ["asked", "stuck", "declined", "closed"];
const ON_THE_WAY: readonly string[] = ["the session ended", "a person says yes"];

/** Whether the row leads `state` on, to its end; not back for another try. */
function leadsOn({ when, to, and = [] }: Row, state: string): boolean {
	if (ASIDE.includes(state) || ASIDE.includes(to) || state === to || and.includes("count a try")) return false;
	if (to === "merged") return state === "merging" || state === "proposed";
	return when.endsWith(" is due") || ON_THE_WAY.includes(when);
}

function shortPicture(title: string, table: readonly Row[]): string {
	const arrows = new Map<string, string>();
	for (const row of table)
		for (const state of row.from.filter((each) => leadsOn(row, each))) {
			const deeds = (row.and ?? []).filter((deed) => !deed.startsWith("count "));
			arrows.set(`${nodeOf(state)} --> ${nodeOf(row.to)}`, deeds.join(", ") || wordsOf(row.only) || row.when);
		}
	const lines = [...arrows].map(([arrow, reason]) => `  ${arrow}: ${reason}`);
	return `### ${title}\n\n\`\`\`mermaid\n${["stateDiagram-v2", "  [*] --> found", ...lines].join("\n")}\n\`\`\``;
}

function nodeOf(state: string): string {
	return state.replaceAll("-", "_");
}

/** The table as data for the page "How it works", which can't load the engine itself. */
export function flowAsData(): string {
	const tables = { work: WORK, pull: PULL, here: HERE };
	const lines = Object.entries(tables).map(([name, table]) => {
		const rows = table.map(({ only, and = [], ...row }) => ({ ...row, only: wordsOf(only), and }));
		return `export const ${name}: readonly FlowRow[] = ${JSON.stringify(rows, null, "\t")};\n`;
	});
	return `${DATA_HEAD}\n${lines.join("\n")}`;
}

const DATA_HEAD = `// Made from flow.ts by \`npm run flow\`. A test compares the two.

import type { State } from "./shapes.ts";

export type FlowRow = {
	readonly from: readonly State[];
	readonly when: string;
	/** Empty: it always holds. */
	readonly only: string;
	readonly to: State;
	readonly and: readonly string[];
};
`;
