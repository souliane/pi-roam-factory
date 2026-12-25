// The plugin's texts people read.

import { codeTexts } from "./code-texts.ts";
import { factoryPlugin } from "./plugin.ts";
import { skillTexts } from "./skill-texts.ts";
import { NO_PLACE, pageTexts } from "./texts.ts";

export const messages = factoryPlugin.messages({
	en: {
		...pageTexts,
		...codeTexts,
		...skillTexts,
		// What a role lets a person do with a factory (Share).
		tickRead: "See the loops and the board",
		tickWrite: "Write a ticket",
		tickSwitch: "Switch loops, run them now and close tickets",
		tickConfigure: "Change the settings and answer what the factory asks",
		tickReport: "Report what a review found",
		// A repository that can't be made or changed so.
		twice: "This repository is on the list already.",
		setNotTaken: (why: string) => `The set wasn't taken: ${why}`,
		newerGone: "It has changed again: look once more.",
		elsewhere: "Another factory here works on this repository already.",
		notListed: (repository: string) => `${repository} is not on the list: add it first.`,
		noneChosen: "No repository on the list fits: a ticket needs at least one.",
		publicUnknown: "It isn't known yet which repositories are public. Try again in a minute.",
		noMachine: NO_PLACE,
		modelFirst: "Choose a model first, in the settings: the agents can't work without one.",
		noLoop: "There is no such loop.",
		notStuck: "It isn't waiting for another try: read it first.",
		cardAsks: "It was tried again often enough: a card asks about it, or will in a moment. A person answers that.",
		notAsked: "Nothing is asked about it any more.",
		cardForMore: "The card about it asks about other work as well, so a person answers it.",
		notOpen: "There is no open work of that name any more.",
		notAtWork: "No agent works on it now.",
		noPreset: "There is no such preset.",
		reviewOver: "This session's work is over: nothing more is taken from it.",
		// A question's title in the Inbox.
		cardTitle: "The factory asks",
		oldQuestion: "Settings from a repository",
		noPicture: "At most 24 views of pages, each a PNG, JPEG or WebP of at most 3 MB.",
		factoryGone: "This factory is gone.",
		pictureGone: "This picture is no longer kept.",
		notLetIn: "You may not see this factory.",
		notOffered: "Pick one of the offered answers.",
	},
});

/** The texts in one language: a page's reader's (`useMessages`), or the server's own. */
export type TextsIn = {
	readonly t: ReturnType<typeof messages.in>;
	readonly locale: string | undefined;
};
