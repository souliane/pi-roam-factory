// Which skills a step really gets when some are named: those they need come along, each before the one that needs it. One
// that can't be had is named, with who needs it: nothing is left out in silence. Pure.

export type Needing = { readonly name: string; readonly requires: readonly string[] };

export type Needs<S> =
	| { readonly kind: "all"; readonly skills: readonly S[] }
	/** `by`: the skill that needs it; `null`: it was named itself. */
	| { readonly kind: "missing"; readonly name: string; readonly by: string | null }
	/** The way round, the first name again at its end. */
	| { readonly kind: "circle"; readonly names: readonly string[] };

/** `names` with all they need, from `offered`; of two with one name the first counts. */
export function withNeeds<S extends Needing>(names: readonly string[], offered: readonly S[]): Needs<S> {
	const skills = new Map<string, S>();
	/** Takes `name` in, needed by the last of `way`; answers what stands against it. */
	const take = (name: string, way: readonly string[]): Needs<S> | undefined => {
		if (skills.has(name)) return undefined;
		if (way.includes(name)) return { kind: "circle", names: [...way.slice(way.indexOf(name)), name] };
		const skill = offered.find(({ name: its }) => its === name);
		if (skill === undefined) return { kind: "missing", name, by: way.at(-1) ?? null };
		const against = takeAll(skill.requires, [...way, name]);
		if (against === undefined) skills.set(name, skill);
		return against;
	};
	const takeAll = (all: readonly string[], way: readonly string[]): Needs<S> | undefined => {
		for (const name of all) {
			const against = take(name, way);
			if (against !== undefined) return against;
		}
		return undefined;
	};
	return takeAll(names, []) ?? { kind: "all", skills: [...skills.values()] };
}
