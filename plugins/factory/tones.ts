// The colour a state stands in, by what it asks for: the lanes, a line's way and "How it works" take it from here.

import type { Lane, WorkItem, WorkState } from "./contract.ts";

export type Tone = "you" | "waiting" | "working" | "reviewing" | "stuck" | "done";

export const LANE_TONES: Readonly<Record<Lane, Tone>> = {
	you: "you",
	working: "working",
	github: "waiting",
	done: "done",
};

export const STATE_TONES: Readonly<Record<WorkState, Tone>> = {
	found: "waiting",
	asked: "you",
	checking: "working",
	"asked-to-build": "you",
	building: "working",
	proposed: "waiting",
	reviewing: "reviewing",
	findings: "waiting",
	fixing: "working",
	ready: "done",
	"asked-to-merge": "you",
	merging: "working",
	merged: "done",
	stuck: "stuck",
	declined: "waiting",
	closed: "waiting",
};

/** A line's: what waits in its session waits for a person. */
export function toneOf({ state, waits }: Pick<WorkItem, "state" | "waits">): Tone {
	if (waits === "answer") return "you";
	return waits === null ? STATE_TONES[state] : "waiting";
}
