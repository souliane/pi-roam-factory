// The texts about skills: the sets in the settings, those of a step, and the notice when a required one is missing.

export const skillTexts = {
	skills: "Skills",
	skillsLine:
		"How work is done here, for the agents: sets of skills, each a git repository. A set stays as you took it until you take a newer one.",
	skillSetAdd: "Add a set",
	skillSetAddLine: "Its repository on GitHub, such as acme/skills. Take only what you trust: it steers the agents.",
	skillSetShort: (count: number, commit: string) => `${count === 1 ? "1 skill" : `${count} skills`}, as of ${commit}`,
	skillSetFetching: "Fetching it from GitHub…",
	skillSetSee: "See the set as of then",
	skillOrder: "Order of the sets of skills",
	skillOrderLine: "The order counts: of two skills with one name, agents get the one of the upper set.",
	skillSetUp: "Move up",
	skillSetLook: "Look for a newer one",
	skillSetNewer: (names: string) => `There is a newer one. It changes: ${names}.`,
	skillSetNewerSame: "There is a newer one. It changes no skill's own folder.",
	skillSetOthers:
		"Other files of the set may have changed, too, such as a script that a skill has agents run: look first.",
	skillSetCompare: "See the changes",
	skillSetTake: "Take the newer one",
	skillSetRemove: "Remove the set",
	skillSetRemoveTitle: (repository: string) => `Remove ${repository}?`,
	skillSetRemoveWarning: "Agents that have to read a skill of it can't start then.",
	skillOffered: "Offered",
	skillFitsIn: (files: string) => `Read where there is ${files}`,
	skillFits: "Has to be read where there is",
	skillFitsLine:
		"Files, with commas between them, such as manage.py or web/*.ts. In a repository with one of them every agent reads it. Empty: it is only offered.",
	skillFitsInvalid: "Write names of files, with commas between them and without spaces.",
	stepSkillsLine: "What its agents read before they begin.",
	stepSkillsNone: "None",
	stepSkillsOf: (name: string) => `${name}: skills to read`,
	stepSkillsPick:
		"Those with a tick are read at the start, in this order. The others are offered, unless a repository's files ask for them.",
	stepSkillsNoSet: "Add a set of skills below first.",
	skillSetOf: (repository: string) => `Set of skills ${repository}`,
	skillSetNot: "none",
	skillFitsShipped: "as shipped",
	skillInNoSet: "No set has it: agents of this step can't start.",
	skillMissing: "Work waits, since an agent has no skill it has to read:",
} as const;
