// While nobody is signed in to GitHub on the machine, nothing of a factory goes on: one card says so, whatever ran into it
// first and however many repositories there are. It goes by itself as soon as anything hears GitHub again.

import { epochNow, type Tx, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import { ASKS_FOR_A_PAUSE, NOBODY_SIGNED_IN } from "./engine/trouble.ts";
import type { EngineFailure } from "./engine-kept.ts";
import { SIGN_IN } from "./question-keys.ts";
import { SIGN_IN_CARD } from "./sign-in-card.ts";
import { NONE, putQuestion, takeBack } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { QuestionLine, RepositoryLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

/**
 * Asks once while nobody is signed in, and takes it back once GitHub answers; `said`: how a look or a check at it ended.
 * One that GitHub refused for having been asked too much has all the others hold back.
 */
export async function noteSignIn(
	parts: Parts,
	tx: Tx,
	at: Pick<RepositoryLine, "factory" | "name" | "repository">,
	said: { readonly kind: "answered" } | EngineFailure,
): Promise<void> {
	if (said.kind === "failed" && said.text === ASKS_FOR_A_PAUSE) parts.looks.holdBack(epochNow());
	if (said.kind === "answered" || !(await parts.rows.hasLoopOn(tx, at.factory)))
		return forgetSignIn(parts, tx, at.factory);
	// Any other failure says nothing about the sign-in. And whoever answered knows it, whatever they said.
	if (said.text !== NOBODY_SIGNED_IN || (await questionOf(parts, tx, at.factory)) !== undefined) return;
	putQuestion(parts, tx, {
		factory: at.factory,
		name: at.name,
		repository: at.repository,
		question: uuidv7(),
		key: SIGN_IN,
		// Of no loop: the engine never hears of it.
		loop: SIGN_IN,
		card: "stuck",
		// A page from before it had one choice alone may still send words.
		wordsDecide: true,
		...SIGN_IN_CARD,
		links: [],
		answer: "",
		words: "",
		status: "",
		session: NONE,
		request: NO_REQUEST,
	});
}

/** Takes the question back, and forgets that somebody answered it. */
export async function forgetSignIn(parts: Parts, tx: Tx, factory: FactoryId): Promise<void> {
	const row = await questionOf(parts, tx, factory);
	if (row !== undefined) await takeBack(parts, tx, row);
}

/** Whatever was said, they know it: the question stays, so that nobody is asked twice, until it works again. */
export function signInAnswered({ rows }: Parts, tx: Tx, { question }: QuestionLine): void {
	tx.update(rows.questions, { question }, { answer: "known", request: NO_REQUEST });
}

async function questionOf({ rows }: Parts, tx: Tx, factory: FactoryId): Promise<QuestionLine | undefined> {
	return (await rows.questionsOf(tx, factory)).find(({ key }) => key === SIGN_IN);
}
