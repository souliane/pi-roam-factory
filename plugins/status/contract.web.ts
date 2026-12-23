// How another plugin adds its own figures to the status line: whatever a person would want in sight on every page, in two
// or three words.
//
//	self.contribute(StatusParts, { name: "acme.orders", order: 50, component: OrdersInStatus });
//
// Without this plugin nobody reads that.

import { plugin } from "@earendil-works/pi-roam/v1/web";
import type { ComponentType, ReactNode } from "react";

const statusWeb = plugin("souliane.status");

/** How a figure stands: as it should; it needs somebody or is nearly used up; or something is wrong. */
export type Tone = "calm" | "tight" | "wrong";

/** One figure of the line. */
export type Figure = {
	/** Its name within the part. */
	readonly key: string;
	/** What it says, short and in the reader's language: "2 at work". */
	readonly words: string;
	/** Only what isn't calm takes a colour, and comes first where there is little room. */
	readonly tone: Tone;
};

/** What a part has to say now. */
export type Said = {
	/** In their order; of two that stand alike the later one is the more urgent. None: the part says nothing. */
	readonly figures: readonly Figure[];
	/** What a press on the line shows of them; a link in it calls `leave`, which closes the details. */
	readonly details?: (leave: () => void) => ReactNode;
};

/** A part of the line. */
export type StatusPart = {
	/** `<plugin>.<name>`. */
	readonly name: string;
	/** Its place in the line: the machine and the AI allowance are at 0. The later part is the more urgent one. */
	readonly order: number;
	/** Reads what it needs and hands it on; it draws nothing itself. `now`: the page's clock. */
	readonly component: ComponentType<{ readonly now: number; readonly children: (said: Said) => ReactNode }>;
};

/** Every plugin's parts, in their order. */
export const StatusParts = statusWeb.registry<StatusPart, readonly StatusPart[]>("parts", { version: 1 });
