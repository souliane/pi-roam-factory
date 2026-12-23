// Invented loops for the page tests.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { DocumentId } from "@earendil-works/pi-roam/v1/markdown-documents";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { deviceZone } from "../../shared/when.ts";
import type { Loop, LoopId } from "../contract.ts";

/** A time `minutes` before now (after it when negative), and a little more than the page's clock may lag behind. */
export function ago(minutes: number) {
	return ids.epochMs(Date.now() - minutes * 60_000 - 35_000);
}

export const SESSION: SessionId = ids.session("s1");

/** The id an added loop gets. */
export const NEW_LOOP = "l-new" as LoopId;
export const DOCUMENT = "d1" as DocumentId;

/** A press review as somebody made it. */
export function loop(over: Partial<Loop> = {}): Loop {
	return {
		loop: "l1" as LoopId,
		name: "Press review",
		on: true,
		when: { kind: "days", days: ["mon", "tue", "wed", "thu", "fri"], at: "07:00", zone: deviceZone() },
		instruction: "Read the news about web shops.",
		location: null,
		model: null,
		running: false,
		waits: false,
		session: null,
		lastRunAt: ago(200),
		nextRunAt: ago(-1240),
		failure: null,
		results: [],
		...over,
	};
}
