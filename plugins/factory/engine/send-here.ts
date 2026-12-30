// What the factory itself does with work that isn't on GitHub yet: makes the one commit a reviewer reads, and sends exactly
// that. No session pushes, opens a pull request or answers a comment in a public repository.

import { privateFor } from "./behind.ts";
import { broughtBy, changedHere } from "./changed-here.ts";
import type { Decision } from "./decide.ts";
import { refusalOf } from "./flow.ts";
import { openPull, rewriteText } from "./github.ts";
import { asItWouldBe, handedIn, sumOf, withCommit, withMore } from "./here.ts";
import { type KnownHere, knownHere } from "./known-here.ts";
import type { builtOnOpen, Conflict, clashesWithBase, Joined, joinPieces, Landing, Piece } from "./landing.ts";
import { pieceOf } from "./line.ts";
import type * as oneCommit from "./one-commit.ts";
import type { No, Rules } from "./one-commit.ts";
import { passagesFor, passagesOfSaid, placesOf, tellsAWeakness, whyNotToPost } from "./privacy.ts";
import { isRed } from "./red-main.ts";
import { postAnswers } from "./replies.ts";
import type { RunProgram } from "./run.ts";
import type { Item, Run, Seen, TickInput, Unsent } from "./shapes.ts";
import { type Issue, isPull, type Pull } from "./things.ts";
import { says, Trouble } from "./trouble.ts";
import { nameOf } from "./words.ts";
import type { Clone } from "./worktree.ts";

/** How a commit is made and sent; a test plays it. */
export type Hands = Pick<typeof oneCommit, "makeCommit" | "whyNotToSend" | "sendCommit"> & {
	readonly joinPieces: typeof joinPieces;
	readonly clashesWithBase: typeof clashesWithBase;
	readonly builtOnOpen: typeof builtOnOpen;
};

/** How the note of a clash begins. Only the newest one counts: its commit to merge holds what an older one asked for. */
const CLASH = "It conflicts with what goes before it, in ";

const SENDING: readonly Item["state"][] = ["proposed", "found"];

type Desk = {
	readonly run: RunProgram;
	readonly given: TickInput;
	readonly seen: Seen;
	readonly decision: Decision;
	readonly clone: Clone;
	readonly things: ReadonlyMap<string, Issue | Pull>;
	readonly hands: Hands;
};

export class Sender {
	readonly #desk: Desk;
	#known: Promise<KnownHere> | undefined;

	constructor(desk: Desk) {
		this.#desk = desk;
	}

	/** Asked once in a look, and only where something is to go out or to be read before it does. */
	known(): Promise<KnownHere> {
		const { run, seen, clone, given } = this.#desk;
		this.#known ??= knownHere(run, seen.repository, clone.folder, given.names ?? []);
		return this.#known;
	}

	/** Makes the one commit of each piece of work that was just handed in, and looks through it before anybody reads it. */
	async makeAll(): Promise<void> {
		for (const { item, run } of this.#desk.decision.handedIn) {
			const thing = this.#desk.things.get(item.key);
			if (thing !== undefined) await this.#stoppedBy(item, () => this.#make(item, thing, run));
		}
	}

