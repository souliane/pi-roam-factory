// While nobody is signed in to GitHub on the machine, nothing of a factory goes on: one card says so, whatever ran into it
// first and however many repositories there are. It goes by itself as soon as anything hears GitHub again.

import { type EpochMs, epochNow, type Tx, uuidv7 } from "@earendil-works/pi-roam/v1";
import { clock } from "./clock.ts";
import type { FactoryId } from "./contract.ts";
import { NOBODY_SIGNED_IN } from "./engine/trouble.ts";
import type { EngineFailure } from "./engine-kept.ts";
import { LOOK } from "./question.ts";
import { SIGN_IN } from "./question-keys.ts";
import { checkAgain, NONE, putQuestion, takeBack, tellSoon } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { QuestionLine, RepositoryLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

/** Whoever declines knows it. The question stays, so that nobody is asked twice, until it works again. */
const KNOWN = "known";

/** Asks once while nobody is signed in, and takes it back once GitHub answers; `said`: how a look at it ended. */
export async function noteSignIn(
	parts: Parts,
	tx: Tx,
	at: Pick<RepositoryLine, "factory" | "name" | "repository">,
	said: { readonly kind: "answered" } | EngineFailure,
): Promise<void> {
	const open = await questionOf(parts, tx, at.factory);
	if (said.kind === "answered") {
		if (open !== undefined) await takeBack(parts, tx, open);
		return;
	}
	// Any other failure says nothing about the sign-in.
	if (said.text !== NOBODY_SIGNED_IN || (open !== undefined && open.answer !== LOOK)) return;
	if (open !== undefined) tx.delete(parts.rows.questions, { question: open.question });
	putQuestion(parts, tx, {
		factory: at.factory,
		name: at.name,
		repository: at.repository,
		question: uuidv7(),
		key: SIGN_IN,
		// Of no loop: the engine never hears of it.
		loop: SIGN_IN,
		card: "stuck",
		wordsDecide: true,
		...signInCard(open === undefined ? undefined : epochNow()),
		links: [],
		answer: "",
		words: "",
		status: "",
		session: NONE,
		request: NO_REQUEST,
	});
}

/** `lookedAt`: when somebody had pressed that it should look again. */
function signInCard(lookedAt: EpochMs | undefined): Pick<QuestionLine, "title" | "text" | "choices"> {
	const again = lookedAt === undefined ? "" : `Looked again at ${clock(lookedAt)}, and still: `;
	return {
		title: "Nobody is signed in to GitHub",
		text: [
			`${again}${again === "" ? "Nobody" : "nobody"} is signed in to GitHub on the factory's machine, so nothing goes on.`,
			"Sign in there, as the user the agents work as: run `gh auth login` in a terminal. No work is lost, it goes on where it was.",
			`This card goes by itself once it works again. “${LOOK}” looks at once.`,
		].join("\n\n"),
		choices: [LOOK],
	};
}

export async function signInAnswered(parts: Parts, tx: Tx, row: QuestionLine, answer: string): Promise<void> {
	const { rows, pulse } = parts;
	const { question, factory } = row;
	const answered = answer === LOOK ? LOOK : KNOWN;
	tx.update(rows.questions, { question }, { answer: answered, request: NO_REQUEST });
	if (answered === KNOWN) return;
	const loops = (await rows.loopsOf(tx, factory)).filter(({ on }) => on);
	for (const { name } of await rows.repositoriesOf(tx, factory)) {
		checkAgain(parts, tx, { factory, name });
		for (const { loop } of loops) await tellSoon(parts, tx, { factory, name }, loop);
	}
	pulse.beat();
}

async function questionOf({ rows }: Parts, tx: Tx, factory: FactoryId): Promise<QuestionLine | undefined> {
	return (await rows.questionsOf(tx, factory)).find(({ key }) => key === SIGN_IN);
}
