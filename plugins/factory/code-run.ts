// What the jobs of a factory's code do outside their transactions: they look at the repository, make changes in the
// name of the person who follows it, propose others, and ask. All of it may run again after a restart: what is made
// already is found as made.

import {
	type Ctx,
	type PiRoamPrincipal,
	type Reference,
	type RequestId,
	until,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import type { LoopsHere } from "../loops/contract.ts";
import { asPerson } from "../shared/as-person.ts";
import { defaultModel } from "../shared/default-model.ts";
import { type Code, codeOf, type Now } from "./code.ts";
import { type Change, keyOf, make, mayMake } from "./code-change.ts";
import { difference, gone } from "./code-difference.ts";
import { type CodeFile, FACTORY_FILE, filesOf, type Layout, shared, TEXTS } from "./code-files.ts";
import { loopsHere } from "./code-loops.ts";
import { modelIn, modelKey, needsModel, type Offers, ownName, planFor } from "./code-plan.ts";
import { type Hidden, hiddenIn, toPropose } from "./code-propose.ts";
import { type Read, type Refused, readCode } from "./code-read.ts";
import { changesOut, codeIn, codeOut } from "./code-stored.ts";
import { CodeQuestion } from "./code-sync.ts";
import { beforeOf, type CodeAskedLine, type CodeSourceLine, type Looked } from "./code-tables.ts";
import { changed, sorted } from "./code-three.ts";
import { changeWords, type ProviderName, providerNames } from "./code-words.ts";
import { FactoryKind } from "./contract.ts";
import type { CodeLook, Proposal } from "./engine/code-repository.ts";
import { askEngine, type Reach, wordsOf } from "./engine-call.ts";
import { messages, type TextsIn } from "./messages.ts";
import { problemWords, refusalWords } from "./problem-words.ts";
import { textDifference } from "./text-difference.ts";

type Own = Ctx<PiRoamPrincipal>;
type Failed = Extract<Looked, { readonly kind: "failed" }>;

/** How long the models offered here may take to be known. */
const MODELS_MS = 20_000;

/** What the server writes for people, in the plugin's own language, whatever that of its machine is. */
export const TEXTS_IN: TextsIn = { t: messages.in(undefined), locale: "en" };
const { t } = TEXTS_IN;

/** A factory, and whom something is done for there. */
type InTheNameOf = Pick<CodeSourceLine, "factory" | "workspace" | "person">;

/** A factory, and the loops beside it. */
type Holding = { readonly factory: Reference<typeof FactoryKind.contract>; readonly beside: LoopsHere };

/** Runs `fn` with the factory as the person who follows its repository holds it. */
function held<T>(
	{ host }: Reach,
	{ factory, workspace, person }: InTheNameOf,
	fn: (holding: Holding, ctx: Own) => Promise<T>,
	ctx: Own,
): Promise<T> {
	const open = async (own: Own) => {
		const opened = await own.get(FactoryKind.contract, { workspace, thing: factory });
		return fn({ factory: opened, beside: await loopsHere(workspace, own) }, own);
	};
	return asPerson(host(), person, open, ctx);
}

/** The factory as it is now, with the loops beside it; refused where the person may no longer change it. */
async function nowOf({ factory, beside }: Holding, ctx: Own): Promise<Now> {
	const { settings, steps, loops, repositories, skillSets, skillFits } = factory;
	const isWhole = settings && steps && loops && repositories && skillSets && skillFits;
	if (!(mayMake(factory) && isWhole)) throw new Error(t("codeMayNot"));
	const there = () => true;
	return {
		settings: await until(settings, there, ctx),
		steps: await until(steps, there, ctx),
		loops: await until(loops, there, ctx),
		ownLoops: beside.loops,
		repositories: await until(repositories, there, ctx),
		skillSets: await until(skillSets, there, ctx),
		skillFits: await until(skillFits, there, ctx),
	};
}

/** Looks at the repository and answers what is new there, or differs in another way from here than at the last look. */
export async function lookAt(reach: Reach, row: CodeSourceLine, ctx: Own): Promise<Looked> {
	return orFailed<Looked>(async () => {
		const known = knownOf(row);
		const looked = await filesThere(reach, row, known === null ? "" : row.head, ctx);
		if (looked.kind === "failed") return looked;
		const { commit, files, over, isPublic } = looked.answer;
		const seen = { ...commit, over, isPublic };
		const found = files === null ? foundBefore(known) : foundIn(readCode(files));
		return found.kind === "code" ? compared(reach, row, found.code, seen, ctx) : { ...found, ...seen };
	}, ctx);
}

/** What differs between `there`, as the repository says it at `seen`, and here. */
async function compared(
	reach: Reach,
	row: CodeSourceLine,
	there: Code,
	seen: Pick<Extract<Looked, { readonly kind: "read" }>, "head" | "url" | "over" | "isPublic">,
	ctx: Own,
): Promise<Looked> {
	const now = await held(reach, row, nowOf, ctx);
	const { asked, cannot } = await forHere(row, there, codeOf(now), ctx);
	return { kind: "read", ...seen, there: codeOut(there), asked: changesOut(asked), cannot };
}

/** The code the last look read; `null`: it has to be read again. */
function knownOf({ problems, there }: CodeSourceLine): Code | null {
	return problems.length === 0 ? codeIn(there) : null;
}

/** What is new in `there`: what to ask about, and what can't be taken here, with why. */
async function forHere(row: CodeSourceLine, there: Code, here: Code, ctx: Own) {
	const { asked } = sorted(beforeOf(row), there, here);
	const { changes, noModel, twice } = planFor(here, asked, (await modelsFor(row.workspace, asked, ctx)).offers);
	const cannot = [
		...noModel.map(({ change, model }) => ({
			key: modelKey(change),
			text: t("fileNoModel", changeWords(change, TEXTS_IN).what, model.model),
		})),
		...asked.flatMap((change) => {
			const name = ownName(change);
			return name !== undefined && twice.includes(name)
				? [{ key: keyOf(change), text: t("fileNameTwice", name) }]
				: [];
		}),
	];
	const waiting = changes.filter((change) => needsModel(change, here));
	const isWithout = waiting.length > 0 && (await defaultModel(row.workspace, ctx)) === null;
	if (!isWithout) return { asked: changes, cannot };
	const words = (change: Change) => t("fileNeedsModel", changeWords(change, TEXTS_IN).what);
	return {
		asked: changes.filter((change) => !waiting.includes(change)),
		cannot: [...cannot, ...waiting.map((change) => ({ key: keyOf(change), text: words(change) }))],
	};
}

/** The models a new session of the factory is offered; asked for only where a change names one. */
async function modelsFor(workspace: WorkspaceId, changes: readonly Change[], ctx: Own): Promise<Models> {
	if (!changes.some(namesModel)) return { offers: () => true, provider: providerNames([]) };
	const { complete, list } = await ctx.get(SessionModels, { workspace, agents: "new" });
	if (list === undefined) throw new Error("The models offered here can't be read.");
	await until(complete, (isComplete) => isComplete, withAbortSignal(AbortSignal.timeout(MODELS_MS), ctx));
	const rows = await list({}, ctx);
	return {
		offers: ({ provider, model }) =>
			rows.some((each) => each.provider === provider && each.models.some((offered) => offered.model === model)),
		provider: providerNames(rows),
	};
}

type Models = { readonly offers: Offers; readonly provider: ProviderName };

/** Whether the words of `change` name a model, the new one or the one before. */
function namesModel(change: Change): boolean {
	if (change.kind === "setting") return change.name === "model";
	if (change.kind === "step" || change.kind === "own") return change.field === "model";
	return modelIn(change) !== null;
}

/** The code that was found, or why nothing can be taken over. */
type Found =
	| { readonly kind: "code"; readonly code: Code }
	| { readonly kind: "empty" }
	| { readonly kind: "wrong"; readonly problems: string[] };

function foundBefore(code: Code | null): Found {
	return code === null ? { kind: "empty" } : { kind: "code", code };
}

function foundIn(read: Read | Refused): Found {
	if (read.kind === "refused")
		return read.refused === "no-factory-file"
			? { kind: "empty" }
			: { kind: "wrong", problems: [refusalWords(read, TEXTS_IN)] };
	return read.problems.length === 0
		? { kind: "code", code: read.code }
		: { kind: "wrong", problems: wordsOfAll(read) };
}

function wordsOfAll({ problems }: Read): string[] {
	return problems.map((each) => problemWords(each, TEXTS_IN));
}

async function filesThere(reach: Reach, row: CodeSourceLine, known: string, ctx: Own) {
	const { settings } = await held(reach, row, nowOf, ctx);
	const isCode = (path: string) => path === FACTORY_FILE || (path.startsWith(TEXTS) && path.endsWith(".md"));
	const look = { ...row, location: settings.location };
	const wish = { known, proposed: row.proposed, which: isCode };
	return askEngine<CodeLook>(reach, look, (use, run) => use.lookAtCode(run, row.repository, wish), ctx);
}

/** What an answer came to (`CodeAsk`). */
export type Made = { readonly took: string[]; readonly problems: string[]; readonly failed: string[] };

/**
 * Makes the changes a person took. One that could not be made is told and stays open: whatever the reason, a person has
 * to see it, and trying again behind their back would help nobody.
 */
export async function makeTaken(reach: Reach, row: InTheNameOf, changes: readonly Change[], ctx: Own): Promise<Made> {
	try {
		const { provider } = await modelsFor(row.workspace, changes, ctx);
		return await held(reach, row, (holding, own) => makeIn(holding, changes, provider, own), ctx);
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		return { took: [], problems: [wordsOf(error)], failed: changes.map(keyOf) };
	}
}

async function makeIn(holding: Holding, changes: readonly Change[], provider: ProviderName, ctx: Own): Promise<Made> {
	const here = codeOf(await nowOf(holding, ctx));
	const { factory, beside: own } = holding;
	if (!mayMake(factory)) throw new Error(t("codeMayNot"));
	const made: Made = { took: [], problems: [], failed: [] };
	for (const change of changes)
		try {
			if (!isMade(change, here)) await make(change, { may: factory, own }, ctx);
			made.took.push(shortly(change, provider));
		} catch (error) {
			ctx.abortSignal?.throwIfAborted();
			made.problems.push(t("codeNotTaken", changeWords(change, TEXTS_IN).what, wordsOf(error)));
			made.failed.push(keyOf(change));
		}
	return made;
}

/** Whether `change` was made already: this may run again after a restart. */
function isMade(change: Change, here: Code): boolean {
	const after = changed(here, change);
	if (change.kind === "new-own") return here.ownLoops?.some(({ name }) => name === change.made.name) === true;
	return difference(here, after).length === 0 && gone(here, after).length === 0;
}

type Opened = { readonly kind: "opened"; readonly url: string };

/** Opens a pull request with what was changed only here, or with everything where the repository has nothing yet. */
export async function propose(reach: Reach, row: CodeSourceLine, branch: string, ctx: Own): Promise<Opened | Failed> {
	return orFailed<Opened>(async () => {
		const looked = await filesThere(reach, row, "", ctx);
		if (looked.kind === "failed") return looked satisfies Failed;
		const now = await held(reach, row, nowOf, ctx);
		const wish = wishFor(row, looked.answer, now);
		if (typeof wish === "string") return { kind: "failed", text: wish, retry: false };
		const at = { ...row, location: now.settings.location };
		const said = await askEngine(
			reach,
			at,
			(use, run) => use.proposeCode(run, row.repository, { ...wish, branch }),
			ctx,
		);
		return said.kind === "failed" ? said : { kind: "opened", url: said.answer };
	}, ctx);
}

/** What to ask GitHub for; a text: why not. */
function wishFor(
	row: CodeSourceLine,
	{ files: there, isPublic }: CodeLook,
	now: Now,
): Omit<Proposal, "branch"> | string {
	const files = there ?? [];
	const hidden = hiddenIn(isPublic, now);
	const proposal = proposalFor(row, readCode(files), now, hidden);
	if (proposal === undefined) return t("codeNothingHere");
	if (typeof proposal === "string") return proposal;
	const { title, body, code, layout } = proposal;
	const texts = filesOf(code, layout);
	// A text may name a repository, too. What stands there already is no secret any more.
	const privateWords = [...now.settings.privateWords, ...hidden.repositories.filter((name) => !isIn(files, name))];
	if (layout !== undefined) return { title, body, ...changedFiles(files, texts), privateWords };
	// There is no factory.json yet: then what stands there is somebody else's.
	const inTheWay = texts.map(({ path }) => path).filter((path) => files.some((file) => file.path === path));
	if (inTheWay.length > 0) return t("codeInTheWay", inTheWay.join(", "));
	return { title, body, files: texts, gone: [], privateWords };
}

/** What takes the files from `before` to `after`. */
function changedFiles(before: readonly CodeFile[], after: readonly CodeFile[]) {
	const texts = new Map(before.map(({ path, text }) => [path, text]));
	const kept = new Set(after.map(({ path }) => path));
	return {
		files: after.filter(({ path, text }) => texts.get(path) !== text),
		gone: [...texts.keys()].filter((path) => !kept.has(path)),
	};
}

function isIn(files: readonly { readonly text: string }[], word: string): boolean {
	return files.some(({ text }) => text.toLowerCase().includes(word.toLowerCase()));
}

type Proposed = {
	readonly title: string;
	readonly body: string;
	readonly code: Code;
	readonly layout?: Layout;
};

/**
 * What to propose; `undefined`: nothing. Files that can't be read whole are nobody's to rewrite: then it is said what is
 * wrong with them.
 */
function proposalFor(
	row: CodeSourceLine,
	read: Read | Refused,
	now: Now,
	hidden: Hidden,
): Proposed | string | undefined {
	if (read.kind === "refused")
		return read.refused === "no-factory-file" ? first(now) : t("codeRepairFirst", refusalWords(read, TEXTS_IN));
	if (read.problems.length > 0) return t("codeRepairFirst", wordsOfAll(read).join(" "));
	return later(row, read, codeOf(now), hidden);
}

/** Names of repositories and private words go into a file only where a person put them there. */
function first(now: Now): Proposed {
	const code = shared(codeOf(now), { repositories: false, privateWords: false });
	return { title: t("codeTitleFirst"), body: t("codeBodyFirst"), code };
}

function later(row: CodeSourceLine, { code: there, layout }: Read, here: Code, hidden: Hidden): Proposed | undefined {
	const { changes, code } = toPropose(beforeOf(row), there, here, hidden);
	if (changes.length === 0) return undefined;
	const lines = changes.map((change) => `- ${shortly(change)}`);
	return { title: t("codeTitle"), body: [t("codeBody"), "", ...lines].join("\n"), code, layout };
}

/** Raises the card of a question, or finds it. */
export async function ask(asked: CodeAskedLine, ctx: Own): Promise<RequestId> {
	const { workspace, person, about, repository, url, changes, question } = asked;
	const { request } = await raiseAsServer(
		await ctx.get(Things, {}),
		CodeQuestion,
		{
			workspace,
			input: { about, repository, url, changes },
			why: "",
			by: { kind: "person", person },
			key: question,
		},
		ctx,
	);
	return request;
}

/**
 * A change in a line: the new value, or how much of a text is new. `provider` is left out where it goes to GitHub: a
 * person may have named theirs after a client.
 */
function shortly(change: Change, provider?: ProviderName): string {
	const { what, to, texts } = changeWords(change, provider === undefined ? TEXTS_IN : { ...TEXTS_IN, provider });
	if (texts !== undefined && change.kind !== "new-own")
		return t("codeText", what, textDifference(texts.from, texts.to).filter(({ kind }) => kind !== "same").length);
	return to === undefined ? what : t("codeFromTo", what, to);
}

/** Every way this can go wrong is told on the page: none is thrown. */
async function orFailed<T extends { readonly kind: string }>(
	fn: () => Promise<T | Failed>,
	ctx: Own,
): Promise<T | Failed> {
	try {
		return await fn();
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		return { kind: "failed", text: wordsOf(error), retry: true } satisfies Failed;
	}
}
