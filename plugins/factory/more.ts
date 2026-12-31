// A chat asks something of a factory itself. What gives its agents more than they had needs a person's yes on a card: to
// merge by itself, one more repository, another machine. Its words are the program's, from what it read itself. A yes holds
// for just those words, for a day: before it is done they are written once more, and where they came out differently nothing
// is changed and a second card says why. What gives no more is done at once. The same chat may have a loop on again that it
// switched off, for a day; then a card asks for it.

import {
	type Ctx,
	callerKeyOf,
	epochNow,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { Things } from "@earendil-works/pi-roam/v1/server";
import type { Wanted } from "./chat-rule.ts";
import { type FactoryId, LOOPS, type Settings } from "./contract.ts";
import { onOneLine } from "./engine/marks.ts";
import { DO_MORE } from "./engine/own-words.ts";
import type { Item, RepositoryEntry } from "./engine/shapes.ts";
import { askEngine, wordsOf } from "./engine-call.ts";
import { CHANGED, elsewhere, namesOnList, STAYS, THERE_ALREADY, wantOf } from "./more-place.ts";
import { loopName } from "./names.ts";
import { askerOf, DAY, isMore, LOOP_OFF, MORE, MORE_TOLD, shownFrom } from "./question-keys.ts";
import { answererOf, namesOf, type Said } from "./question-run.ts";
import { notAsked } from "./refused.ts";
import { NOT_ANSWERED, putQuestion, takeBack } from "./store-acts.ts";
import { addedTo, changed, switched } from "./store-changes.ts";
import type { Parts } from "./store-parts.ts";
import { type FactoryLine, isAnswered, type QuestionLine, type RepositoryLine } from "./tables.ts";
import { pageTexts } from "./texts.ts";
import { NO_REQUEST } from "./ticks.ts";

const NAMED = 5;

/** Who asks for what: the one who wrote last in chat `session`. */
export type Asking = {
	readonly factory: FactoryId;
	readonly wanted: Wanted;
	readonly person: PersonId;
	readonly session: SessionId;
};

/** What `person` wants, its machine found. A question's row keeps it in the place of a loop. */
export type Want = Pick<Wanted, "merge" | "repository" | "loop" | "on"> & {
	readonly location?: Location;
	readonly person: PersonId;
};

/** A factory as it is now: `where`, its place as a card names it; `names`, its repositories; `items`, its work. */
export type At = {
	readonly parts: Parts;
	readonly line: FactoryLine;
	readonly where: string;
	readonly names: readonly string[];
	readonly items: readonly Item[];
};

/** What the card would say now. `all`: every repository on the list, or what else it hangs on; `news`: said on it, but nothing a yes hangs on. */
export type Shown = {
	readonly title: string;
	readonly text: string;
	readonly repository: string;
	readonly all: string;
	readonly news?: string;
	/** Makes it right at the press, before the answer is written; without it the answer's own write does. */
	readonly make?: (ctx: Ctx<PiRoamPrincipal>) => Promise<void>;
};

/** Does it, or asks with a card, or throws why not. */
export async function askForMore(parts: Parts, asking: Asking, ctx: Ctx<PiRoamPrincipal>) {
	const { factory } = asking;
	const want = await wantOf(parts, asking, ctx);
	const shown = await shownFor(parts, factory, want, ctx);
	const text = await parts.tx(async (tx) => {
		const line = await tx.get(parts.rows.factories, { factory });
		if (line !== undefined && (await givesNoMore(parts, tx, asking))) {
			await act(parts, tx, line, want);
			if (want.on === false) putQuestion(parts, tx, askedInADay(asking, shown));
			return doneAtOnce(asking.wanted);
		}
		await makeWay(parts, tx, asking, shown.title);
		putQuestion(parts, tx, rowOf(factory, want, shown));
		return "A card in their Inbox asks the person for it. Nothing is changed before their yes.";
	}, ctx);
	parts.pulse.beat();
	return { text };
}

/** What the chat hears of what needed no card, and how it is taken back. */
function doneAtOnce({ loop, on }: Wanted): string {
	const said = (now: string, back: string) =>
		`Done, without a card: ${now}. Tell the person. It is taken back with ${back}.`;
	if (loop === undefined) return said("it asks before each merge now", "`merge: by-itself`, by a card");
	if (on === true) return said(`\`${loop}\` is on again`, "`on: false`, at once");
	return said(`\`${loop}\` is off`, "`on: true`, at once in this chat for a day, by a card in any other or later");
}

function rowOf(factory: FactoryId, want: Want, { title, text, repository, all, news = "" }: Shown): QuestionLine {
	return {
		factory,
		// Of no repository on the list, and of no loop: only this file reads the two.
		name: all,
		loop: JSON.stringify(want),
		repository,
		question: uuidv7(),
		key: MORE,
		// The kind that takes no words without a button.
		card: "outsider",
		wordsDecide: false,
		title,
		text: text + news,
		choices: [DO_MORE, "No"],
		links: want.repository === undefined ? [] : [{ label: repository, url: `https://github.com/${repository}` }],
		...NOT_ANSWERED,
	};
}

/** The card for a loop that chat `session` switched off, should it still be off in a day: else only its page would say so. */
function askedInADay({ factory, person, session }: Asking, shown: Shown): QuestionLine {
	const news = "\n\nA chat switched it off a day ago, and nobody has touched it since.";
	const row = rowOf(factory, { loop: shown.all, on: true, person }, { ...shown, news });
	return { ...row, key: LOOP_OFF, choices: [DO_MORE, "Leave it off"], words: session };
}

/** Whether it only takes away, or gives back what this very chat took away within a day and nobody touched since. */
async function givesNoMore({ rows }: Parts, tx: Tx, { factory, wanted, session }: Asking): Promise<boolean> {
	if (wanted.merge === "ask" || wanted.on === false) return true;
	const isItsOwn = ({ key, name, words, question }: QuestionLine) =>
		key === LOOP_OFF && name === wanted.loop && words === session && shownFrom({ key, question }) > epochNow();
	return (await rows.questionsOf(tx, factory)).some(isItsOwn);
}

async function act(parts: Parts, tx: Tx, line: FactoryLine, want: Want): Promise<void> {
	const { factory } = line;
	const { merge, repository, loop, on } = want;
	const isListed = (await parts.rows.everyRepository(tx)).some((each) => each.name === repository?.toLowerCase());
	if (merge !== undefined) await changed(parts, tx, line, { merge });
	if (repository !== undefined && !isListed) await addedTo(parts, tx, line, { repository });
	if (loop !== undefined) await switched(parts, tx, factory, (each) => (each === loop ? on : undefined));
}

/** Throws where `person` has such a card, or refused `title` within a day; what is older goes. */
async function makeWay(parts: Parts, tx: Tx, { factory, person }: Asking, title: string): Promise<void> {
	const shown = (await parts.rows.questionsOf(tx, factory)).filter(
		(row) => isMore(row) && shownFrom(row) <= epochNow(),
	);
	for (const row of shown.filter((each) => (askerOf(each) ?? person) === person)) {
		const until = shownFrom(row) + DAY;
		if (row.key === MORE_TOLD || until < epochNow() || askerOf(row) === undefined) await takeBack(parts, tx, row);
		else if (!isAnswered(row)) throw notAsked("A card like this is open already. Ask again once it is answered.");
		else if (row.title === title)
			throw notAsked(`They said no. Not to be asked again before ${new Date(until).toISOString()}.`);
	}
}

/** Once question `id` got a yes: notes in its words why that can't be done; `""`: all is as the card showed it. */
export async function lookAgain(parts: Parts, id: string, answer: string | null, ctx: Ctx<PiRoamPrincipal>) {
	const { rows } = parts;
	const row = await parts.tx((tx) => tx.get(rows.questions, { question: id }), ctx);
	if (row === undefined || !isMore(row) || answer !== DO_MORE) return;
	const words = await whyNot(parts, row, ctx);
	await parts.tx(async (tx) => tx.update(rows.questions, { question: id }, { words }), ctx);
}

async function whyNot(parts: Parts, row: QuestionLine, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	if (shownFrom(row) + DAY < epochNow()) return "The card was older than a day.";
	if (askerOf(row) === undefined) return "The card was from before an update.";
	if (!(await mayAnswer(parts, row, ctx))) return "Whoever answers has to be allowed to change its settings.";
	const want: Want = JSON.parse(row.loop);
	try {
		const now = await shownFor(parts, row.factory, want, ctx);
		const isAsShown = row.text.replace(STAYS, "").startsWith(now.text.replace(STAYS, ""));
		if (!isAsShown || now.all !== row.name) return CHANGED;
		await now.make?.(ctx);
		return "";
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		const said = wordsOf(error).replace("souliane.factory: ", "");
		// Pi stopped right after the move, and the answer is worked off once more.
		return said === THERE_ALREADY ? "" : said;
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
	const { factory, question, title } = row;
	const next = { ...row, key: MORE, question: uuidv7(), request: NO_REQUEST, words: "" };
	tx.delete(rows.questions, { question });
	const line = await tx.get(rows.factories, { factory });
	if (row.key === MORE_TOLD || line === undefined) return;
	if (answer !== DO_MORE) return tx.put(rows.questions, { ...next, answer: "No" });
	const why = words === "" ? await changedJustNow(parts, tx, row) : words;
	if (why !== "") {
		const text = `Nothing was changed, though you said yes to “${title}”. ${why} Tell a chat what you want.`;
		return putQuestion(parts, tx, { ...next, key: MORE_TOLD, title: "It wasn't done", text, choices: ["I know"] });
	}
	const want: Want = JSON.parse(row.loop);
	// By GitHub's own name for it.
	await act(parts, tx, line, want.repository === undefined ? want : { ...want, repository: row.repository });
	pulse.beat();
}

/** Two people may press at once, each on a card of their own: so the list is held against the card in the write itself. */
async function changedJustNow({ rows }: Parts, tx: Tx, { factory, loop, name }: QuestionLine): Promise<string> {
	const { merge, repository }: Want = JSON.parse(loop);
	const listed = (await rows.everyRepository(tx)).filter((row) => row.factory === factory);
	const isAsShown = (merge ?? repository) === undefined || namesOnList(listed).join(" ") === name;
	return isAsShown ? "" : CHANGED;
}

async function shownFor(parts: Parts, factory: FactoryId, want: Want, ctx: Ctx<PiRoamPrincipal>): Promise<Shown> {
	const { rows } = parts;
	const { line, every, items } = await parts.tx(async (tx) => {
		const all = await rows.everyRepository(tx);
		const each = await Promise.all(all.filter((row) => row.factory === factory).map((row) => rows.itemsAt(tx, row)));
		return { line: await tx.get(rows.factories, { factory }), every: all, items: each.flat() };
	}, ctx);
	if (line === undefined) throw notAsked("This factory is gone.");
	const { place } = await namesOf(line, ctx);
	const where = place === "" ? "the factory" : `the factory in “${onOneLine(place)}”`;
	const names = namesOnList(every.filter((row) => row.factory === factory));
	const at = { parts, line, where, names, items: items.map(({ item }) => item) };
	if (want.merge !== undefined) return itsMerge(at, want.merge);
	if (want.loop !== undefined) return itsLoop(at, want.loop, want.on === true, ctx);
	if (want.location !== undefined) return elsewhere(at, { location: want.location, person: want.person }, ctx);
	return oneMore(at, want.repository ?? "", every, ctx);
}

async function itsLoop(
	{ parts, line, where }: At,
	loop: string,
	on: boolean,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Shown> {
	const row = await parts.tx((tx) => tx.get(parts.rows.loops, { factory: line.factory, loop }), ctx);
	if (row === undefined) throw notAsked(`It has these loops: ${LOOPS.join(", ")}.`);
	if (row.on === on) throw notAsked(`It is ${on ? "on" : "off"} already.`);
	const word = loopName(loop);
	const name = word === undefined ? loop : pageTexts[word];
	const news = "\n\nYou can switch it off on the factory's page.";
	return {
		title: `Switch ${name} on?`,
		text: `Shall ${name} run again in ${where}?${STAYS}`,
		news,
		repository: name,
		all: loop,
	};
}

async function oneMore(at: At, repository: string, every: readonly RepositoryLine[], ctx: Ctx<PiRoamPrincipal>) {
	const { parts, line, names } = at;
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
	// One nobody knows it of counts as the other kind.
	const listed = every.filter((row) => row.factory === line.factory);
	if (listed.some((each) => (known.get(each.name)?.public ?? each.public) !== entry.public))
		throw notAsked("Public and private repositories come together in one factory only by a person, in its settings.");
	return toWorkOn(at, entry, names.map(ownerOf));
}

/** Whether a finished piece asks only since the factory asks about each: from the yes on, it goes in. */
function asksWithoutReason({ state, asks, weakened, told, sentBack }: Item): boolean {
	const isPlain = asks.length === 0 && weakened.length === 0 && told === null && sentBack === null;
	return state === "asked-to-merge" && isPlain;
}

function itsMerge({ line: { merge }, where, names, items }: At, wanted: Settings["merge"]): Shown {
	const asking = items.filter(asksWithoutReason).length;
	if (merge === wanted)
		throw notAsked(`It ${merge === "ask" ? "asks before each merge" : "merges by itself"} already.`);
	const [repository] = names;
	if (repository === undefined) throw notAsked("It has no repository yet.");
	const more = names.length > NAMED ? `, and ${names.length - NAMED} more` : "";
	const text = [
		`Shall ${where} merge by itself from now on, in all its repositories (${names.slice(0, NAMED).join(", ")}${more})?${STAYS}`,
		"It merges what passed its review with green checks. A new package and changes below .github/ still ask you.",
	].join("\n\n");
	const back = "\n\nYou can take it back in the factory's settings, or tell a chat.";
	const count =
		asking === 0
			? ""
			: `\n\n${asking === 1 ? "1 that asks" : `${asking} that ask`} “Merge?” now ${asking === 1 ? "goes" : "go"} in, too.`;
	return { title: "Merge by itself?", repository, all: names.join(" "), text, news: back + count };
}

function toWorkOn({ line: { label }, where, names }: At, entry: RepositoryEntry, owners: readonly string[]): Shown {
	const { repository } = entry;
	const kind = entry.public ? "public" : "private";
	const owner = ownerOf(repository);
	const text = [
		`Shall ${where} work on ${repository} from now on?${STAYS} It is ${kind}. Its agents may then read and change it.`,
		owners.length > 0 && !owners.includes(owner)
			? `It isn't one of yours: it belongs to ${owner}, and agents follow the rules that stand in it.`
			: "",
		owners.length === 0 ? `From then on only ${kind} ones can be added by a chat.` : "",
		`Open issues there that have the label “${onOneLine(label)}” already begin at once.`,
		"You can take it off the list in the factory's settings.",
	];
	const all = names.join(" ");
	return { title: `Work on ${repository}?`, repository, all, text: text.filter(Boolean).join("\n\n") };
}

const ownerOf = (repository: string) => repository.slice(0, repository.indexOf("/")).toLowerCase();
