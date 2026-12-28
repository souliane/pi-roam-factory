// The texts of the factory's pages and cards (`messages.ts` holds the plugin's one catalog and takes them in).

import { runTimeTexts } from "../shared/texts.ts";
import { howTexts } from "./how-texts.ts";
import { pictureTexts } from "./picture-texts.ts";
import { scoreTexts } from "./score-texts.ts";

/** Said wherever something needs the place of the clones and there is none. */
export const NO_PLACE = "Choose the machine and the folder first.";

const NO_MODEL = "No model is chosen for the agents. Choose one in the factory's settings.";
const MODEL_GONE =
	"The model chosen for the agents can't be used: its connection is gone, or it isn't offered here any more. " +
	"Choose another one in the factory's settings.";

/** Why no session can be made without a model: `none` is chosen, or the chosen one is `gone`. */
export const MODEL_WHY = { none: NO_MODEL, gone: MODEL_GONE } as const;

/** Whether `pause` lasts until a person chose a model. */
export function waitsForModel(pause: string): boolean {
	return pause === NO_MODEL || pause === MODEL_GONE;
}

/** What `en` says on the pages; a text with values is a function. */
export const pageTexts = {
	...howTexts,
	...scoreTexts,
	...pictureTexts,
	kindTitle: "Factory",
	view: "Board and loops",

	// The app.
	appAreas: "Elsewhere in Pi",
	newChat: "New chat",
	sessions: "Sessions",
	inbox: "Inbox",
	allFactories: "All factories",
	waitingCount: (count: number) => (count === 0 ? "Nothing waits for you." : `${count} waiting for you.`),
	workingCount: (count: number) => `${count} being worked on.`,
	failingCount: (count: number) => (count === 1 ? "1 loop failed." : `${count} loops failed.`),
	railWaiting: (count: number) => `${count} waiting`,
	noFactory: "No factory yet",
	noFactoryLine:
		"A factory works on your GitHub repositories by itself: it builds what you ask for, reviews it, and merges it when you say yes.",
	noFactoryReader: "Ask an owner of this Pi to make one, or to let you see theirs.",
	makeFactory: "Make a factory",
	startApp: (setting: string) => `Open Pi with Factory: choose it under ${setting}.`,
	startAppSetting: "Start app",

	// The commands in the command menu.
	commandTicket: "Write a ticket…",
	commandPause: "Factory: pause all…",

	// The presets and what each does.
	presets: "What runs",
	presetWorking: "Working",
	/** Said where a factory is made, which has this label and asks before each merge. */
	presetWorkingLine:
		"Builds issues with the label factory, reviews every open pull request there and posts that on GitHub, asks you before each merge.",
	presetReviews: "Reviews only",
	presetReviewsLine: "Pull requests are reviewed; nothing is coded, repaired or merged.",
	presetOff: "Off",
	presetOffLine: "Nothing new starts; agents already at work go on.",
	pause: "Pause",
	pauseAsk: (factory: string) => `Pause ${factory}?`,
	presetOwn: "Your own choice",
	presetOwnLine: "The loops were switched one by one.",

	// What stands in the way.
	noFolder: "Choose the machine and the folder for the clones; until then no repository is worked on.",
	noRepositories: "No repository is on the list yet: add one, so that the loops have something to work on.",
	openSettings: "Open the settings",
	openOnGitHub: "Open on GitHub",
	checkAgain: "Check again",
	goesOn: (what: string, when: string) => `${what} It goes on at ${when}.`,
	triesAgain: "The factory tries again by itself.",
	fixThenRun: "Fix this, then press Run now.",
	fixThenCheck: "Fix this, then press Check again.",
	of: (what: string, said: string) => `${what}: ${said}`,
	warnings: (count: number) =>
		count === 1 ? "1 warning about your repositories" : `${count} warnings about your repositories`,
	settings: "Settings",

	// The two parts of the page.
	parts: "Parts of this page",
	board: "Board",
	loops: "Loops",

	// The Board.
	laneYou: "Waiting for you",
	laneYouLine: "Answer these and work goes on.",
	laneYouEmpty: "Nothing needs you.",
	laneWorking: "Working",
	laneWorkingLine: "An agent is on it.",
	laneWorkingEmpty: "Nothing here right now.",
	laneGithub: "Waiting for GitHub",
	laneGithubLine: "Checks are running, or it is next in line.",
	laneGithubEmpty: "Nothing here right now.",
	laneDone: "Done",
	laneDoneEmpty: "Nothing finished yet.",
	laneTitle: (lane: string, count: number) => `${lane} (${count})`,
	emptyTitle: "Nothing here yet",
	emptyLookingTitle: "Looking at GitHub…",
	emptyLooking: "The first look takes a moment; what it finds shows up here by itself.",
	emptyOff:
		"All loops are off: pick what runs above to begin. Then your tickets, issues and pull requests show up here.",
	emptyReader: "All loops are off. Once one is on, tickets, issues and pull requests show up here.",
	emptyPulls: "Open a pull request, and it shows up here with what the factory does about it.",
	emptyIssues: (label: string) =>
		`Write a ticket, or label an issue "${label}", and it shows up here with what the factory does about it.`,
	// A line's links: short, so that they fit one row of a phone; a screen reader gets the whole name.
	onGitHub: "GitHub",
	onGitHubOf: (name: string) => `On GitHub: ${name}`,
	built: "Built here",
	builtOf: (name: string) => `Built here: ${name}`,
	review: "Review",
	reviewOf: (name: string) => `Review: ${name}`,
	change: "Change",
	changeOf: (name: string) => `See the change: ${name}`,
	cost: (amount: string) => `Cost ${amount}.`,
	waitsPlace: "Waits for a free agent.",
	waitsTaken: "Another agent is at this work or on its branch: this goes on after that.",
	waitsOff: "Its loop is off: switch it on, and this goes on.",
	waitsBusy: (full: string) => `The machine is busy (${full}): this goes on when there is room.`,
	waitsHold: "On hold, until somebody lets it go on.",
	waitsSetup: "The setup of its repository fails: see the question in the Inbox.",
	answer: "Answer",
	answerOf: (name: string) => `Answer: ${name}`,
	asksSoon: "The card in your Inbox comes in 20 minutes at most, if that is still so then.",
	sessionAsks: "The agent asks you something in its session.",
	answerInSession: "Answer in the session",
	answerInSessionOf: (name: string) => `Answer in the session: ${name}`,
	more: "More",
	moreOf: (name: string) => `More about ${name}`,
	turnFirst: "Do this first",
	turnFirstMark: "First",
	turnNotFirst: "Not first any more",
	turnHold: "On hold",
	turnGoOn: "Go on",
	turnOf: (what: string, name: string) => `${what}: ${name}`,
	/** After what goes on now. */
	turnHoldLine: "Nothing new begins after that.",
	turnHoldTicket: "Nothing new begins for it.",
	/** Where a pull request is before its review: found alone would sound like the beginning. */
	reviewNext: "Review next",
	stepOf: (at: number, all: number) => ` · step ${at} of ${all}`,
	nowLine: (working: number, waiting: number) => {
		const work = working === 0 ? "None at work" : `${working} at work`;
		if (waiting === 0) return `${work}, nothing waits for you.`;
		return `${work}, ${waiting} ${waiting === 1 ? "waits" : "wait"} for you.`;
	},
	numbered: (repository: string, number: number) => `${repository} #${number}`,
	stuck: "Stuck",
	ticketDone: (done: number, all: number) => `${done} of ${all} ${all === 1 ? "repository" : "repositories"} done`,
	finishedLines: (count: number) => `Finished (${count})`,

	// The loops.
	loopCode: "Coding",
	loopCodeLine: (label: string) => `Turns tickets and the open issues labelled "${label}" into pull requests.`,
	loopReview: "Reviewing",
	loopReviewLine: "Reads each new version of an open pull request and says what is wrong with it.",
	loopShip: "Shipping",
	loopShipLine: (label: string) =>
		`Repairs the pull requests the factory opened, or labelled "${label}", and brings them to the merge.`,
	on: "On",
	off: "Off",
	looksWhen: "It looks as soon as there is something new.",
	...runTimeTexts,
	noNextRun: "Off: runs only when you press Run now",
	noNextRunReader: "Off",
	lookingNow: "Looking at GitHub…",
	didNothing: "Looked, and there was nothing to do.",
	runNow: "Run now",
	runLoopNow: (loop: string) => `Run now: ${loop}`,
	someFailed: (failed: number, all: number) => `${failed} of ${all} repositories failed; the others went on.`,
	showRepositories: (count: number) => `How it went in ${count} repositories`,

	// A ticket.
	writeTicket: "Write a ticket",
	writeTicketIn: (factory: string) => `Write a ticket: ${factory}`,
	ticketLine: "One task, worked on in each repository you choose, with a pull request in each.",
	ticketTitle: "What should be different?",
	ticketTitleExample: "Move to Python 3.14",
	ticketText: "What to do, and how one sees that it is done",
	ticketWhere: "In which repositories?",
	ticketAll: (count: number) => `All (${count})`,
	ticketPublic: (count: number) => `All public ones (${count})`,
	ticketChosen: "Choose",
	ticketNoneChosen: "Choose at least one repository.",
	ticketStarts: (repositories: number) =>
		repositories === 1 ? "Starts in 1 repository." : `Starts in ${repositories} repositories, as there is room.`,
	ticketCodingOff: "Coding is off, so this waits until you switch it on.",
	ticketPrivate: "Your text stays here; the pull requests say it in their own words.",
	ticketMissing: "Write a title and what to do.",
	ticketTooLong: "The text may have 20,000 characters at most.",
	ticketSend: "Start",
	ticketStop: "Stop this ticket",
	ticketStopQuestion: "Stop this ticket?",
	ticketStopWarning: "Nothing new starts for it. Pull requests that are open stay open.",

	// The repositories in the settings.
	repositories: "Repositories",
	addRepositories: "Add repositories",
	catalogLine: "The repositories you may write to",
	catalogReading: "Reading your repositories from GitHub…",
	catalogNone: "GitHub shows no repository you may write to. Type its name as owner/name.",
	catalogNoMatch: "None fits. Type the whole name as owner/name to add one that isn't shown.",
	catalogAgain: "Read the list again",
	catalogPublic: (count: number) => `Choose all public ones (${count})`,
	catalogOthers: "Show archived ones and forks",
	searchRepositories: "Search, or type owner/name",
	addChosen: (count: number) => (count === 0 ? "Add" : `Add ${count}`),
	isPublic: "Public",
	isPrivate: "Private",
	isArchived: "Archived",
	isFork: "Fork",
	checking: "Checking GitHub and the clone…",
	checkedWell: (when: string) => `Everything is in place, checked ${when}.`,
	checkedWarned: (when: string) => `It works, checked ${when}. Please look at what stands below.`,
	neverChecked: "Not checked yet.",
	picturesOnGitHub: "Pictures on GitHub",
	onGitHubCount: (on: number, all: number) =>
		`What a review saw, as a comment on its pull request: on in ${on} of ${all}`,
	picturesPrivateLine: "Only who may see the repository sees them.",
	remove: "Remove",
	removeQuestion: (repository: string) => `Remove ${repository}?`,
	removeWarning: "Its lines leave the Board. Its clone and its pull requests stay.",

	// The other settings.
	place: "Folder for the clones",
	placeLine: "Each repository gets a folder of its own in it.",
	choosePlace: "Choose",
	model: "Model",
	modelLine: "The agents think with it. You can change it later in the settings.",
	modelDefault: (model: string) =>
		`${model}, Pi's default for new sessions. You can choose another one later in the settings.`,
	modelMissing: "Choose a model for the agents.",
	noModel: "No model chosen: the agents take Pi's default for new sessions, and can't start without one.",
	stepsTitle: "Steps",
	stepsLine: "Who works on each step, and how long. What a step leaves open is as in every step.",
	stepAll: "Every step",
	stepAsAll: "As in every step",
	stepNoModel: "No model chosen: as in every step.",
	minutes: "Longest time",
	minutesLine: "An agent that takes longer is stopped.",
	triesCount: (count: number) => (count === 1 ? "1 try" : `${count} tries`),
	tries: "Tries",
	triesLine: "How often one piece of work is tried before it steps aside for some hours.",
	keepDays: "Delete sessions after",
	keepDaysLine:
		"A session leaves the lists once its agent is done. This long after its work is done too, it is deleted for good.",
	keepDaysNone: "At once",
	chatsHandOver: "Chats here hand their work to Factory",
	chatsHandOverLine:
		"In this project, a chat's agent changes no code and runs no command: it writes tickets for the factory and watches over them.",
	privateWords: "Private words",
	privateWordsLine:
		"Such as the names of clients: Factory keeps them out of what it pushes and posts in a public repository.",
	privateWordsCount: (count: number) => (count === 0 ? "None" : `${count}`),
	privateWordsField: "One word or name on each line",
	privateWordsTooMany: "At most 200 lines of 100 characters each.",
	merging: "How much Factory does by itself",
	mergeAsk: "Ask me",
	mergeAskLine: "A card asks you before each merge.",
	mergeItself: "By itself",
	mergeItselfLine: "It merges when checks are green and the review passed.",
	mergeHolds: (repositories: string) =>
		repositories === "" ? "Holds for every repository you add." : `Holds for ${repositories}.`,
	mergeHoldsAll: (count: number) => `Holds for all ${count} repositories.`,
	/** The same as in docs/settings.md. */
	mergeAlways:
		"It always asks when a pull request has no checks or makes them weaker, changes what agents are told or given or the folder .factory, has an open comment on a line by somebody without write access, or has a review that told you something in private.",
	mergeWarned: (repositories: string) => `Before it merges by itself, look at the warnings above: ${repositories}.`,
	general: "General",
	label: "Label",
	labelLine: "Issues with this label are coded, and pull requests with it are shipped.",
	labelInvalid: "Write a label of 1 to 50 characters.",
	instruction: "Instruction",
	instructionLine: (loop: string) => `What an agent is told when ${loop} starts it.`,
	instructionShipped: "The shipped text.",
	instructionChanged: "Not the shipped text.",
	unsaved: "Changed, not saved yet.",
	instructionInvalid: "Write an instruction of 1 to 20,000 characters.",
	save: "Save",
	saved: "Saved.",
	backToShipped: "Back to the shipped text",
	backQuestion: "Back to the shipped text?",
	backWarning: (loop: string) => `This replaces your text for ${loop}.`,

	// The making step.
	makeRepositories: "Repositories",
	makeRepositoriesLine: "As on GitHub, for example acme/shop; several with commas. You can add more afterwards.",
	repositoryInvalid: "Write the repository as owner/name.",
	placeMissing: "Choose the folder for the clones.",
	makeCheck:
		"Once it is made, the factory checks at once whether it can use the repositories, and says what is missing.",
	makePreset: "What shall run?",

	// In the status line (the plugin Status).
	statusWork: "Factory",
	statusAtWork: (count: number) => `${count} at work`,
	statusForYou: (count: number) => (count === 1 ? "1 waits for you" : `${count} wait for you`),
	statusFailing: (count: number) => (count === 1 ? "1 loop failed" : `${count} loops failed`),
	statusPaused: "Stands still",

	// A question's card.
	outdated:
		"Its author changed this after you were asked. A yes doesn't count for the new text: it brings you a card with that.",
	outdatedMerge:
		"Things changed since you were asked, so neither button counts now. What you write still goes to an agent.",
	seeChange: "See the change",
	answered: (said: string) => `Your answer: ${said}`,
	answerFailed: "Your answer didn't arrive. Try again.",
	answerOwn: "Or say it in your own words",
	answerSend: "Send",
	ownStarts: "Sent without a button, your words are a yes, and an agent goes by them.",
	ownChanges: "Sent without a button, your words say what to change first. Words never merge.",
	ownReviews: "Sent without a button, your words have an agent review it again, by them.",
	ownAlong: "Your words go along with Yes or No.",
	pressYesOrNo: "Press Yes or No; your words go along.",
	ownWithButton: "Your words go along with the button you press.",
	wordsUnread: (which: string) =>
		`With words in the field, ${which} can't be pressed: nobody would read them. Clear the field first.`,
	pressAButton: "Press a button; your words go along.",
	sayMore: "That isn't enough to act on. Press a button, or say what you want.",
	sayOrMerge: "That isn't enough to act on. To merge, press Merge; to have something changed first, say what.",
} as const;
