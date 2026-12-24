// What the person of a factory called things in Pi: their places, such as projects, and the repositories of every factory.
// The engine keeps them out of what gets public (`engine/known-here.ts`); it can't see them itself.

import { type Ctx, type PiRoamPrincipal, RolePlaces, until } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { asPerson } from "../shared/as-person.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine } from "./tables.ts";

/** Each once. Sessions aren't among them: their names are sentences. */
export async function namesHere(
	{ reach, rows, tx }: Parts,
	{ person }: Pick<FactoryLine, "person">,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<readonly string[]> {
	const repositories = await tx(async (own) => {
		const factories = await rows.everyFactory(own);
		const all = await Promise.all(factories.map(({ factory }) => rows.repositoriesOf(own, factory)));
		return all.flat().map(({ repository }) => repository);
	}, ctx);
	const places = await asPerson(
		reach.host(),
		person,
		async (own) => {
			const under = await (await own.get(Things, {})).pi({}, own);
			const asked = { under, kind: "", containers: true, makes: "", activity: false };
			const { list } = await own.get(RolePlaces, asked);
			return (await until(list, () => true, own)).rows.map(({ name }) => name);
		},
		ctx,
	);
	return [...new Set([...repositories, ...places])];
}
