// The plugin's tables. Columns carry no bounds: the wire's shapes check what comes in. From its version 1 on a table
// changes by a new version with a migration only.

import {
	arr,
	bool,
	type ColumnsOf,
	EpochMs,
	FolderColumn,
	int,
	json,
	lit,
	nul,
	obj,
	PersonId,
	type RowOf,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { DocumentId } from "@earendil-works/pi-roam/v1/markdown-documents";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { LoopId, LoopsId, type Weekday } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";

const Location = obj({ machine: str<MachineId>(), folder: FolderColumn });
const Model = obj({ provider: str<ProviderId>(), model: str<ModelId>(), thinking: str<ModelChoice["thinking"]>() });
const Failure = union([obj({ text: str(), at: EpochMs }), nul()]);
const When = union([
	obj({ kind: lit("every"), minutes: int() }),
	obj({ kind: lit("days"), days: arr(str<Weekday>()), at: str(), zone: str() }),
]);

/** Where each list lives, and what is set for it. */
export const Lists = loopsPlugin.table("lists", {
	version: 1,
	columns: { list: LoopsId, workspace: WorkspaceId, keepDays: int() },
	key: ["list"],
	indexes: { by_workspace: ["workspace", "list"] },
});

/** The loops people made. */
export const LoopRows = loopsPlugin.table("loops", {
	version: 1,
	columns: {
		list: LoopsId,
		/** A UUIDv7: they sort by age. */
		loop: LoopId,
		/** Where its sessions and its documents go. */
		workspace: WorkspaceId,
		/** Whom it works for: who last said what it does. */
		person: PersonId,
		name: str(),
		on: bool(),
		when: json(When, { version: 1 }),
		instruction: str(),
		location: json(union([Location, nul()]), { version: 1 }),
		model: json(union([Model, nul()]), { version: 1 }),
		/** 0: it is off. */
		nextRunAt: EpochMs,
		/** The run under way; `""`: none. */
		run: str(),
		/** Whether the session of that run waits for a person's answer. */
		waits: bool(),
		/** Of its newest run; `""`: none yet. */
		session: SessionId,
		/** 0: never. */
		lastRunAt: EpochMs,
		failure: json(Failure, { version: 1 }),
		/** What of its older runs could not be removed; it is tried again. */
		leftover: json(Failure, { version: 1 }),
		/** The last three, the newest first. */
		results: json(arr(obj({ run: str(), at: EpochMs, title: str(), document: union([str<DocumentId>(), nul()]) })), {
			version: 1,
		}),
		/** Runs in a row that brought nothing: only the first is told. */
		failures: int(),
	},
	key: ["list", "loop"],
});

/** A loop's row. */
export type LoopLine = RowOf<ColumnsOf<typeof LoopRows>>;

/** What a run handed in. */
export const HandedIn = obj({ title: str(), text: str(), nothingNew: bool() });

/** What a run handed in (see `HandedIn`). */
export type HandedIn = Static<typeof HandedIn>;

/** The runs, the newest last. A row stays as long as its session. */
export const RunRows = loopsPlugin.table("runs", {
	version: 1,
	columns: {
		/** A UUIDv7. */
		run: str(),
		list: LoopsId,
		loop: LoopId,
		person: PersonId,
		/** Where its session and its document are made. */
		workspace: WorkspaceId,
		/**
		 * `working`; `overdue`, it is to stop since its loop's next time came while it waited for an answer; `halted`, it is
		 * to stop since nobody wants it any more; `over`.
		 */
		status: str<"working" | "overdue" | "halted" | "over">(),
		/** `""`: not made yet. */
		session: SessionId,
		/** Where the session works, for its uploads there; `""`: no session yet. */
		machine: str<MachineId>(),
		/** How often it was told to go on after its model could not be reached. */
		retries: int(),
		/** `null`: nothing yet. */
		result: json(union([HandedIn, nul()]), { version: 1 }),
		/** The result as a document; `""`: none. */
		document: str<DocumentId>(),
		/** A hash of what we wrote into it: one that differs by now is somebody's own. `""`: none. */
		written: str(),
		/** 0: not yet. */
		endedAt: EpochMs,
		/**
		 * Its session: `there`; `archiving`, we are about to; `archived` by us, at `archivedAt`; `kept`, it is a person's:
		 * they wrote in it or archived it themselves; `gone`, or never made.
		 */
		remains: str<"there" | "archiving" | "archived" | "kept" | "gone">(),
		/** When we archived its session; 0: we didn't, or it isn't known. */
		archivedAt: EpochMs,
		/** Whether anything of it may still have to be cleaned up: only such rows are read for that. */
		left: bool(),
	},
	key: ["run"],
	indexes: { by_left: ["left", "list", "run"], by_session: ["session", "run"] },
});

/** A run's row. */
export type RunLine = RowOf<ColumnsOf<typeof RunRows>>;
