// Gets a session's folder ready before the session is made: runs the repository's own setup in it (`engine/provision.ts`).
//
// One that fails is no failed try of an agent. It would fail for every other piece of work in that repository, too, so
// nothing starts there for a while, and one card asks what to do. Only where the branch itself changed the setup, the
// session starts all the same: it can repair that.

import {
	type Ctx,
	epochNow,
	epochPlus,
	NO_TIME,
	type PiRoamPrincipal,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { byOutsider } from "./brief.ts";
import type { SetUp } from "./engine/provision.ts";
import { machineOf } from "./engine-call.ts";
import { programsOn } from "./programs.ts";
import { NONE, putQuestion, takeBack } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { QuestionLine, SessionLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

/** The key of a repository's question about its setup, where another question has its piece of work's. */
export const SETUP = "setup";

const AGAIN = "Try again";
const WITHOUT = "Start without it";

/** How long nothing starts in a repository after its setup failed; then it is tried again. */
const HOLD_MS = 30 * 60_000;

type Own = Ctx<PiRoamPrincipal>;

/** Whether session `run` may be made now. If not, it waits again, as if it had never been started. */
export async function folderReady(parts: Parts, run: string, ctx: Own): Promise<boolean> {
	const { rows, reach, tx } = parts;
	const found = await tx(async (own) => {
		const row = await own.get(rows.sessions, { run });
		const factory = row === undefined ? undefined : await own.get(rows.factories, { factory: row.factory });
		return row === undefined || factory === undefined ? undefined : { row, factory };
	}, ctx);
	// Gone or made already: what follows sees to that. A stranger's setup is never run.
	if (found === undefined || found.row.session !== NONE) return true;
	if (found.row.task === "review" && byOutsider(found.row)) return true;

	const machine = await machineOf(reach, found.factory, ctx);
	if (machine === undefined) throw new Error("The machine in the settings can't be reached.");
	const done = await reach.engine().setUp(await programsOn(machine, ctx), found.row.folder);
	return tx((own) => noted(parts, own, found.row, done), ctx);
}

/** Writes down how the setup ended; answers whether the session may be made. */
async function noted(parts: Parts, tx: Tx, { run }: SessionLine, done: SetUp): Promise<boolean> {
	const { rows } = parts;
	const row = await tx.get(rows.sessions, { run });
	// Nobody wants it any more.
	if (row?.status !== "working") return true;
	const at = { factory: row.factory, name: row.name };
	const repository = await tx.get(rows.repositories, at);
	if (repository === undefined) return true;
	if (done.kind !== "failed") await worksAgain(parts, tx, at);
	if (done.kind === "none") return true;
	if (done.kind === "ready") {
		const env = JSON.stringify({ ...done.set, ...JSON.parse(row.env) });
		tx.update(rows.sessions, { run }, { env, facts: withSetup(row, { log: done.log }) });
		return true;
	}
	if (done.isOwn || repository.withoutSetup) {
		const setup = { log: done.log, failed: done.why };
		tx.update(rows.sessions, { run }, { facts: withSetup(row, setup) });
		return true;
	}
	const warnings = {
		...repository.warnings,
		[SETUP]: [{ text: `Its setup fails, so nothing starts there. ${done.why}` }],
	};
	tx.update(rows.repositories, at, { setupUntil: epochPlus(epochNow(), HOLD_MS), warnings });
	tx.update(rows.sessions, { run }, { status: "waiting" });
	tx.update(rows.items, { ...at, key: row.key }, { waits: "setup" });
	if ((await setupQuestion(parts, tx, at)) === undefined)
		putQuestion(parts, tx, {
			...at,
			question: uuidv7(),
			repository: repository.repository,
			key: SETUP,
			loop: row.task,
			card: "stuck",
			title: `The setup of ${repository.repository} fails`,
			text: `Before a session starts in ${repository.repository}, its .factory/setup runs. It failed, so nothing starts there.\n\n${done.why}\n\n“${WITHOUT}” lets the agents work without it, for example to repair it.`,
			choices: [AGAIN, WITHOUT],
			links: [],
			answer: "",
			session: NONE,
			request: NO_REQUEST,
		});
	parts.pulse.beat();
	return false;
}

/** A person answered the question about a repository's setup. */
export function setupAnswered(
	{ rows, pulse }: Parts,
	tx: Tx,
	{ factory, name, question }: QuestionLine,
	answer: string,
): void {
	tx.delete(rows.questions, { question });
	// Declined: it is tried again when its time comes.
	if (answer === AGAIN || answer === WITHOUT)
		tx.update(rows.repositories, { factory, name }, { setupUntil: NO_TIME, withoutSetup: answer === WITHOUT });
	pulse.beat();
}

async function worksAgain(parts: Parts, tx: Tx, at: At): Promise<void> {
	const { rows } = parts;
	const repository = await tx.get(rows.repositories, at);
	if (repository === undefined || (repository.setupUntil === NO_TIME && !repository.withoutSetup)) return;
	const { [SETUP]: _failed, ...warnings } = repository.warnings;
	tx.update(rows.repositories, at, { setupUntil: NO_TIME, withoutSetup: false, warnings });
	const question = await setupQuestion(parts, tx, at);
	if (question !== undefined) await takeBack(parts, tx, question);
}

async function setupQuestion({ rows }: Parts, tx: Tx, at: At): Promise<QuestionLine | undefined> {
	return (await rows.questionsAt(tx, at)).find(({ key }) => key === SETUP);
}

function withSetup({ facts }: SessionLine, setup: { readonly log: string; readonly failed?: string }): string {
	return JSON.stringify({ ...JSON.parse(facts), setup });
}
