// What a chat may do about one piece of work, beside writing tickets: read it whole, have it tried again, stop its session.
// A merge, and a yes to a stranger's text, stay a person's answer on the card.

import {
	type Context,
	type Ctx,
	type Implementation,
	invalid,
	type PiRoamPrincipal,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import type { FactoryId, WorkAsked } from "./contract.ts";
import { YES } from "./engine/cards.ts";
import { askEngine } from "./engine-call.ts";
import { SETUP } from "./folder-setup.ts";
import { messages } from "./messages.ts";
import { whyOf } from "./names.ts";
import type { FactoryStore } from "./own.server.ts";
import { answered } from "./question-answer.ts";
import { boardLine, notListed, takenStep } from "./rows.ts";
import { AS_ON_THE_BOARD } from "./status-text.ts";
import type { At, Parts } from "./store-parts.ts";
import type { ItemLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";
import { workText } from "./work-text.ts";

type Members = Pick<Implementation<typeof FactoryStore>, "work" | "tryAgain" | "stop" | "handingOver">;
type Asked = WorkAsked & { readonly factory: FactoryId };

export function chatMembers(parts: Parts): Members {
	return {
		handingOver: (_args, ctx) =>
			parts.tx(async (tx) => {
				const all = await parts.rows.everyFactory(tx);
				return all.filter(({ chatsHandOver }) => chatsHandOver).map(({ workspace }) => workspace);
			}, ctx),
		work: async (asked, ctx) => ({ text: await workOf(parts, asked, ctx) }),
		tryAgain: (asked, ctx) => parts.tx((tx) => tryAgain(parts, tx, asked), ctx),
		stop: (asked, ctx) => stop(parts, asked, ctx),
	};
}

async function workOf(parts: Parts, asked: Asked, ctx: Context): Promise<string> {
	const { rows, reach, tx } = parts;
	const { factory, repository, item, steps, given } = await tx(async (own) => {
		const at = await placeOf(parts, own, asked);
		const found = await itemOf(parts, own, at, asked);
		return {
			factory: await own.get(rows.factories, { factory: asked.factory }),
			repository: at.repository,
			item: found,
			steps: found === undefined ? [] : await rows.stepsOf(own, found),
			given: found === undefined ? [] : await rows.givenTo(own, found),
		};
	}, ctx);
	const line = item === undefined ? undefined : boardLine(item);
	const number = asked.number ?? line?.number ?? null;
	const why = line === undefined ? "" : whyOf(line, AS_ON_THE_BOARD);
	const about = { why, steps: steps.map(takenStep), given };
	if (factory === undefined || number === null) return workText(line, about, null);
	const said = await askEngine(reach, factory, (use, run) => use.onGitHub(run, repository, number), ctx);
	return workText(line, about, said.kind === "failed" ? `GitHub could not be read: ${said.text}` : said.answer);
}

/** As a person's "Try again" on the card, which goes. */
async function tryAgain(parts: Parts, tx: Tx, asked: Asked): Promise<null> {
	const at = await placeOf(parts, tx, asked);
	const isSetup = asked.number === undefined && asked.key === undefined;
	const key = isSetup ? SETUP : (await itemOf(parts, tx, at, asked))?.key;
	const open = (await parts.rows.questionsAt(tx, at)).find((each) => each.key === key && each.answer === "");
	// Another question than whether to try again is a person's to answer.
	if (open === undefined || !open.choices.includes(YES.stuck)) throw refused("notStuck");
	const person = (await tx.get(parts.rows.factories, { factory: asked.factory }))?.person;
	if (open.request !== NO_REQUEST && person !== undefined)
		tx.start(parts.jobs.withdraw, { request: open.request, person }, { key: open.request });
	await answered(parts, tx, open, YES.stuck);
	parts.pulse.beat();
	return null;
}

/** Stops the agent as a person would in its session: the factory then asks how it goes on. */
async function stop(parts: Parts, asked: Asked, ctx: Context): Promise<null> {
	const item = await parts.tx(async (tx) => itemOf(parts, tx, await placeOf(parts, tx, asked), asked), ctx);
	const line = item === undefined ? undefined : boardLine(item);
	const session = line?.state === "reviewing" ? line.review : line?.building;
	const isAtWork = ["checking", "building", "reviewing", "fixing"].includes(line?.state ?? "") && line?.waits === null;
	if (!session || !isAtWork) throw refused("notAtWork");
	await parts.reach.host().root(async (own: Ctx<PiRoamPrincipal>) => {
		const control = await own.get(SessionControl, { session });
		// One that hasn't begun, or waits for an answer, would take the stop without a word and go on later.
		if ((await control.answer({}, own)).state !== "working") throw refused("notAtWork");
		await control.stop({}, own);
	}, ctx);
	return null;
}

async function placeOf({ rows }: Parts, tx: Tx, { factory, repository }: Asked): Promise<At & { repository: string }> {
	const row = await tx.get(rows.repositories, { factory, name: repository.toLowerCase() });
	if (row === undefined) throw notListed(repository);
	return { factory, name: row.name, repository: row.repository };
}

/** An issue's line and that of its pull request have numbers of their own. */
async function itemOf({ rows }: Parts, tx: Tx, at: At, { number, key }: Asked): Promise<ItemLine | undefined> {
	const all = await rows.itemsAt(tx, at);
	return key === undefined ? all.find(({ item }) => item.number === number) : all.find((each) => each.key === key);
}

function refused(key: "notStuck" | "notAtWork") {
	const message = messages.message(key);
	return invalid("args", `souliane.factory: ${messages.in(undefined).render(message)}`, { message });
}
