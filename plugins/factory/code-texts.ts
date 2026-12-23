// The texts of comparing a factory with what is shipped, and of a factory as files.

/** Taken into the plugin's one catalog (`messages.ts`). */
export const codeTexts = {
	// Compared with what is shipped.
	differs: (count: number) => (count === 1 ? "1 thing isn't as shipped" : `${count} things aren't as shipped`),
	differsLine: "See each one, and take it back if you like.",
	differsTitle: "What differs from what is shipped",
	differsNone: "Nothing differs from what is shipped.",
	originHere: "Changed here.",
	originRepository: (repository: string) => `From ${repository}.`,
	shippedIs: (line: string, value: string) => `${line} Shipped: ${value}.`,
	takeBack: "Back to shipped",
	takeBackOf: (what: string) => `Back to shipped: ${what}`,
	takeBackWarning: "Your own text is gone then.",
	nowAndShipped: (now: string, shipped: string) => `Now: ${now}. Shipped: ${shipped}.`,
	linesDiffer: (count: number) => (count === 1 ? "1 line differs." : `${count} lines differ.`),
	linesOf: (count: number) => (count === 1 ? "1 line of text." : `${count} lines of text.`),
	showLines: "Show the lines",
	lineGone: "Goes:",
	lineNew: "Comes:",
	lineEmpty: "(an empty line)",
	model: "Model",
	thinking: "Thinking",
	stepDefault: "Every step",
	stepCheck: "Checking",
	stepCode: "Building",
	stepReview: "Reviewing",
	stepShip: "Repairing",
	stepAsAbove: "as in every step",
	whenAndOn: (when: string, onOrOff: string) => `${when}, ${onOrOff.toLowerCase()}`,
	modelNone: "Pi's default for new sessions",
	modelFrom: (model: string, provider: string) => `${model} from ${provider}`,
	madeWith: (runs: string, model: string) => `${runs}; ${model}`,
	modelWith: (model: string, thinking: string) => `${model}, thinking ${thinking}`,
	wordsNone: "none",
	runsItself: "Runs by itself",
	partOf: (whose: string, what: string) => `${whose}: ${what}`,

	// The factory as files.
	file: "As files",
	fileSave: "Save as files",
	fileSaveLine: "To keep, to compare, or to set up another factory the same way.",
	fileHas:
		"One archive: factory.json with the settings, how each loop is set and your own loops, and each text you changed in a file of its own. The machine and the folders stay out, and so does every sign-in.",
	fileRepositories: "With the names of the repositories, and with the skills",
	filePrivateWords: "With the private words",
	fileWordsInside: (words: string) => `Private words stand in your own texts and go in as they are: ${words}.`,
	fileDownload: "Save",
	fileRead: "Read from files",
	fileReadLine: "Shows first what would change; nothing changes before you say so.",
	fileReadTitle: "What the files would change",
	fileChoose: "Choose the archive, or factory.json with its texts",
	fileUnreadable: (why: string) => `The file could not be read: ${why}`,
	fileNoArchive: "This archive can't be opened.",
	fileNoFactory: "There is no factory.json among these files.",
	fileWhen: "When",
	fileNoJson: "factory.json isn't valid JSON.",
	fileNoJsonAt: (line: number) => `factory.json isn't valid JSON: look at line ${line}.`,
	fileOther: "This factory.json doesn't describe a factory.",
	fileNewer: "These files come from a newer version. Update the plugin first.",
	fileSame: "Everything is as the files say.",
	fileKeeps: "Loops, repositories and skills the files don't name stay as they are.",
	fileApply: (count: number) => (count === 1 ? "Make this change" : `Make these ${count} changes`),
	fileFromTo: (from: string, to: string) => `${from} → ${to}`,
	fileNewLoop: (name: string) => `New loop: ${name}`,
	fileNewRepository: (name: string) => `New repository: ${name}`,
	fileGoneLoop: (name: string) => `Without the loop: ${name}`,
	fileGoneRepository: (name: string) => `Without the repository: ${name}`,
	fileNotTaken: "Not taken from the files",
	fileNoModel: (what: string, model: string) => `${what}: this Pi doesn't offer the model ${model}.`,
	fileNeedsModel: (what: string) =>
		`${what}: it can't be switched on without a model. Choose one for it, or for new sessions in Pi.`,
	fileNameTwice: (name: string) => `Two of your loops are called ${name}, so it isn't clear which one is meant.`,
	before: "Settings from before",
	beforeLine: (when: string) =>
		`A factory that was in this folder before left its settings, written ${when}. Its history isn't in them.`,
	beforeTake: "Look at them",
	beforeLeave: "Leave them",
	beforeOnBoard: "Settings from before are here.",
	copyKept: (when: string) =>
		`A copy of all this is kept beside the clones, in .factory-settings, also when the factory is deleted. Written ${when}.`,
	copyFailed: (why: string) => `The copy beside the clones could not be written: ${why}`,
	fileModels: "Looking which models this Pi offers…",

	// What is wrong in a file, and where.
	faultAt: (file: string, line: number, where: string, what: string) => `${file}, line ${line}, ${where}: ${what}`,
	faultIn: (file: string, what: string) => `${file}: ${what}`,
	faultUnknown: "this version doesn't know it.",
	faultMissing: (field: string) => `"${field}" is missing.`,
	faultNoText: "there is no file of this name.",
	faultUnused: "factory.json doesn't name it.",
	faultNoZone: "nobody knows this time zone.",
	faultTwice: "two loops have this name.",
	faultNumber: (min: number, max: number) => `write a whole number from ${min} to ${max}.`,
	faultText: (min: number, max: number) => `write a text of ${min} to ${max} characters.`,
	faultList: (min: number, max: number) => `write a list of ${min} to ${max} entries.`,
	faultOne: (values: string) => `write one of these: ${values}.`,
	faultForm: "it isn't written as it should be.",
	faultYesNo: "write true or false.",
	faultFields: "write fields in { }.",

	// The repository that holds a factory's code.
	code: "As code",
	codeRepository: "The factory's repository",
	codeRepositoryLine:
		"Once an hour the factory looks there for merged changes and asks you which of them to take over.",
	codeRepositoryExample: "acme/factory",
	codeNone: "None",
	codeLooking: "Looking at GitHub…",
	codeLooked: (when: string) => `Looked ${when}.`,
	justNow: "just now",
	codeLookedNever: "Not looked at yet.",
	codeAtCommit: "The commit",
	codeTook: "Taken over last",
	codeEmpty: "It has no factory.json yet: propose what stands here, and merge that.",
	codeWrong: "Nothing was taken over, since this is wrong there",
	codeHere: (count: number) =>
		count === 1 ? "1 thing was changed here only" : `${count} things were changed here only`,
	codeHereLine: (count: number) =>
		count === 1
			? "It stays as it is. Propose it, and both say the same again."
			: "They stay as they are. Propose them, and both say the same again.",
	codeLook: "Look now",
	codePropose: "Propose to the repository",
	codeProposing: "Opening a pull request…",
	codeProposed: "The pull request",
	codeWaits: "Your changes wait in a pull request. Merge or close it, then look again.",
	codeAsks: "New settings to take over",
	codeNews: (count: number, repository: string) =>
		count === 1
			? `1 thing is new in ${repository}. Take it over?`
			: `${count} things are new in ${repository}. Take them over?`,
	shippedNews: (count: number) =>
		count === 1
			? "This update brings a new text for a loop where you have your own. Take it over?"
			: `This update brings ${count} new texts for loops where you have your own. Take them over?`,
	codeTakeAll: "Take all",
	codeChoose: "Choose",
	codeTakeChosen: (count: number) => `Take the chosen ones (${count})`,
	codeAnswered: (count: number) => (count === 0 ? "You kept yours." : `You took ${count}.`),
	codeKeep: "Keep mine",
	codeAsking: (count: number) =>
		count === 1
			? "1 new thing waits for your answer in the Inbox."
			: `${count} new things wait for your answer in the Inbox.`,
	codeFromTo: (what: string, to: string) => `${what}: ${to}`,
	codeText: (what: string, lines: number) => `${what}: ${lines === 1 ? "1 line" : `${lines} lines`} changed`,
	codeTitle: "Change the factory as it was changed on its own page",
	codeTitleFirst: "Write down the factory as it is",
	codeBodyFirst:
		"The settings and loops of the factory as they are now. Once this is merged, the factory looks here once an hour and asks which changes to take over.",
	codeBody: "Changed in the factory's settings:",
	codeNotPublic: "Not proposed, since everybody could read these names there",
	codeUnsaid: "Changed here, and the repository's file says nothing about it",
	codeAskedAgain: "You are asked again at the next look.",
	codeInTheWay: (files: string) =>
		`Nothing was proposed: ${files} stands there already, without a factory.json. Rename it there, or choose another repository.`,
	codeRepairFirst: (why: string) => `Nothing was proposed. Repair the file there first: ${why}`,
	codeNothingHere: "Nothing was changed here only.",
	codeGoneFactory: "This factory is gone.",
	codeMayNot: "Who follows this repository may no longer change the factory: choose the repository again.",
	codeNotTaken: (what: string, why: string) => `${what} could not be taken over: ${why}`,
} as const;
