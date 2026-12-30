// What a person writes on a card in their own words. Data only, and it imports nothing: the card's page asks it, too.

/** The choice of a stuck card about somebody else's pull request, of which the owner alone was told something. */
export const TOLD_THE_AUTHOR = "I told its author";

/** The choice of the card about what only a person may send to GitHub. */
export const SEND_IT = "Send it";

/** The first choice of the card that asks whether the factory may do more (`more.ts`). It has no field for words. */
export const DO_MORE = "Yes";

/** A nod says nothing that could be acted on. */
const NODS = ["yes", "ok", "okay", "no", "thanks", "thank you", "ok thanks", "okay thanks", "yes thanks", "yes please"];

/** Whether `words` say more than a nod, or than one of the card's `choices`, which are buttons. */
export function saysSomething(words: string, choices: readonly string[]): boolean {
	const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
	return !["", ...[...NODS, ...choices].map(plain)].includes(plain(words));
}
