// What only GitHub knows, such as a new issue or checks that are done: every repository is glanced at several times a
// minute, and a loop is due at once where GitHub shows it something else than just before it last looked. While GitHub
// wants to be asked less often, few loops look by themselves and the repositories say so.

import {
	type Ctx,
	type EpochMs,
	epochNow,
	NO_TIME,
	type PiRoamPrincipal,
	sleep,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import type { Glanced } from "./engine/glance.ts";
import type { RunProgram } from "./engine/run.ts";
import type { TickInput } from "./engine/shapes.ts";
import { askEngine, type Engine } from "./engine-call.ts";
import { GLANCE_MS, loopKey, withNews } from "./schedule.ts";
import { sayOn } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine, LoopRunLine, RepositoryLine } from "./tables.ts";

type Own = Ctx<PiRoamPrincipal>;

/** Under this mark a repository says that Factory holds back. */
const MARK = "allowance";
const ASKED_LESS =
	"GitHub wants to be asked less often for now, so Factory looks for news less often until that is over.";

/** What holds where nothing is asked. */
const NOTHING_SEEN: Glanced = { isLow: false, seen: new Map() };

/** Runs until the store ends. */
export function watchGitHub(parts: Parts): void {
	parts.self.onLive(async (ctx) => {
		/** By factory: until when it isn't glanced for. */
		const resting = new Map<FactoryId, EpochMs>();
		while (true) {
			await glanceAtAll(parts, resting, ctx);
			await sleep(GLANCE_MS, ctx);
		}
	});
}

async function glanceAtAll(parts: Parts, resting: Map<FactoryId, EpochMs>, ctx: Own): Promise<void> {
	const { rows, tx } = parts;
	const found = await tx(
		async (own) => ({
			factories: await rows.everyFactory(own),
			repositories: await rows.everyRepository(own),
			runs: await rows.everyLoopRun(own),
		}),
		ctx,
	);
	for (const factory of found.factories) {
		if ((resting.get(factory.factory) ?? NO_TIME) > epochNow()) continue;
		const glanced = await glanceFor(parts, factory, watched(factory, found), ctx);
		if (glanced === undefined) continue;
		if (glanced.isLow) resting.set(factory.factory, parts.looks.holdBack(epochNow()));
		await tx((own) => noted(parts, own, factory.factory, glanced.seen), ctx);
	}
}

/** The repositories of a factory with a loop that is on. */
function watched(
	{ factory }: FactoryLine,
	{ repositories, runs }: { readonly repositories: readonly RepositoryLine[]; readonly runs: readonly LoopRunLine[] },
): readonly string[] {
	const on = new Set(
		runs.filter((run) => run.factory === factory && run.nextRunAt !== NO_TIME).map((run) => run.name),
	);
	return repositories.filter((each) => each.factory === factory && on.has(each.name)).map((each) => each.repository);
}

/** `undefined`: GitHub couldn't be asked. The loops still look now and then, and say what is wrong. */
async function glanceFor(
	{ reach }: Parts,
	factory: FactoryLine,
	repositories: readonly string[],
	ctx: Own,
): Promise<Glanced | undefined> {
	if (repositories.length === 0) return NOTHING_SEEN;
	const asked = { repositories, label: factory.label };
	const said = await askEngine(reach, factory, (use, go) => use.glance(go, asked), ctx);
	return said.kind === "answered" ? said.answer : undefined;
}

/** Says on the repositories whether Factory holds back, whatever heard of it, and has the loops look that have news. */
async function noted(parts: Parts, tx: Tx, factory: FactoryId, seen: Glanced["seen"]): Promise<void> {
	const { rows, shown, pulse } = parts;
	const now = epochNow();
	const news = withNews(await rows.loopRunsOf(tx, factory), seen, shown, now);
	const notice = parts.looks.isHeld(now) ? ASKED_LESS : undefined;
	for (const { name } of await rows.repositoriesOf(tx, factory))
		await sayOn(parts, tx, { factory, name }, MARK, notice);
	for (const { name, loop } of news) tx.update(rows.loopRuns, { factory, name, loop }, { nextRunAt: now });
	if (news.length > 0) pulse.beat();
}

/** Notes what GitHub shows a loop just before it looks: whatever changes from then on is news for it. */
export async function beforeLook(
	{ shown }: Parts,
	{ engine, run }: { readonly engine: Engine; readonly run: RunProgram },
	at: Parameters<typeof loopKey>[0] & Pick<TickInput, "loop">,
	{ repository, settings }: Pick<TickInput, "repository" | "settings">,
): Promise<void> {
	const asked = { repositories: [repository], label: settings.label };
	// biome-ignore lint/plugin: what can't be glanced at is news at the next glance, and the look says what is wrong
	const glanced = await engine.glance(run, asked).catch(() => undefined);
	const seen = glanced?.seen.get(repository);
	if (seen === undefined) shown.delete(loopKey(at));
	else shown.set(loopKey(at), seen[at.loop]);
}
