// The texts about skills: the sets in the settings, and the notice when a required one is missing.

export const skillTexts = {
	skills: "Skills",
	skillsLine:
		"How work is done here, for the agents: sets of skills, each a git repository. A set stays as you took it until you take a newer one.",
	skillSetAdd: "Add a set",
	skillSetAddLine: "Its repository on GitHub, such as acme/skills. Take only what you trust: it steers the agents.",
	skillSetShort: (count: number, commit: string) => `${count === 1 ? "1 skill" : `${count} skills`}, as of ${commit}`,
	skillSetHasNewer: (short: string) => `${short}. There is a newer one.`,
	skillSetFetching: "Fetching it from GitHub…",
	skillSetSee: "See the set as of then",
	skillTwice: (names: string) => `In more than one set: ${names}. Agents get the one of the upper set.`,
	skillSetLook: "Look for a newer one",
	skillSetNewer: (names: string) => `There is a newer one. It changes: ${names}.`,
	skillSetNewerSame: "There is a newer one. It changes no skill's own folder.",
	skillSetPaths: (name: string, now: string, before: string) => `${name}: ${now}. Before: ${before}.`,
	skillSetLost: (name: string, why: string) =>
		`${name} can't be used then: ${why}. Work waits where a step always reads it.`,
	skillSetGone: "it is no longer in the set",
	skillSetOthers:
		"Other files of the set may have changed, too, such as a script that a skill has agents run: look first.",
	skillSetCompare: "See the changes",
	skillSetTake: "Take the newer one",
	skillSetRemove: "Remove the set",
	skillSetRemoveTitle: (repository: string) => `Remove ${repository}?`,
	skillSetRemoveWarning: "Agents that have to read a skill of it can't start then.",
	skillOffered: "Offered",
	skillNotRead: "Not looked at since the update",
	skillFitsIn: (files: string) => `Read where there is ${files}`,
	skillMissing: "Work waits, since an agent has no skill it has to read:",
} as const;
