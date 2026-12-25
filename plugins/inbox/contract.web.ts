// A card that has just appeared takes no press yet, and other plugins' cards use the same. When a card goes, Pi Roam's
// Inbox shows the next one by itself, with its buttons where the last one's were: a press meant for that, or the second
// click of two, would answer the wrong one.

import { useEffect, useState } from "react";

/** Longer than anybody takes between aiming and pressing. */
const APPEARS_MS = 2000;

/** Whether `card` stood on the screen long enough to take a press; asked anew where another takes its place. */
export function useTakesPresses(card: string): boolean {
	const [stands, setStands] = useState<string>();
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		// A page in the background draws nothing, so what appeared there counts from when somebody sees it.
		const drawn = requestAnimationFrame(() => {
			timer = setTimeout(() => setStands(card), APPEARS_MS);
		});
		return () => {
			cancelAnimationFrame(drawn);
			clearTimeout(timer);
		};
	}, [card]);
	return stands === card;
}
