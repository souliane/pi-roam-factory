// What a person said on a card, their own words above all, and what that does to a piece of work.

import { asksAboutAStrangers, readAnswer, readClosing, readSending } from "./cards.ts";
import { type Case, itIsNotOursAndTheOwnerWasTold, pullOf, theHeadMoved } from "./case.ts";
import { itIsOursAndChangesNothing } from "./case-empty.ts";
import { CARDS, type Deed, type Event } from "./flow.ts";
import { type CardAnswer, DONE, type Item, type State, type Step } from "./shapes.ts";

/** What an answer does to a piece of work now; `null`: nothing. */
export function readingOf({ card, answer, words = "", isLate = false }: CardAnswer, about: Case) {
	const { state } = about.item;
	const isByOutsider = asksAboutAStrangers(about);
	const isOpen = !isLate && card === CARDS[state];
	// A card that is gone takes no yes or no any more, but what was written there still counts.
	if (!(isOpen || words !== "")) return null;
	const asksForAReview = answer === "" && card === "stuck" && !isByOutsider && itIsNotOursAndTheOwnerWasTold(about);
	const read = () => {
		if (isOpen && about.item.unsent?.asks) return readSending(answer, words, isByOutsider);
		if (isOpen && card === "stuck" && itIsOursAndChangesNothing(about)) return readClosing(answer, words);
		return readAnswer(card, answer, words, isByOutsider);
	};
	const event = asksForAReview ? "sent back with a wish" : read();
	const isSentBack = event === "sent back with a wish";
	// What a person wants done: not the reason for a no, nor what only goes along with “Merge”.
	const isWanted = isSentBack || (event === "a person says yes" && card !== "merge");
	const isWish = words !== "" && isWanted && !DONE.includes(state);
	// Only words on the card that asks to merge move work that has gone elsewhere meanwhile.
	return { event, words, isWish, isStep: isOpen || (isSentBack && card === "merge") };
}

/** With what a person wants done. Sent back, its next repair gets that, and a first review what comes of it. */
export function wished(about: Case, words: string, event: Event): Case {
	const { item } = about;
	// Nobody here repairs somebody else's, so no repair is owed one: a merge still takes a yes.
	const sentBack =
		event === "sent back with a wish"
			? ({ sentBack: pullOf(about).ours ? "waiting" : "met", passedHead: null } as const)
			: {};
	return { ...about, item: { ...item, ...sentBack, wishes: [...item.wishes, words] } };
}

/** A step that leads nowhere: what a person wrote while the work was elsewhere. */
export function heardStep({ key, state, note }: Item, when: Event, words: string): Step {
	return { key, from: state, to: state, when, only: "", by: "person", note, words };
}

/** A repair that begins has the person's words; one that met them, with a commit or an answer, is done with them. */
export function sentBackAfter(to: State, and: readonly Deed[], about: Case): Item["sentBack"] {
	const { sentBack } = about.item;
	if (and.includes("take the wish as done")) return theHeadMoved(about) ? "met" : "unchanged";
	return to === "fixing" && sentBack === "waiting" ? "given" : sentBack;
}
