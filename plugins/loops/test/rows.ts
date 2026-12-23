// Stored rows for the tests of what decides over them.
import { epochOf, NO_TIME, type PersonId, type SessionId, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type LoopId, LoopsKind } from "../contract.ts";
import type { LoopLine, RunLine } from "../tables.ts";

const LIST = ids.thing("l1", LoopsKind);

/** A run of a loop that is over. */
export function runLine(change: Partial<RunLine> = {}): RunLine {
	return {
		run: "o1",
		list: LIST,
		loop: "press" as LoopId,
		person: "dana" as PersonId,
		workspace: "pi" as WorkspaceId,
		status: "over",
		session: "s1" as SessionId,
		machine: "m" as MachineId,
		retries: 0,
		result: null,
		document: "" as RunLine["document"],
		written: "",
		endedAt: epochOf(Date.parse("2026-12-22T10:00:00Z")),
		remains: "there",
		archivedAt: NO_TIME,
		left: true,
		...change,
	};
}

/** A loop that ran once. */
export function loopLine(change: Partial<LoopLine> = {}): LoopLine {
	return {
		list: LIST,
		loop: "press" as LoopId,
		workspace: "pi" as WorkspaceId,
		person: "dana" as PersonId,
		name: "Press review",
		on: true,
		when: { kind: "days", days: ["mon"], at: "07:00", zone: "UTC" },
		instruction: "Read.",
		location: null,
		model: null,
		nextRunAt: epochOf(Date.parse("2026-12-28T07:00:00Z")),
		run: "",
		waits: false,
		session: "s1" as SessionId,
		lastRunAt: epochOf(Date.parse("2026-12-22T10:00:00Z")),
		failure: null,
		leftover: null,
		results: [],
		failures: 0,
		...change,
	};
}
