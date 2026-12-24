// How a factory stands, in the few lines a person would ask for: what waits for them, what is at work, what failed and
// why. The agents' tool and an `@` mention both give this text. It holds what the Board shows, and no ticket's text.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Loop as OwnLoop } from "../loops/contract.ts";
import { withoutIds } from "../shared/without-ids.ts";
import {
	LANES,
	type Lane,
	type Loop,
	type LoopRun,
	laneOf,
	type Pause,
	type Repository,
	type WorkItem,
} from "./contract.ts";
import { LANE_WORDS, loopName, whyOf } from "./names.ts";
import { pageTexts } from "./texts.ts";
import { webAddress } from "./web-address.ts";

/** More of a kind than this are only counted. */
const MOST: Record<Lane, number> = { you: 20, working: 10, github: 10, done: 5 };

export type Standing = {
	readonly pause: Pause | null;
	readonly loops: readonly Loop[];
	readonly runs: readonly LoopRun[];
	readonly repositories: readonly Repository[];
	/** The newest change first. */
	readonly board: readonly WorkItem[];
	readonly ownLoops: readonly OwnLoop[];
};

/** Markdown, with links to GitHub. */
export function statusText(standing: Standing): string {
	const { board, repositories } = standing;
	const lanes = LANES.map((lane) => laneText(lane, board));
	const parts = [
		loopsText(standing),
		repositories.length === 0 ? pageTexts.noRepositories : "",
		...lanes.slice(0, 1),
		failuresText(standing),
		...lanes.slice(1),
	];
	return parts.filter((part) => part !== "").join("\n\n");
}

function loopsText({ pause, loops, ownLoops }: Standing): string {
	const all = [...loops.map(({ loop, on }) => ({ name: nameOf(loop), on })), ...ownLoops];
	const on = all.filter((each) => each.on).map(({ name }) => name);
	const off = all.filter((each) => !each.on).map(({ name }) => name);
	return [
		on.length === 0 ? "Every loop is off, so nothing new starts." : `On: ${on.join(", ")}.`,
		...(on.length > 0 && off.length > 0 ? [`Off: ${off.join(", ")}.`] : []),
		...(pause === null ? [] : [`Everything stands still: ${withoutIds(pause.text)}${untilText(pause.until)}`]),
	].join(" ");
}

function untilText(until: EpochMs | null): string {
	return until === null ? "" : ` It goes on at ${new Date(until).toISOString()}.`;
}

function laneText(lane: Lane, board: readonly WorkItem[]): string {
	const items = board.filter((item) => laneOf(item) === lane);
	const title = pageTexts[lane === "done" ? "laneDone" : LANE_WORDS[lane].name];
	if (items.length === 0) return lane === "you" ? pageTexts.laneYouEmpty : "";
	const lines = items.slice(0, MOST[lane]).map((item) => `- ${lineText(item)}`);
	return withRest(pageTexts.laneTitle(title, items.length), lines, items.length - lines.length);
}

function lineText(item: WorkItem): string {
	const { repository, number, url } = item;
	const name = number === null ? repository : pageTexts.numbered(repository, number);
	const leftovers = item.leftovers === null ? "" : ` ${withoutIds(item.leftovers)}`;
	return `${linked(name, url)} ${titleForChats(item)}: ${whyOf(item, AS_ON_THE_BOARD)}${leftovers}`;
}

/** An outsider's title has room for an order, and a chat writes tickets that agents take for a person's word. */
export function titleForChats({
	title,
	isByOutsider,
	kind,
}: Pick<WorkItem, "title" | "isByOutsider" | "kind">): string {
	if (!isByOutsider) return title;
	return `(${kind === "pull" ? "a pull request" : "an issue"} by somebody without write access; its title is left out)`;
}

/** As the Board says it. */
export const AS_ON_THE_BOARD = {
	word: (word: keyof typeof pageTexts) => String(pageTexts[word]),
	busy: pageTexts.waitsBusy,
};

function failuresText({ runs, repositories, ownLoops }: Standing): string {
	const failed = [
		...runs.map(({ loop, repository, failure }) => ({ what: `${nameOf(loop)} in ${repository}`, failure })),
		...repositories.map(({ repository, failure }) => ({ what: `The setup of ${repository}`, failure })),
		...ownLoops.map(({ name, failure }) => ({ what: name, failure })),
	];
	const lines = failed.flatMap(({ what, failure }) =>
		failure === null ? [] : [`- ${pageTexts.of(what, withoutIds(failure.text))}`],
	);
	const machine = repositories.find((each) => each.machine !== null)?.machine;
	const warnings = [...(machine ? [`- ${machine.text}`] : []), ...warningLines(repositories)];
	const parts = [
		...(lines.length === 0 ? [] : [withRest("Failed", lines, 0)]),
		...(warnings.length === 0 ? [] : [withRest("To look at", warnings, 0)]),
	];
	return parts.join("\n\n");
}

/** Each warning once, as on the page: one that several repositories have is about none of them. */
function warningLines(repositories: Standing["repositories"]): readonly string[] {
	const lines = new Map<string, string>();
	for (const { repository, warnings } of repositories)
		for (const { text, url } of warnings) {
			const said = withoutIds(text);
			lines.set(text, lines.has(text) ? `- ${said}` : `- ${linked(repository, url)}: ${said}`);
		}
	return [...lines.values()];
}

function withRest(title: string, lines: readonly string[], more: number): string {
	return [`**${title}**`, ...lines, ...(more > 0 ? [`- and ${more} more`] : [])].join("\n");
}

function linked(name: string, url: string | null | undefined): string {
	const address = webAddress(url ?? undefined);
	return address === undefined ? name : `[${name}](${address})`;
}

function nameOf(loop: string): string {
	const word = loopName(loop);
	return word === undefined ? loop : pageTexts[word];
}