	async #make(item: Item, thing: Issue | Pull, run: Run | null): Promise<void> {
		const { given, seen } = this.#desk;
		const base = isPull(thing) ? thing.base : seen.repository.defaultBranch;
		const known = { thing, before: isPull(thing) ? thing.head : null, base, now: given.now };
		const words = run === null ? item.unsent : handedIn(item, run, known);
		if (words === null) return;
		// Before anything can go wrong: what was handed in is kept, and its commit is made from that later.
		this.#take({ ...item, unsent: words });
		const unsent = await this.#asGitHubIs(item, words);
		const made = await this.#commitOf(item, unsent);
		if (made.kind === "behind") return this.step("somebody pushed meanwhile", item);
		if (made.kind === "unfit") {
			// Nothing was made of its repair, so neither what it said counts nor that it brought no new commit.
			this.#take({ ...item, repairedHead: null });
			const what = "what its branch holds (work of others, or none of its own), so nothing was made of it";
			return this.sendBack([{ ...made, key: item.key, files: [] }], what);
		}
		// An answer alone has the commit that GitHub has, and so has what an agent pushed before the factory kept it here.
		const commit = made.kind === "made" ? made.commit : unsent.before;
		this.#take(withCommit(item, unsent, commit, thing));
		await this.#lookThrough(item, thing, unsent, commit);
	}

	/** A branch may stand there from an earlier try; that of a pull request is known. */
	async #asGitHubIs({ kind, branch }: Item, unsent: Unsent): Promise<Unsent> {
		if (kind === "pull" || unsent.commit !== null) return unsent;
		return { ...unsent, before: await this.#desk.clone.headOnGitHub(branch ?? "") };
	}

	/** What only a person may send is read all the same, and asked about once it passed. */
	async #lookThrough(item: Item, thing: Issue | Pull, unsent: Unsent, commit: string | null): Promise<void> {
		const { run, hands } = this.#desk;
		const { base, before } = unsent;
		const isNew = commit !== null && commit !== before;
		const what = { branch: item.branch ?? "", base, before, commit: commit ?? "" };
		const no = isNew ? await hands.whyNotToSend(run, this.#place(), what, await this.#rulesFor(item)) : null;
		const why = await this.#whyNoText(unsent, thing);
		if (no?.kind === "refused")
			this.heldBack(item, { ...no, why: await this.#withItsPlace(no.why, { ...unsent, commit }) });
		else if (no?.kind === "never") this.heldBack(item, no);
		else if (why === null) this.step("its commit is made", item);
		else this.heldBack(item, { kind: "refused", why });
	}

	/** Whether exactly what was read is there, and nothing private in it. What the machine knows may have grown since. */
	async mayGoOut(item: Item): Promise<boolean> {
		const { unsent, key, branch } = item;
		const thing = this.#desk.things.get(key);
		if (unsent === null || unsent.commit === null || thing === undefined) return false;
		const { commit, base, before } = unsent;
		return this.stoppedByAny([item], async () => {
			if (unsent.read !== sumOf(item, unsent)) return this.step("it isn't what was read", item);
			const why = await this.#whyNoText(unsent, thing);
			const what = { branch: branch ?? "", base, before, commit };
			const { run, hands } = this.#desk;
			const no = await hands.whyNotToSend(run, this.#place(), what, await this.#rulesFor(item));
			if (why !== null) this.heldBack(item, { kind: "refused", why });
			// What GitHub acts on by itself is asked about before the merge of a private repository.
			else if (no !== null && no.kind !== "asks") this.heldBack(item, no);
		});
	}

	/** Without those repaired onto work that an open pull request of the factory's has: they wait. `open`: as for `join`. */
	async withoutBuiltOnOpen(items: readonly Item[], open: string | null): Promise<readonly Item[]> {
		const { run, hands, seen } = this.#desk;
		const pulls = seen.pulls.filter(({ openedByFactory }) => openedByFactory);
		if (pulls.length === 0 || items.length === 0) return items;
		// Where that can't be looked at, none goes.
		let waiting: readonly string[] = items.map(({ key }) => key);
		await this.stoppedByAny(items, async () => {
			const onto = { base: seen.repository.defaultBranch, open };
			waiting = await hands.builtOnOpen(run, this.#place(), onto, pulls, items.flatMap(pieceOf));
		});
		return items.filter(({ key }) => !waiting.includes(key));
	}

	/** `open`: the branch of the one that goes before them. */
	async join(pieces: readonly Piece[], open: string | null): Promise<Joined | null> {
		const { run, hands, seen } = this.#desk;
		const { defaultBranch: base } = seen.repository;
		return hands.joinPieces(run, this.#place(), { base, open }, pieces);
	}

	/**
	 * Of `items`, those that aren't on GitHub and can't be merged into the default branch any more go back to be repaired.
	 * Not while that branch is red: the repair would bring along what is broken.
	 */
	async sendBackWhatClashes(items: readonly Item[]): Promise<void> {
		const { run, hands, seen, given } = this.#desk;
		// Of a pull request GitHub tells the conflict itself.
		const unsent = items.filter((item) => item.kind !== "pull" && pieceOf(item).length > 0);
		if (unsent.length === 0 || isRed(given.items, seen.repository)) return;
		const { defaultBranch: base } = seen.repository;
		await this.stoppedByAny(unsent, async () => {
			this.sendBack(await hands.clashesWithBase(run, this.#place(), base, unsent.flatMap(pieceOf)));
		});
	}

	/** Each goes to be repaired, on what it has to fit onto. `what`: what it clashes in, where that isn't files. */
	sendBack(conflicts: readonly Conflict[], what?: string): void {
		for (const { key, commit, onto, files } of conflicts) {
			const item = this.#desk.decision.items.get(key);
			if (item === undefined) continue;
			const why =
				`${CLASH}${what ?? (files.slice(0, 10).join(", ") || "its files")}. Nothing of this branch is on GitHub yet, ` +
				`so begin it anew on what it has to fit onto: \`git reset --hard ${onto}\`, then \`git cherry-pick ${commit}\`, ` +
				`and solve that so that both hold. Lines that are neither in ${onto} nor this work's own belong to other work ` +
				"that may never go in: leave them out. Change nothing else.";
			this.note(item, why, CLASH);
			this.step("it conflicts with what goes before it", item);
		}
	}

	/** Opens one pull request with what `items` brought, a commit each. */
	async openTogether(items: readonly Item[], commits: readonly string[], pull: Landing): Promise<boolean> {
		const { run, hands, seen } = this.#desk;
		const { defaultBranch: base } = seen.repository;
		return this.stoppedByAny(items, async () => {
			const what = { branch: pull.branch, base, before: null, commit: commits.at(-1) ?? "", commits };
			const all = await Promise.all(items.map((item) => this.#rulesFor(item)));
			const rules = { words: [], passages: all.flatMap(({ passages }) => passages), isAllowed: true };
			const sent = await hands.sendCommit(run, this.#place(), what, rules);
			if (sent.kind !== "sent")
				throw new Trouble(sent.kind === "moved" ? `Somebody else pushed to ${pull.branch}.` : sent.why);
			await this.#openPull({ title: pull.title, body: pull.text, branch: pull.branch });
		});
	}

	async #openPull(pull: Parameters<typeof openPull>[2]): Promise<void> {
		try {
			await openPull(this.#desk.run, this.#desk.seen.repository, pull);
		} catch (error) {
			if (!says(error, "already exists")) throw error;
		}
	}

	/** Its folder and its branch here, once GitHub has it under another one. */
	async forget(item: Item): Promise<void> {
		const { clone } = this.#desk;
		if (await clone.isTidy(item)) await clone.removeWork(item, { pull: null, evenIfUnsaved: true });
		else
			clone.notes.push(`${nameOf(item)}: ${clone.folderOf(item, "code")} holds what nobody committed, so it stays.`);
	}

	/** An agent takes it out; where that isn't for an agent to decide, a card says so at once. */
	heldBack(item: Item, { kind, why }: Exclude<No, { readonly kind: "asks" }>): void {
		this.note(item, why);
		this.step(kind === "refused" ? "a text must not go onto GitHub" : "it can never be sent", item, why);
	}

	#commitOf({ branch }: Item, { base, before, commit: former, title, at }: Unsent) {
		const { run, seen, hands } = this.#desk;
		const { viewerName: name, viewerEmail: email } = seen.repository;
		const words = { title, author: { name, email }, at };
		return hands.makeCommit(run, this.#place(), { branch: branch ?? "", base, before, former }, words);
	}

	/** What the sessions share, and where it goes: that comes from GitHub, never from the clone. */
	#place() {
		const { clone, seen } = this.#desk;
		return { clone: clone.folder, address: seen.repository.url };
	}

	/** Where in the change it stands, as far as its lines show that: one over two lines, or in another encoding, they don't. */
	async #withItsPlace(why: string, { base, commit }: Unsent): Promise<string> {
		const [, word] = /“([^”]+)”/.exec(why) ?? [];
		if (word === undefined || commit === null) return why;
		const { run, clone } = this.#desk;
		const [place] = placesOf([word], broughtBy(await changedHere(run, clone.folder, { base, head: commit })));
		return place === undefined ? why : `${why} It stands in ${place.slice(word.length + 2)}.`;
	}

	/** The texts are held to the same as the commit. */
	async #whyNoText({ title, text, answers }: Unsent, thing: Issue | Pull): Promise<string | null> {
		const { given, seen } = this.#desk;
		const priv = { ...privateFor(given, seen.repository), words: await this.#words() };
		const weaknessIsPublic = tellsAWeakness(`${thing.title}\n${thing.body}`);
		const parts = [
			{ what: "The title", said: title, how: "`title`" },
			{ what: "The text", said: text, how: "`description`" },
			...answers.map((answer) => ({ what: "An answer", said: answer.text, how: "`answers`" })),
		];
		for (const { what, said, how } of parts) {
			const found = whyNotToPost(said, priv, { weaknessIsPublic: weaknessIsPublic && what !== "An answer" });
			if (found !== null)
				return `${what} that is to stand on GitHub holds ${found}. Hand in another one, in ${how}.`;
		}
		return null;
	}

	/** What nothing may hold that goes out: the person's list, and what the machine knows by itself. */
	async #words(): Promise<readonly string[]> {
		// Whoever can read a private repository may know what else there is.
		if (!this.#desk.seen.repository.isPublic) return [];
		return [...this.#desk.given.settings.privateWords, ...(await this.known()).refused];
	}

	async #rulesFor(item: Item): Promise<Rules> {
		const { decision } = this.#desk;
		const ticket = decision.ticketBehind(item);
		const said = passagesOfSaid([...decision.items.values()].flatMap(({ wishes }) => wishes));
		const passages = [...(ticket === null ? [] : passagesFor(ticket)), ...said];
		return { words: await this.#words(), passages };
	}

	/** Sends what was read and passed, and nothing else. Answers whether anything went out. */
	async sendAll(): Promise<boolean> {
		const { decision, things } = this.#desk;
		for (const { key } of decision.toSend) {
			const item = decision.items.get(key);
			const thing = things.get(key);
			const unsent = item?.unsent;
			if (item && unsent && thing && SENDING.includes(item.state))
				await this.#stoppedBy(item, () => this.#send(item, unsent, thing));
		}
		return decision.toSend.length > 0;
	}

	async #send(item: Item, unsent: Unsent, thing: Issue | Pull): Promise<void> {
		const { commit } = unsent;
		if (commit === null || unsent.read !== sumOf(item, unsent)) return this.step("it isn't what was read", item);
		// What the machine knows may have grown since.
		const why = await this.#whyNoText(unsent, thing);
		if (why !== null) return this.heldBack(item, { kind: "refused", why });
		if (commit !== unsent.before && !(await this.#isSent(item, unsent, commit))) return;
		await this.#sayTheRest(item, unsent, thing);
		this.#take({ ...item, unsent: null, sent: commit });
		this.#desk.decision.log.push(`${nameOf(item)}: ${commit.slice(0, 7)} was read here and is on GitHub now.`);
	}

	/** Where it isn't, the work has gone on to what comes of that. */
	async #isSent(item: Item, unsent: Unsent, commit: string): Promise<boolean> {
		const { run, hands } = this.#desk;
		const what = { branch: item.branch ?? "", base: unsent.base, before: unsent.before, commit };
		// What GitHub acts on by itself is asked about before the merge of a private repository.
		const isAllowed = unsent.allowed === commit || !this.#desk.seen.repository.isPublic;
		const rules = { ...(await this.#rulesFor(item)), isAllowed };
		const sent = await hands.sendCommit(run, this.#place(), what, rules);
		if (sent.kind === "moved") this.step("somebody pushed meanwhile", item);
		else if (sent.kind === "refused" || sent.kind === "never") this.heldBack(item, sent);
		else if (sent.kind === "asks") {
			this.#take({ ...item, unsent: { ...unsent, asks: sent.why } });
			this.step("only a person may send it", item, sent.why);
		}
		return sent.kind === "sent";
	}

	/** Each once, also when it is sent again after a stop in between. */
	async #sayTheRest(item: Item, unsent: Unsent, thing: Issue | Pull): Promise<void> {
		const { run, seen } = this.#desk;
		const { title, text, answers } = unsent;
		if (!isPull(thing)) {
			return this.#openPull({ title, body: text, branch: item.branch ?? "" });
		}
		if (thing.openedByFactory && text !== thing.body) await rewriteText(run, seen.repository, thing.number, text);
		await postAnswers(run, seen.repository.name, thing, answers, item.newestWord);
	}

	/** For the agent that repairs it. It takes the place of a note that begins with `instead`. */
	note({ key }: Item, why: string, instead?: string): void {
		const item = this.#desk.decision.items.get(key);
		if (!item?.unsent) return;
		const kept = item.unsent.found.filter(({ text }) => instead === undefined || !text.startsWith(instead));
		this.#take({ ...item, unsent: { ...item.unsent, found: withMore(kept, why) } });
	}

	#take(item: Item): void {
		this.#desk.decision.items.set(item.key, item);
	}

	step(event: Parameters<Decision["step"]>[0], { key }: Item, said = ""): void {
		const { decision, things } = this.#desk;
		const item = decision.items.get(key);
		const thing = things.get(key);
		if (item && thing) decision.step(event, decision.caseOf(item, thing), said);
	}

	#stoppedBy(item: Item, act: () => Promise<void>): Promise<boolean> {
		return this.stoppedByAny([item], act);
	}

	/**
	 * A failure that may pass ends the tick, and nothing of it is stored. Any other is these items' alone. Answers whether all
	 * of them are where they were or further.
	 */
	async stoppedByAny(items: readonly Item[], act: () => Promise<void>): Promise<boolean> {
		const stood = items.map(({ key }) => this.#desk.decision.items.get(key)?.state);
		try {
			await act();
		} catch (error) {
			if (!(error instanceof Trouble) || error.retry) throw error;
			for (const item of items) {
				if (error.isOurs) this.heldBack(item, { kind: "refused", why: error.message });
				else this.step(refusalOf(error), item, error.message);
			}
		}
		return items.every(({ key }, at) => this.#desk.decision.items.get(key)?.state === stood[at]);
	}
}

/** The change as its reviewer has it before him: what `thing` becomes with it. */
export function shownToItsReviewer(item: Item, thing: Issue | Pull | undefined, seen: Seen): Pull | null {
	const shown = thing === undefined ? null : asItWouldBe(item, thing, seen.repository);
	return shown !== null && isPull(shown) ? shown : null;
}
