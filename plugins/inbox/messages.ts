// The plugin's texts people read: the tools kind's title and Settings lines, the request's title, the question card,
// and a settled question in the transcript.

import { inboxPlugin } from "./plugin.ts";

export const messages = inboxPlugin.messages({
	en: {
		kindTitle: "Ask with choices",
		// The tools kind's Settings (`switchesPage`): the note, what hiding it means, a row per switch.
		toolsNote: "Agents can ask you a question in your Inbox with options to pick and a box for any other answer.",
		toolsHidden: "Disabled here: agents here and below can't ask this kind of question.",
		toolAsk: "Ask a question with options",
		// The request's title in the Inbox and on its card.
		requestTitle: "A question for you",
		// The card: the options, the free-text box, and its buttons.
		answerLabel: "Your answer",
		otherLabel: "Or type your own answer",
		submit: "Submit",
		submitting: "Submitting…",
		decline: "Decline",
		// The card: a row per text to copy, its button, the button's name, and what the row says when it was refused.
		copy: "Copy",
		copied: "Copied",
		copyText: (text: string) => `Copy ${text}`,
		copyRefused: "Couldn't copy. Select the text and copy it by hand.",
		invalid: "Pick an option or type an answer of 1 to 4,000 characters.",
		failed: "Couldn't send your answer. Check the request and try again.",
		// A card its agent closed because the person had answered in the chat.
		chatAnswer: "Answered in the chat, not on this card. The agent noted:",
		// A card its agent took back, and why.
		takenBack: (why: string) => `Taken back: ${why}`,
		// A settled question in the transcript: the link to the card that asked, and its words when they are not the
		// person's own.
		toCard: "Show the question",
		declined: "Declined",
		expired: "Nobody answered in time",
		settled: (text: string) => `Answered in the chat: ${text}`,
	},
});
