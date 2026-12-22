// The texts of the factory's pages and cards (`messages.ts` holds the plugin's one catalog and takes them in).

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
		"A factory works on your GitHub repositories by itself: it builds what you ask for, reviews it and merges it.",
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
	presetWorkingLine: "Every loop runs.",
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
	waitsOff: "Its loop is off: switch it on, and this goes on.",
	waitsBusy: (full: string) => `The machine is busy (${full}): this goes on when there is room.`,
	waitsSetup: "The setup of its repository fails: see the question in the Inbox.",
	answer: "Answer",
	answerOf: (name: string) => `Answer: ${name}`,
	sessionAsks: "The agent asks you something in its session.",
	answerInSession: "Answer in the session",
	answerInSessionOf: (name: string) => `Answer in the session: ${name}`,
	more: "More",
	moreOf: (name: string) => `More about ${name}`,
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
	every: (length: string) => `Every ${length}`,
	lastRun: (when: string) => `Last run ${when}`,
	neverRan: "Hasn't run yet",
	nextRun: (when: string) => `Next run ${when}`,
	nextRunSoon: "Next run in a moment",
	noNextRun: "Off: runs only when you press Run now",
	noNextRunReader: "Off",
	lookingNow: "Looking at GitHub…",
	didNothing: "Looked, and there was nothing to do.",
	runNow: "Run now",
	runLoopNow: (loop: string) => `Run now: ${loop}`,
	someFailed: (failed: number, all: number) => `${failed} of ${all} repositories failed; the others went on.`,
	showRepositories: (count: number) => `How it went in ${count} repositories`,

	// Loops of one's own.
	ownLoops: "Your own loops",
	ownLoopsLine:
		"An instruction of yours that runs at its times, each time in a new session, and hands you what it found.",
	ownLoopsNone: "There is none yet.",
	newOwnLoop: "New loop",
	addTemplate: (name: string) => `Add "${name}"`,
	changeOwnLoop: "Change",
	deleteOwnLoop: "Delete",
	deleteOwnQuestion: (name: string) => `Delete "${name}"?`,
	deleteOwnWarning: "It runs no more. What it handed in stays.",
	ownName: "Name",
	ownNameExample: "Press review",
	ownText: "What the agent does each time",
	ownWhen: "When it runs",
	ownWhenDays: "On days of the week",
	ownWhenEvery: "Again and again",
	ownDays: "Days",
	ownAt: "At",
	ownZone: "Time zone",
	ownZoneServer: "The server's",
	ownPlace: "Works in",
	ownPlaceNone: "Where a new session starts",
	ownPlaceBack: "Back to where a new session starts",
	ownMissingName: "Give it a name.",
	ownMissingText: "Write what the agent does.",
	ownMissingDays: "Choose at least one day.",
	ownMissingTime: "Choose a time.",
	ownStartsOff: "It starts switched off: switch it on in the list when it is as you want it.",
	everyDayAt: (time: string) => `Every day at ${time}`,
	weekdaysAt: (time: string) => `Monday to Friday at ${time}`,
	daysAt: (days: string, time: string) => `${days} at ${time}`,
	inZone: (when: string, zone: string) => `${when} (${zone})`,
	ownNextOff: "Off",
	ownRunning: "At work now",
	ownWaits: "Its session waits for your answer",
	nothingNew: "Nothing new",
	ownSession: "Session of the last run",
	ownSessionNow: "Session",
	newsOpen: "Open it",
	newsSession: "Open its session",
	newsTalk: "Talk about it",
	newsSeen: "Seen",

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
	ticketStarts: (repositories: number, agents: number) =>
		repositories === 1 ? "Starts in 1 repository." : `Starts in ${repositories} repositories, ${agents} at a time.`,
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
	picturesPublicLine: "The repository is public, so everybody sees them.",
	actionsFor: (repository: string) => `Actions for ${repository}`,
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
	agents: "Agents at once",
	agentsLine: "Together, over all your repositories.",
	tries: "Tries",
	triesLine: "How often one piece of work is tried before the factory says that it is stuck.",
	keepDays: "Delete sessions after",
	keepDaysLine:
		"When a piece of work is done, its sessions leave the lists; after this time they are deleted for good.",
	keepDaysNone: "At once",
	privateWords: "Private words",
	privateWordsLine: "Such as the names of clients: they never get into a public repository.",
	privateWordsCount: (count: number) => (count === 0 ? "None" : `${count}`),
	privateWordsField: "One word or name on each line",
	privateWordsTooMany: "At most 200 lines of 100 characters each.",
	merging: "Merging",
	mergeAsk: "Ask me",
	mergeAskLine: "A card asks you before each merge.",
	mergeItself: "Merge by itself",
	mergeItselfLine: "Merges when checks are green and the review passed.",
	mergeWarned: (repositories: string) => `Before it merges by itself, look at the warnings above: ${repositories}.`,
	label: "Label",
	labelLine: "Issues with this label are coded, and pull requests with it are shipped.",
	labelInvalid: "Write a label of 1 to 50 characters.",
	howOften: "How often",
	oftenTitle: "How often each loop looks at GitHub",
	instruction: "Instruction",
	instructionLine: (loop: string) => `What an agent is told when ${loop} starts it.`,
	instructionShipped: "The shipped text.",
	instructionChanged: "Changed by you.",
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
	presetMissing: "Choose what shall run.",

	// A question's card.
	seeChange: "See the change",
	answered: (choice: string) => `Your answer: ${choice}`,
	answerFailed: "Your answer didn't arrive. Try again.",
} as const;
