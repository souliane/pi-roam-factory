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
import type { TicketId } from "./contract.ts";
import { isDone } from "./endings.ts";
import type { SetUp } from "./engine/provision.ts";
import type { Task } from "./engine/shapes.ts";
import { machineOf } from "./engine-call.ts";
import { none } from "./none.ts";
import { programsOn } from "./programs.ts";
import { AGAIN, REPAIR, repairTicket, setupCard, WITHOUT } from "./setup-card.ts";
import { NONE, putQuestion, takeBack, writeTicket } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import type { QuestionLine, RepositoryLine, SessionLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

/** The key of a repository's question about its setup, where another question has its piece of work's. */
export const SETUP = "setup";

/** How long nothing starts in a repository after its setup failed; then it is tried again. */
const HOLD_MS = 30 * 60_000;

const FAILS = "Its setup fails, so nothing starts there.";
const REPAIRED = "An agent repairs its setup; nothing else starts there.";
const REPAIR_WAITS = "Its setup waits for an agent to repair it: switch Coding on. Nothing else starts there.";

const NO_TICKET = none<TicketId>();
const NOTHING: ReadonlySet<string> = new Set();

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
	// How the setup is on a branch that repairs it says nothing about the others.
	const isRepair = (await repairKeys(parts, tx, repository)).has(row.key);
	if (done.kind !== "failed" && !isRepair) await worksAgain(parts, tx, at);
	if (done.kind === "none") return true;
	if (done.kind === "ready") {
		const env = JSON.stringify({ ...done.set, ...JSON.parse(row.env) });
		tx.update(rows.sessions, { run }, { env, facts: withSetup(row, { log: done.log }) });
		return true;
	}
	if (isRepair || done.isOwn || repository.withoutSetup) {
		const setup = { log: done.log, failed: done.why, ...(isRepair ? { isTask: true } : {}) };
		tx.update(rows.sessions, { run }, { facts: withSetup(row, setup) });
		return true;
	}
	tx.update(rows.sessions, { run }, { status: "waiting" });
	tx.update(rows.items, { ...at, key: row.key }, { waits: "setup" });
	await holdUp(parts, tx, repository, { task: row.task, done });
	parts.pulse.beat();
	return false;
}

/** Lets nothing start in `repository` for a while, and asks once what to do, unless an agent repairs it already. */
async function holdUp(
	parts: Parts,
	tx: Tx,
	repository: RepositoryLine,
	{ task, done }: { readonly task: string; readonly done: Extract<SetUp, { readonly kind: "failed" }> },
): Promise<void> {
	const { factory, name, setupFailedAt, setupCause, setupBase } = repository;
	const now = epochNow();
	const isRepaired = (await repairKeys(parts, tx, repository)).size > 0;
	const state = isRepaired ? await repairWords(parts, tx, repository) : FAILS;
	tx.update(
		parts.rows.repositories,
		{ factory, name },
		{
			setupUntil: epochPlus(now, HOLD_MS),
			setupCause: done.cause,
			setupFailedAt: now,
			setupBase: done.base,
			warnings: withWarning(repository, `${state} ${done.why}`),
		},
	);
	if (isRepaired || (await setupQuestion(parts, tx, { factory, name })) !== undefined) return;
	const before = setupFailedAt === NO_TIME ? undefined : { at: setupFailedAt, cause: setupCause, base: setupBase };
	putQuestion(parts, tx, {
		factory,
		name,
		question: uuidv7(),
		repository: repository.repository,
		key: SETUP,
		loop: task,
		card: "stuck",
		...setupCard(repository.repository, { ...done, at: now }, before),
		links: [],
		answer: "",
		session: NONE,
		request: NO_REQUEST,
	});
}

function withWarning({ warnings }: RepositoryLine, text: string): RepositoryLine["warnings"] {
	return { ...warnings, [SETUP]: [{ text }] };
}

