// The texts about the sets of skills in the settings.

export const skillTexts = {
	skills: "Skills",
	skillsLine:
		"How work is done here, for the agents: sets of skills, each a git repository. A set stays as you took it until you take a newer one.",
	skillSetAdd: "Add a set",
	skillSetAddLine: "Its repository on GitHub, such as acme/skills. Take only what you trust: it steers the agents.",
	skillSetAt: (commit: string) => `As of ${commit}`,
	skillSetNever: "Not fetched yet",
	skillSetSee: "See the set as of then",
	skillSetCompare: "See what is newer",
	skillSetTake: "Take the newest",
	skillSetRemove: "Remove the set",
	skillSetRemoveTitle: (repository: string) => `Remove ${repository}?`,
	skillSetRemoveWarning: "Agents are offered none of its skills from their next start on.",
} as const;
