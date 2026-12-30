// The keys of the questions that are about no piece of work, where another one has its piece of work's.

import type { PersonId } from "@earendil-works/pi-roam/v1";

/** About a repository whose setup fails (`folder-setup.ts`). */
export const SETUP = "setup";

/** About the sign-in to GitHub that is missing (`sign-in.ts`). */
export const SIGN_IN = "sign-in";

/** A chat asks whether the factory may do more (`more.ts`), and what became of a yes that couldn't be done. */
export const MORE = "more";
export const MORE_TOLD = "more-told";

export function isMore({ key }: { readonly key: string }): boolean {
	return key === MORE || key === MORE_TOLD;
}

/** Whose chat asked: the card is theirs alone. `undefined`: the factory asks, or it is from before that was kept. */
export function askerOf({ key, loop }: { readonly key: string; readonly loop: string }): PersonId | undefined {
	return isMore({ key }) && loop.startsWith("{") ? JSON.parse(loop).person : undefined;
}

/** A question's id says when it was made: it is a UUID of version 7. */
export function putAt(question: string): number {
	return Number.parseInt(question.replaceAll("-", "").slice(0, 12), 16);
}
