// The texts of comparing a factory with what is shipped, and of a factory as files.

/** Taken into the plugin's one catalog (`messages.ts`). */
export const codeTexts = {
	// Compared with what is shipped.
	differs: "Not as shipped",
	differsTitle: "What differs from what is shipped",
	differsNone: "Nothing differs from what is shipped.",
	takeBack: "Back to shipped",
	takeBackQuestion: "Back to shipped?",
	takeBackLoses: (loops: string) => `Your own instruction for ${loops} goes, too, and can't be brought back.`,
	changesWhat: (whats: string) => `This changes: ${whats}. All else stays as it is.`,
	lineGone: "Goes:",
	lineNew: "Comes:",
	modelWith: (model: string, thinking: string) => `${model}, thinking ${thinking}`,

	// The factory as files.
	file: "As files",
	fileKeep:
		"Deleting this factory deletes its settings, too. Save them as files first if you want to keep them, and note your private words: they are in no file.",
	fileSave: "Save as files",
	fileSaveLine: "To keep, to compare, or to set up another factory the same way.",
	fileHas:
		"One archive: factory.json with the settings, how each loop is set and your own loops, and each text you changed in a file of its own. The machine, the folders, the private words and every sign-in stay out.",
	fileRepositories: "With the names of the repositories, and with the skills",
	fileWordsInside: (words: string) => `Private words stand in your own texts and go in as they are: ${words}.`,
	fileDownload: "Save",
	fileRead: "Read from files",
	fileReadLine: "Shows first what would change; nothing changes before you say so.",
	fileReadTitle: "What the files would change",
	fileChoose: "Choose the archive, or factory.json with its texts",
	fileUnreadable: (why: string) => `The file could not be read: ${why}`,
	fileNoArchive: "This archive can't be opened.",
	fileNoFactory: "There is no factory.json among these files.",
	fileNoJson: "factory.json isn't valid JSON.",
	fileNoJsonAt: (line: number) => `factory.json isn't valid JSON: look at line ${line}.`,
	fileOther: "This factory.json doesn't describe a factory.",
	fileNewer: "These files come from a newer version. Update the plugin first.",
	fileSame: "Everything is as the files say.",
	fileApply: "Take them",
	fileMerges: "Let Factory merge by itself?",
	fileNotTaken: "Not taken from the files",
	fileNoModel: (model: string) => `This Pi doesn't offer the model ${model}: what names it keeps its own.`,
	fileNameTwice: (name: string) => `Two of your loops are called ${name}, so it isn't clear which one is meant.`,
	fileModels: "Looking which models this Pi offers…",

	// What is wrong in a file, and where.
	faultAt: (file: string, line: number, where: string, what: string) => `${file}, line ${line}, ${where}: ${what}`,
	faultIn: (file: string, what: string) => `${file}: ${what}`,
	faultUnknown: "this version doesn't know it.",
	faultPrivate: "left out: private words are kept on the page alone, in no file.",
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
} as const;
