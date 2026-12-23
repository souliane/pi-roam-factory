// Which repositories the sheet offers to add, from those GitHub shows, those on the list and what is typed.

import type { Catalog, Repository } from "./contract.ts";
import { repositoryName } from "./repository-name.ts";

type Offered = Catalog["repositories"][number];

/** What a person did in the sheet so far. */
export type Picked = {
	readonly query: string;
	/** Whether archived ones and forks show too. */
	readonly others: boolean;
	readonly chosen: readonly string[];
};

export type Offer = {
	/** The public ones that are neither archived nor a fork, for one press. */
	readonly publicOnes: readonly string[];
	/** Those chosen or typed that GitHub doesn't show. */
	readonly extra: readonly string[];
	/** Those that fit the search. */
	readonly found: readonly Offered[];
	/** Whether archived ones or forks are held back. */
	readonly hasOthers: boolean;
	/** Whether GitHub shows none that isn't on the list already. */
	readonly none: boolean;
};

export function offerOf(
	catalog: readonly Offered[],
	listed: readonly Repository[],
	{ query, others, chosen }: Picked,
): Offer {
	const have = new Set(listed.map(({ repository }) => repository.toLowerCase()));
	const open = catalog.filter(({ repository }) => !have.has(repository.toLowerCase()));
	const usual = open.filter(({ archived, fork }) => !(archived || fork));
	const words = query.trim().toLowerCase();
	const typed = repositoryName(query);
	const known = new Set([...have, ...[...chosen, ...open.map(({ repository }) => repository)].map(lower)]);
	return {
		publicOnes: usual.filter((each) => each.public).map(({ repository }) => repository),
		extra: [
			...chosen.filter((name) => !open.some(({ repository }) => repository === name)),
			...(typed === undefined || known.has(typed.toLowerCase()) ? [] : [typed]),
		],
		found: (others ? open : usual).filter(({ repository }) => repository.toLowerCase().includes(words)),
		hasOthers: open.length > usual.length,
		none: open.length === 0,
	};
}

function lower(name: string): string {
	return name.toLowerCase();
}
