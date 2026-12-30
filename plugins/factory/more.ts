// A chat asks whether a factory may do more than before: merge by itself, or work on one more repository. The card's words
// are the program's, from what it read itself. A yes holds for just those words, for a day: before it is done they are
// written once more, and where they came out differently nothing is changed and a second card says why.

import {
	type Ctx,
	callerKeyOf,
	epochNow,
	invalid,
	type PersonId,
	type PiRoamPrincipal,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import type { Wanted } from "./chat-rule.ts";
import type { FactoryId } from "./contract.ts";
import { withSigns } from "./engine/marks.ts";
import { DO_MORE } from "./engine/own-words.ts";
import type { Item, RepositoryEntry } from "./engine/shapes.ts";
import { askEngine, wordsOf } from "./engine-call.ts";
import { askerOf, isMore, MORE, MORE_TOLD, putAt } from "./question-keys.ts";
import { answererOf, namesOf, type Said } from "./question-run.ts";
import { NOT_ANSWERED, putQuestion, takeBack } from "./store-acts.ts";
import { addedTo, changed } from "./store-changes.ts";
import type { Parts } from "./store-parts.ts";
import { type FactoryLine, isAnswered, type QuestionLine } from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";

const DAY = 24 * 60 * 60_000;
const NAMED = 5;

/** What the card would say now. `all`: every repository it counts for; `news`: said on it, but nothing a yes hangs on. */
type Shown = {
	readonly title: string;
	readonly text: string;
	readonly repository: string;
	readonly all: string;
	readonly news?: string;
};

/** Why no card is shown, for the agent that asked. */
export function notAsked(why: string) {
	return invalid("args", `souliane.factory: ${why}`);
}

type Asked = { readonly factory: FactoryId; readonly wanted: Wanted; readonly person: PersonId };

/** Asks `person`, whose chat it is, with a card, or throws why not. */
export async function askForMore(parts: Parts, { factory, wanted, person }: Asked, ctx: Ctx<PiRoamPrincipal>) {
	const { title, text, repository, all, news = "" } = await shownFor(parts, factory, wanted, ctx);
	await parts.tx(async (tx) => {
		await makeWay(parts, tx, { factory, person }, title);
		putQuestion(parts, tx, {
			factory,
			// Of no repository on the list, and of no loop: what was asked, and by whom, stands in its place.
			name: all,
			loop: JSON.stringify({ ...wanted, person }),
			repository,
			question: uuidv7(),
			key: MORE,
			// The kind that takes no words without a button.
			card: "outsider",
			wordsDecide: false,
			title,
			text: text + news,
			choices: [DO_MORE, "No"],
			links: wanted.repository === undefined ? [] : [{ label: repository, url: `https://github.com/${repository}` }],
			...NOT_ANSWERED,
		});
	}, ctx);
	return { text: "A card in their Inbox asks the person for it. Nothing is changed before their yes." };
}

/** Throws where `person` has such a card, or refused `title` within a day; what is older goes. */
async function makeWay(
	parts: Parts,
	tx: Tx,
	{ factory, person }: Pick<Asked, "factory" | "person">,
	title: string,
): Promise<void> {
	const asked = (await parts.rows.questionsOf(tx, factory)).filter(isMore);
	for (const row of asked.filter((each) => (askerOf(each) ?? person) === person)) {
		const until = putAt(row.question) + DAY;
		if (row.key === MORE_TOLD || until < epochNow()) await takeBack(parts, tx, row);
		else if (!isAnswered(row)) throw notAsked("A card like this is open already. Ask again once it is answered.");
		else if (row.title === title)
			throw notAsked(`They said no. Not to be asked again before ${new Date(until).toISOString()}.`);
	}
}

/** Once question `id` got a yes: notes in its words why that can't be done; `""`: all is as the card showed it. */
export async function lookAgain(parts: Parts, id: string, answer: string | null, ctx: Ctx<PiRoamPrincipal>) {
	const { rows } = parts;
	const row = await parts.tx((tx) => tx.get(rows.questions, { question: id }), ctx);
	if (row?.key !== MORE || answer !== DO_MORE) return;
	const words = await whyNot(parts, row, ctx);
	await parts.tx(async (tx) => tx.update(rows.questions, { question: id }, { words }), ctx);
}

async function whyNot(parts: Parts, row: QuestionLine, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	if (putAt(row.question) + DAY < epochNow()) return "The card was older than a day.";
	if (askerOf(row) === undefined) return "The card was from before an update.";
	if (!(await mayAnswer(parts, row, ctx))) return "Whoever answers has to be allowed to change its settings.";
	try {
		const now = await shownFor(parts, row.factory, JSON.parse(row.loop), ctx);
		return row.text.startsWith(now.text) && now.all === row.name ? "" : "What the card showed has changed since.";
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		return wordsOf(error).replace("souliane.factory: ", "");
	}
}

/** Whether whoever pressed may change the settings now: it is done for them, as their own page would do it. */
async function mayAnswer({ rows, tx }: Parts, { factory, request }: QuestionLine, ctx: Ctx<PiRoamPrincipal>) {
	const at = await tx((own) => own.get(rows.factories, { factory }), ctx);
	const who = await answererOf(request, ctx);
	return at !== undefined && who !== undefined && (await configuredBy(who, at, ctx)) !== undefined;
}

/** What a factory and its place are called for `person`, who may change its settings; `undefined`: they may not. */
export async function configuredBy(
	person: PersonId,
	{ factory, workspace }: Pick<FactoryLine, "factory" | "workspace">,
	ctx: Ctx<PiRoamPrincipal>,
) {
	const things = await ctx.get(Things, {});
	const callerKey = callerKeyOf({ kind: "person", person });
	const thing = await things.answerOf({ workspace, thing: factory, callerKey }, ctx);
	if (thing?.ticks.includes("configure") !== true) return undefined;
	const place = await things.answerOf({ workspace, thing: workspace, callerKey }, ctx);
	// Only an Editor of the place is given its cards.
	return { name: thing.name, place: place?.name ?? "", isEditor: place?.ticks.includes("make") === true };
}

/** Does what a yes was for, or says on a second card why not. A no is kept, so that it isn't asked again at once. */
export async function moreAnswered(parts: Parts, tx: Tx, row: QuestionLine, { answer, words }: Said): Promise<void> {
	const { rows, pulse } = parts;
	const { factory, name, repository, question, title } = row;
	const next = { ...row, question: uuidv7(), request: NO_REQUEST, words: "" };
	tx.delete(rows.questions, { question });
	const line = await tx.get(rows.factories, { factory });
	if (row.key === MORE_TOLD || line === undefined) return;
	if (answer !== DO_MORE) return tx.put(rows.questions, { ...next, answer: "No" });
	if (words !== "") {
		const text = `Nothing was changed, though you said yes to “${title}”. ${words} Tell a chat what you want.`;
		return putQuestion(parts, tx, { ...next, key: MORE_TOLD, title: "It wasn't done", text, choices: ["I know"] });
	}
	if (JSON.parse(row.loop).merge !== undefined) await changed(parts, tx, line, { merge: "by-itself" });
	else if (!(await rows.everyRepository(tx)).some((each) => each.name === name))
		await addedTo(parts, tx, line, { repository });
	pulse.beat();
}

async function shownFor(parts: Parts, factory: FactoryId, wanted: Wanted, ctx: Ctx<PiRoamPrincipal>): Promise<Shown> {
	const { merge, repository } = wanted;
	if ((merge === undefined) === (repository === undefined)) throw notAsked("Ask for one: `merge` or `repository`.");
	const { rows } = parts;
	const { line, every, items } = await parts.tx(async (tx) => {
		const all = await rows.everyRepository(tx);
		const each = await Promise.all(all.filter((row) => row.factory === factory).map((row) => rows.itemsAt(tx, row)));
		return { line: await tx.get(rows.factories, { factory }), every: all, items: each.flat() };
	}, ctx);
	const listed = every.filter((row) => row.factory === factory);
	if (line === undefined) throw notAsked("This factory is gone.");
	const { place } = await namesOf(line, ctx);
	const where = place === "" ? "the factory" : `the factory in “${onOneLine(place)}”`;
	if (repository === undefined) {
		const names = listed.map((each) => each.repository).sort();
		return byItself(line, where, names, items.filter(({ item }) => asksWithoutReason(item)).length);
	}
	const said = await askEngine(parts.reach, line, (use, run) => use.repositories(run), ctx);
	if (said.kind === "failed") throw notAsked(`GitHub could not be read: ${said.text}`);
	const known = new Map(said.answer.repositories.map((entry) => [entry.repository.toLowerCase(), entry]));
	const entry = known.get(repository.toLowerCase());
	if (every.some(({ name }) => name === repository.toLowerCase()))
		throw notAsked("It is on the list already, of this factory or another one.");
	if (entry === undefined || entry.archived || entry.fork)
		throw notAsked(
			`${repository} is none that the factory's sign-in to GitHub can write to, or a fork, or archived.`,
		);
	const others = listed.map((each) => ({
		owner: ownerOf(each.repository),
		public: known.get(each.name)?.public ?? each.public,
	}));
	// One nobody knows it of counts as the other kind.
	if (others.some((each) => each.public !== entry.public))
		throw notAsked("Public and private repositories come together in one factory only by a person, in its settings.");
	const owners = others.map(({ owner }) => owner);
	return oneMore(line, where, entry, owners);
}

/** Whether a finished piece asks only since the factory asks about each: from the yes on, it goes in. */
function asksWithoutReason({ state, asks, weakened, told, sentBack }: Item): boolean {
	const isPlain = asks.length === 0 && weakened.length === 0 && told === null && sentBack === null;
	return state === "asked-to-merge" && isPlain;
}

function byItself({ merge }: FactoryLine, where: string, names: readonly string[], asking: number): Shown {
	if (merge === "by-itself") throw notAsked("It merges by itself already.");
	const [repository] = names;
	if (repository === undefined) throw notAsked("It has no repository yet.");
	const more = names.length > NAMED ? `, and ${names.length - NAMED} more` : "";
	const text = [
		`Shall ${where} merge by itself from now on, in all its repositories (${names.slice(0, NAMED).join(", ")}${more})?`,
		"It merges what passed its review with green checks. A new package and changes below .github/ still ask you.",
		"You can take it back in the factory's settings.",
	].join("\n\n");
	const news =
		asking === 0
			? ""
			: `\n\n${asking === 1 ? "1 that asks" : `${asking} that ask`} “Merge?” now ${asking === 1 ? "goes" : "go"} in, too.`;
	return { title: "Merge by itself?", repository, all: names.join(" "), text, news };
}

function oneMore({ label }: FactoryLine, where: string, entry: RepositoryEntry, owners: readonly string[]): Shown {
	const { repository } = entry;
	const kind = entry.public ? "public" : "private";
	const owner = ownerOf(repository);
	const text = [
		`Shall ${where} work on ${repository} from now on? It is ${kind}. Its agents may then read and change it.`,
		owners.length > 0 && !owners.includes(owner)
			? `It isn't one of yours: it belongs to ${owner}, and agents follow the rules that stand in it.`
			: "",
		owners.length === 0 ? `From then on only ${kind} ones can be added by a chat.` : "",
		`Open issues there that have the label “${onOneLine(label)}” already begin at once.`,
		"You can take it off the list in the factory's settings.",
	];
	const all = repository.toLowerCase();
	return { title: `Work on ${repository}?`, repository, all, text: text.filter(Boolean).join("\n\n") };
}

/** A name that somebody typed: it can't write lines of its own on the card, nor hide any. */
const onOneLine = (name: string) => withSigns(name).replace(/\s+/g, " ");

const ownerOf = (repository: string) => repository.slice(0, repository.indexOf("/")).toLowerCase();
