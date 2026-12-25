// Whether what an agent hands in may go onto GitHub. The engine looks before it posts; asked here, at the tool, the agent is
// still there and says it in other words, and its work isn't stopped for a sentence.

import type { Context, SessionId } from "@earendil-works/pi-roam/v1";
import { type Private, tellsAWeakness, whyNotToPost } from "./engine/privacy.ts";
import type { Ticket } from "./engine/shapes.ts";
import { titleAndBodyIn } from "./session-facts.ts";
import { printedIn } from "./setup-card.ts";
import type { At, Parts, Rows } from "./store-parts.ts";
import type { RepositoryLine } from "./tables.ts";

type Reading = Parameters<Rows["ticketsOf"]>[0];

/** The tickets that concern the repository, as the engine gets them. */
export async function ticketsFor(rows: Rows, tx: Reading, at: At, setupRepair: RepositoryLine["setupRepair"]) {
	const theirs = (await rows.ticketsOf(tx, at.factory)).filter((each) =>
		each.repositories.some((other) => other.toLowerCase() === at.name),
	);
	return theirs.map(
		({ ticket, title, text }): Ticket => ({
			key: `ticket:${ticket}`,
			title,
			text,
			...(ticket === setupRepair ? { unquotable: printedIn(text) } : {}),
		}),
	);
}

type Texts = {
	readonly session: SessionId;
	/** The words of its pull request: they may tell of a weakness that stands on GitHub already. */
	readonly text: string;
	readonly answers: readonly string[];
};

/** What a session's texts hold that must not get onto GitHub, in a few words; `null`: nothing. */
export function heldBack(parts: Parts, { session, text, answers }: Texts, ctx: Context): Promise<string | null> {
	const { rows } = parts;
	return parts.tx(async (tx) => {
		const work = (await rows.runsOf(tx, session)).find(({ status }) => status === "working");
		if (work === undefined) return null;
		const at = { factory: work.factory, name: work.name };
		const repository = await tx.get(rows.repositories, at);
		const factory = await tx.get(rows.factories, { factory: at.factory });
		if (repository === undefined || factory === undefined) return null;
		const priv: Private = {
			words: repository.public === false ? [] : factory.privateWords,
			tickets: await ticketsFor(rows, tx, at, repository.setupRepair),
			said: (await rows.itemsAt(tx, at)).flatMap(({ item }) => item.wishes),
			// Nobody knows yet: then it counts as public.
			isAmongUs: repository.public === false,
		};
		const weaknessIsPublic = tellsAWeakness(titleAndBodyIn(work));
		return whyNotToPost(text, priv, { weaknessIsPublic }) ?? whyNotToPost(answers.join("\n"), priv);
	}, ctx);
}
