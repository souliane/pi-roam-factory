// Each open page's own part: while it is in front and was touched lately, it says that its person is there, so their
// phone stays quiet. It draws nothing.

import { reportError } from "@earendil-works/pi-roam/v1";
import { type Held, useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent } from "react";
import { INBOX, PageHere } from "./contract.ts";

/** So long after the last touch a page in front still counts as used. */
const TOUCHED_MS = 5 * 60_000;
/** Between two words of a page. The Inbox coming into view or going out of it is said at once: a glance counts. */
const SAY_MS = 60_000;
/** How often a page sees whether it has something to say. */
const LOOK_MS = 5000;

const TOUCHES = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

/** Calls `say` for as long as this page is used; answers how to stop. */
export function watchUse(say: (inbox: boolean) => void): () => void {
	let touchedAt = 0;
	let saidAt = 0;
	/** The Inbox was in view at the last look. */
	let inView = false;
	const look = () => {
		const now = Date.now();
		// An untouched page says nothing, not even that the Inbox went out of view: its person may be long gone.
		if (now - touchedAt >= TOUCHED_MS) {
			inView = false;
			return;
		}
		const front = document.visibilityState === "visible";
		const inbox = front && globalThis.location.pathname.split("/").includes(INBOX);
		const turned = inbox !== inView;
		inView = inbox;
		if (!turned && (!front || now - saidAt < SAY_MS)) return;
		saidAt = now;
		// As it goes out of view, too: what came while it was open was seen.
		say(turned || inbox);
	};
	const touch = () => {
		touchedAt = Date.now();
		look();
	};
	// Before anything on the page can keep a touch to itself.
	const options = { capture: true, passive: true };
	for (const type of TOUCHES) globalThis.addEventListener(type, touch, options);
	// A page that goes out of front may not run its timer again.
	document.addEventListener("visibilitychange", look);
	const timer = setInterval(look, LOOK_MS);
	return () => {
		for (const type of TOUCHES) globalThis.removeEventListener(type, touch, options);
		document.removeEventListener("visibilitychange", look);
		clearInterval(timer);
	};
}

const NOTHING = {};
const NONE = [] as const;

/** Held on every page for as long as it is open. */
export function HereHold() {
	const hold = useHeld(PageHere, NOTHING, NONE);
	return hold.kind === "ready" ? <Says held={hold.held} /> : null;
}

function Says({ held }: { readonly held: Held<typeof PageHere, typeof NONE> }) {
	const { overlap } = useAction(held);
	const say = useEffectEvent(async (inbox: boolean) => {
		const said = await overlap((ctx) => held.plain.here({ inbox }, ctx));
		if (said.kind === "failed") reportError("souliane.phone: a page could not say that it is in use", said.error);
	});
	useEffect(() => watchUse((inbox) => void say(inbox)), []);
	return null;
}
