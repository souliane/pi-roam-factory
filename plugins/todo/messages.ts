// The plugin's texts people read.

import { todoPlugin } from "./plugin.ts";

export const messages = todoPlugin.messages({
	en: {
		kindTitle: "To-do list",
		view: "To do",
		tickRead: "See the list",
		tickWrite: "Add, change and tick off",
		// The groups of the list.
		asks: "Waits for you",
		working: "At work",
		next: "Next",
		waits: "Waits for something else",
		done: (count: number) => `Done (${count})`,
		empty: "Nothing to do. Add something below, or tell the agent.",
		// Adding one.
		add: "Add",
		newItem: "What is to do?",
		// One item.
		tick: (text: string) => `Done: ${text}`,
		untick: (text: string) => `Not done yet: ${text}`,
		change: (text: string) => `Change: ${text}`,
		who: (name: string) => `With ${name}`,
		waitsFor: (what: string) => `Waits for ${what}`,
		doneWhen: (what: string) => `Done when ${what}`,
		message: "Message",
		// Changing one.
		text: "What",
		whoField: "Who is on it",
		doneWhenField: "Done when",
		up: "Up",
		down: "Down",
		remove: "Remove",
		save: "Save",
		cancel: "Cancel",
		// The button below a session's message field.
		open: (count: number) => `${count} to do`,
		forYou: (count: number) => `${count} for you`,
		openList: (count: number, asking: number) =>
			asking === 0 ? `To-do list: ${count} to do` : `To-do list: ${count} to do, ${asking} for you`,
		// Refusals.
		noItem: (item: number) => `There is no item ${item} on this list.`,
		noProof: (item: number) => `Item ${item} is done only with what shows it.`,
		full: "This list is full. Tick something off or remove it first.",
		noAddress: "A link starts with https:// or http://.",
	},
});
