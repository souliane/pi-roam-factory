// The texts of the score card (`texts.ts` takes them in). Each figure has its name and what it means.

export const scoreTexts = {
	score: "Score",
	scoreLine:
		"What became of the factory's work, this month and the one before. It is no grade: small numbers say little, and what couldn't be counted says so.",
	scoreMerged: "Merged",
	scoreMergedLine: "As GitHub shows it.",
	scoreTime: "From start to merge",
	scoreTimeLine: "The middle one, half of them were faster. It begins when the factory first sees the wish.",
	scorePassed: "Passed the first review",
	scorePassedLine: "Few of them mean that building leaves much for the review to find.",
	scoreIdle: "Rounds that changed nothing",
	scoreIdleLine:
		"The finding was answered, and the commit stayed as it was. Many of them mean that the review finds too little that counts.",
	scoreBack: "Came back within two weeks",
	scoreBackLine:
		"Opened again, reverted, or the default branch failed right after it. What was merged lately can still come back.",
	scoreCost: "Cost of each",
	scoreCostLine: "On average, as far as the models' providers say what they charge.",
	scoreShare: (hits: number, of: number) => `${hits} of ${of}`,
	scoreShareWith: (hits: number, of: number, percent: string) => `${hits} of ${of} (${percent})`,
	scoreMeasured: (figure: string, measured: number, of: number) => `${figure}, known for ${measured} of ${of}`,
	scoreUnknown: "Not known",
	scoreNone: "Nothing to count",
	scoreMonth: (month: string, figure: string) => `${month}: ${figure}`,
};
