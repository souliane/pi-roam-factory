// The skills the agents of a piece of work were given, by what they had to do with them: read, or only know of.

import type { GivenTo } from "./step-history.ts";

/** The step an agent's task belongs to, on "How it works". */
export const STEP_OF = {
	code: "building",
	review: "reviewing",
	second: "second-look",
	ship: "fixing",
} as const satisfies Record<GivenTo["task"], string>;

type Had = GivenTo["skills"][number];

/** Those an agent had to read, and those it was only told of. */
export function apart(skills: readonly Had[]): { readonly read: readonly Had[]; readonly offered: readonly Had[] } {
	return {
		read: skills.filter(({ why }) => why !== "offered"),
		offered: skills.filter(({ why }) => why === "offered"),
	};
}

/** The sets the skills are from, each once at each commit. */
export function setsOf(skills: readonly Had[]): readonly Pick<Had, "set" | "commit">[] {
	return [...new Map(skills.map(({ set, commit }) => [`${set} ${commit}`, { set, commit }])).values()];
}
