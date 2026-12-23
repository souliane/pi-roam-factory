// Whether a speech server answers, as the page knows it: its voices, asked for when something of the plugin's shows, and
// again while none has come, so that the buttons appear once a server is there, without a reload.

import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { DictationService, type Voices } from "./contract.ts";

const NO_PARAMS = {};
const NO_READ = [] as const;

/** How long until a missing speech server is asked again; coming back to the page asks at once. */
const AGAIN_MS = 30_000;

/** What it said last on this page, so that the next message box shows its buttons at once. */
let last: Voices | null | undefined;

/** The voices the speech server offers: `undefined` until it said, `null` while none answers. */
export function useVoices(): Voices | null | undefined {
	const hold = useHeld(DictationService, NO_PARAMS, NO_READ);
	const service = hold.kind === "ready" ? hold.held : undefined;
	const { overlap } = useAction(service);
	const [voices, setVoices] = useState(last);
	const ask = useEffectEvent(async () => {
		if (service === undefined) return;
		const answer = await overlap((ctx) => service.plain.voices({}, ctx));
		last = answer.kind === "done" ? answer.value : null;
		setVoices(last);
	});
	const reachable = service !== undefined;
	useEffect(() => {
		if (reachable) void ask();
	}, [reachable]);
	const missing = voices === null;
	useEffect(() => {
		if (!missing) return;
		const again = () => {
			if (document.visibilityState === "visible") void ask();
		};
		const timer = setInterval(again, AGAIN_MS);
		window.addEventListener("focus", again);
		return () => {
			clearInterval(timer);
			window.removeEventListener("focus", again);
		};
	}, [missing]);
	return voices;
}
