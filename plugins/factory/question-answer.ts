// What an answer to a question does to the store's rows, whoever gave it.

import type { Tx } from "@earendil-works/pi-roam/v1";
import { setupAnswered } from "./folder-setup.ts";
import { LOOK } from "./question.ts";
import { SETUP, SIGN_IN } from "./question-keys.ts";
import type { Said } from "./question-run.ts";
import { signInAnswered } from "./sign-in.ts";
import { tellSoon } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { QuestionLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

export async function answered(parts: Parts, tx: Tx, row: QuestionLine, said: Said): Promise<void> {
	if (row.key === SETUP) return setupAnswered(parts, tx, row, said);
	// Words alone have one thing to do there: look again.
	if (row.key === SIGN_IN) return signInAnswered(parts, tx, row, said.answer || LOOK);
	const { factory, name, key, loop, question } = row;
	tx.update(parts.rows.questions, { question }, { ...said, status: "answered" });
	tx.update(parts.rows.items, { factory, name, key }, { request: NO_REQUEST });
	await tellSoon(parts, tx, { factory, name }, loop);
}
