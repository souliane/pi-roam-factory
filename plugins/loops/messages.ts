// The plugin's texts people read.

import { runTimeTexts } from "../shared/texts.ts";
import { loopsPlugin } from "./plugin.ts";

export const messages = loopsPlugin.messages({
	en: {
		...runTimeTexts,
		kindTitle: "Loops",
		view: "Loops",
		yourLoops: "Your own loops",
		yourLoopsLine:
			"An instruction of yours that runs at its times, each time in a new session, and hands you what it found.",
		noLoops: "There is none yet.",
		newLoop: "New loop",
		readyMade: "Ready-made loops",
		readyMadeLine: "Pick one to start from. It is off until you switch it on, and its text is yours to change.",
		change: "Change",
		delete: "Delete",
		deleteQuestion: (name: string) => `Delete "${name}"?`,
		deleteWarning: "It runs no more. What it handed in stays.",
		unsaved: "Changed, not saved yet.",
		name: "Name",
		nameExample: "Press review",
		text: "What the agent does each time",
		when: "When it runs",
		whenDays: "On days of the week",
		whenEvery: "Again and again",
		days: "Days",
		at: "At",
		zone: "Time zone",
		zoneServer: "The server's",
		place: "Works in",
		placeNone: "Default",
		placeLine:
			"Default is where a new session starts. It reads what strangers write and can use all that its user on that machine can: files, sign-ins, the network.",
		asPi: "It works as the user that runs Pi, so it can read and change all that Pi keeps. Choose a machine with a user of its own for it.",
		placeBack: "Back to the default",
		missingName: "Give it a name.",
		missingText: "Write what the agent does.",
		missingDays: "Choose at least one day.",
		missingTime: "Choose a time.",
		startsOff: "It starts switched off: switch it on in the list when it is as you want it.",
		everyDayAt: (time: string) => `Every day at ${time}`,
		weekdaysAt: (time: string) => `Monday to Friday at ${time}`,
		daysAt: (days: string, time: string) => `${days} at ${time}`,
		inZone: (when: string, zone: string) => `${when} (${zone})`,
		nextOff: "Off",
		atWork: "At work now",
		waits: "Its session waits for your answer",
		nothingNew: "Nothing new",
		session: "Session of the last run",
		sessionNow: "Session",
		newsOpen: "Open it",
		newsSession: "Open its session",
		newsTalk: "Talk about it",
		newsSeen: "Seen",

		// A loop's line and its form, shared with nobody.
		on: "On",
		off: "Off",
		every: (length: string) => `Every ${length}`,
		runNow: "Run now",
		runLoopNow: (loop: string) => `Run now: ${loop}`,
		of: (what: string, said: string) => `${what}: ${said}`,
		howOften: "How often",
		noModel: "No model chosen: the agent thinks with what a new session here starts with.",
		instructionInvalid: "Write an instruction of 1 to 20,000 characters.",
		save: "Save",

		// The settings.
		keepDays: "Delete sessions after",
		keepDaysLine:
			"When a run is over, the session of the one before leaves the lists; after this time it is deleted for good.",
		keepDaysNone: "At once",

		// What a role lets a person do with a list of loops (Share).
		tickRead: "See the loops and what they brought",
		tickSwitch: "Switch loops and run them now",
		tickConfigure: "Make, change and delete loops",
		tickResult: "Hand in the result of a loop",

		// Refusals.
		noLoop: "There is no such loop.",
		modelFirst: "Choose a model first, for this loop or for new sessions in Pi: an agent can't work without one.",
		noZone: (zone: string) => `There is no time zone called ${zone}.`,
		runOver: "This session's work is over: nothing more is taken from it.",
		newsTitle: "A loop has something for you",

		// The ready-made loops.
		pressReview: "Press review",
		pressReviewLine: "What is new in your subjects, from the sources you name, on weekdays at seven.",
		architectureReview: "Architecture review",
		architectureReviewLine: "The three things in a repository that cost the most to live with, once a week.",
		bugHunt: "Bug hunt",
		bugHuntLine: "Uses what a repository makes like a person and tells what broke, with the steps, once a week.",
		tidyIssues: "Tidy issues",
		tidyIssuesLine: "Doubles, done ones and unclear ones among the open issues, once a week. It only proposes.",
		docsCheck: "Docs still right",
		docsCheckLine: "Each sentence in README and docs that is no longer true, with the right one, once a week.",
		packageUpdates: "Package updates",
		packageUpdatesLine: "What is outdated or has a security hole, and what an update breaks, once a week.",
		forgottenBranches: "Forgotten branches",
		forgottenBranchesLine: "Work left lying for 14 days: worth finishing, landed or no longer needed, once a week.",
	},
});