/** The coding loop starts the agent that repairs, so it has to be on. */
async function repairWords({ rows }: Parts, tx: Tx, { factory }: RepositoryLine): Promise<string> {
	const loop = await tx.get(rows.loops, { factory, loop: "code" satisfies Task });
	return loop?.on === true ? REPAIRED : REPAIR_WAITS;
}

/** The pieces of work that repair the setup of a repository and aren't over: the ticket's, and its pull request's. */
export async function repairKeys(
	{ rows }: Parts,
	tx: Tx,
	{ factory, name, setupRepair }: RepositoryLine,
): Promise<ReadonlySet<string>> {
	if (setupRepair === NO_TICKET) return NOTHING;
	const items = await rows.itemsAt(tx, { factory, name });
	return new Set(items.filter((row) => row.ticket === setupRepair && !isDone(row)).map(({ key }) => key));
}

/** After a tick: once the repair is over, however it ended, what waited tries the setup at once. */
export async function repairOver(parts: Parts, tx: Tx, at: At): Promise<void> {
	const repository = await tx.get(parts.rows.repositories, at);
	if (repository === undefined || repository.setupRepair === NO_TICKET) return;
	if ((await repairKeys(parts, tx, repository)).size > 0) return;
	tx.update(parts.rows.repositories, at, { setupRepair: NO_TICKET, setupUntil: NO_TIME });
	parts.pulse.beat();
}

/** A person answered the question about a repository's setup. */
export async function setupAnswered(
	parts: Parts,
	tx: Tx,
	{ factory, name, question }: QuestionLine,
	answer: string,
): Promise<void> {
	const { rows, pulse } = parts;
	tx.delete(rows.questions, { question });
	const at = { factory, name };
	const repository = await tx.get(rows.repositories, at);
	if (repository === undefined) return;
	// Declined: it is tried again when its time comes.
	if (answer === AGAIN || answer === WITHOUT)
		tx.update(rows.repositories, at, { setupUntil: NO_TIME, withoutSetup: answer === WITHOUT });
	if (answer === REPAIR) {
		const said = repository.warnings[SETUP]?.[0]?.text ?? repository.setupCause;
		const why = said.replace(FAILS, "").trim();
		const ticket = repairTicket(repository.repository, { why });
		const warnings = withWarning(repository, `${await repairWords(parts, tx, repository)} ${why}`);
		const setupRepair = await writeTicket(parts, tx, { factory, by: "Factory", chosen: [repository], ...ticket });
		tx.update(rows.repositories, at, { setupRepair, setupUntil: epochPlus(epochNow(), HOLD_MS), warnings });
	}
	pulse.beat();
}

async function worksAgain(parts: Parts, tx: Tx, at: At): Promise<void> {
	const { rows } = parts;
	const repository = await tx.get(rows.repositories, at);
	if (repository === undefined) return;
	const { setupFailedAt, setupUntil, withoutSetup } = repository;
	// Version 0.0.1 kept of "Start without it" only that.
	if (setupFailedAt === NO_TIME && setupUntil === NO_TIME && !withoutSetup) return;
	const { [SETUP]: _failed, ...warnings } = repository.warnings;
	tx.update(rows.repositories, at, {
		setupUntil: NO_TIME,
		withoutSetup: false,
		setupCause: "",
		setupFailedAt: NO_TIME,
		setupBase: "",
		warnings,
	});
	const question = await setupQuestion(parts, tx, at);
	if (question !== undefined) await takeBack(parts, tx, question);
}

async function setupQuestion({ rows }: Parts, tx: Tx, at: At): Promise<QuestionLine | undefined> {
	return (await rows.questionsAt(tx, at)).find(({ key }) => key === SETUP);
}

function withSetup(
	{ facts }: SessionLine,
	setup: { readonly log: string; readonly failed?: string; readonly isTask?: boolean },
): string {
	return JSON.stringify({ ...JSON.parse(facts), setup });
}
