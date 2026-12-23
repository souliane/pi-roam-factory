// The plugin's texts people read.

import { statusPlugin } from "./plugin.ts";

export const messages = statusPlugin.messages({
	en: {
		kindTitle: "Status line",
		line: (said: string) => `How things stand: ${said}`,
		details: "How things stand",

		// The line.
		load: (load: string) => `Load ${load}`,
		memory: (share: string) => `Memory ${share}`,
		disk: (share: string) => `Disk ${share}`,
		away: "Machine away",
		ai: (left: string) => `AI ${left}`,
		aiUntil: (left: string, when: string) => `AI ${left} until ${when}`,
		aiMore: (left: string, when: string) => `AI ${left}, more ${when}`,
		aiUnknown: "AI not known",

		// The details.
		machine: "Pi's machine",
		loadLabel: "Load",
		loadOf: (load: string, processors: number) =>
			processors === 1 ? `${load} on 1 processor` : `${load} on ${processors} processors`,
		memoryLabel: "Memory in use",
		diskLabel: "Disk in use",
		notTold: "not told",
		readAt: (when: string) => `Read ${when}.`,
		neverRead: "The machine couldn't be read yet.",
		awaySince: (when: string) => `The machine can't be read. The figures are from ${when}.`,
		allowance: "AI allowance left",
		back: (when: string) => `Full again: ${when}`,
		seen: (when: string) => `as of ${when}`,
		leftUnknown: "not known: it began anew, and nobody has used it since",
		allowanceAway: "The file that tells it can't be read.",
		allowanceForm: "What the file says isn't in the form that is read here.",
		allowanceOld: "The file that tells it hasn't been written to for a while.",
		allowanceNone: "The file names no sign-in that was used.",

		// What a role lets a person do (Share).
		tickRead: "See how things stand",
	},
});
