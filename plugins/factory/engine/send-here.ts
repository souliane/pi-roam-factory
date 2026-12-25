// What the factory itself does with work that isn't on GitHub yet: makes the one commit a reviewer reads, and sends exactly
// that. No session pushes, opens a pull request or answers a comment in a public repository.

import { broughtBy, changedHere } from "./changed-here.ts";
import { type Decision, privateFor } from "./decide.ts";
import { refusalOf } from "./flow.ts";
import { openPull, rewriteText } from "./github.ts";
import { asItWouldBe, handedIn, sumOf, withCommit, withMore } from "./here.ts";
import { type KnownHere, knownHere } from "./known-here.ts";
import type * as oneCommit from "./one-commit.ts";
import type { No, Rules } from "./one-commit.ts";
import { passagesFor, passagesOfSaid, placesOf, tellsAWeakness, whyNotToPost } from "./privacy.ts";
import { postAnswers } from "./replies.ts";
import type { RunProgram } from "./run.ts";
import type { Item, Run, Seen, TickInput, Unsent } from "./shapes.ts";
import { type Issue, isPull, type Pull } from "./things.ts";
import { says, Trouble } from "./trouble.ts";
import { nameOf } from "./words.ts";
import type { Clone } from "./worktree.ts";

/** How a commit is made and sent; a test plays it. */
export type Hands = Pick<typeof oneCommit, "makeCommit" | "whyNotToSend" | "sendCommit">;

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
		if (made.kind === "behind") return this.#step("somebody pushed meanwhile", item);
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
			this.#heldBack(item, { ...no, why: await this.#withItsPlace(no.why, { ...unsent, commit }) });
		else if (no?.kind === "never") this.#heldBack(item, no);
		else if (why === null) this.#step("its commit is made", item);
		else this.#heldBack(item, { kind: "refused", why });
	}

	/** An agent takes it out; where that isn't for an agent to decide, a card says so at once. */
	#heldBack(item: Item, { kind, why }: Exclude<No, { readonly kind: "asks" }>): void {
		this.#note(item, why);
		this.#step(kind === "refused" ? "a text must not go onto GitHub" : "it can never be sent", item, why);
	}

	#commitOf({ branch }: Item, { base, before, title, at }: Unsent) {
		const { run, seen, hands } = this.#desk;
		const { viewerName: name, viewerEmail: email } = seen.repository;
		const words = { title, author: { name, email }, at };
		return hands.makeCommit(run, this.#place(), { branch: branch ?? "", base, before }, words);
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
			if (item && unsent && thing) await this.#stoppedBy(item, () => this.#send(item, unsent, thing));
		}
		return decision.toSend.length > 0;
	}

	async #send(item: Item, unsent: Unsent, thing: Issue | Pull): Promise<void> {
		const { commit } = unsent;
		if (commit === null || unsent.read !== sumOf(item, unsent)) return this.#step("it isn't what was read", item);
		// What the machine knows may have grown since.
		const why = await this.#whyNoText(unsent, thing);
		if (why !== null) return this.#heldBack(item, { kind: "refused", why });
		if (commit !== unsent.before && !(await this.#isSent(item, unsent, commit))) return;
		await this.#sayTheRest(item, unsent, thing);
		this.#take({ ...item, unsent: null, sent: commit });
		this.#desk.decision.log.push(`${nameOf(item)}: ${commit.slice(0, 7)} was read here and is on GitHub now.`);
	}

	/** Where it isn't, the work has gone on to what comes of that. */
	async #isSent(item: Item, unsent: Unsent, commit: string): Promise<boolean> {
		const { run, hands } = this.#desk;
		const what = { branch: item.branch ?? "", base: unsent.base, before: unsent.before, commit };
		const rules = { ...(await this.#rulesFor(item)), isAllowed: unsent.allowed === commit };
		const sent = await hands.sendCommit(run, this.#place(), what, rules);
		if (sent.kind === "moved") this.#step("somebody pushed meanwhile", item);
		else if (sent.kind === "refused" || sent.kind === "never") this.#heldBack(item, sent);
		else if (sent.kind === "asks") {
			this.#take({ ...item, unsent: { ...unsent, asks: sent.why } });
			this.#step("only a person may send it", item, sent.why);
		}
		return sent.kind === "sent";
	}

	/** Each once, also when it is sent again after a stop in between. */
	async #sayTheRest(item: Item, unsent: Unsent, thing: Issue | Pull): Promise<void> {
		const { run, seen } = this.#desk;
		const { title, text, answers } = unsent;
		if (!isPull(thing)) {
			try {
				await openPull(run, seen.repository, { title, body: text, branch: item.branch ?? "" });
			} catch (error) {
				if (!says(error, "already exists")) throw error;
			}
			return;
		}
		if (thing.openedByFactory && text !== thing.body) await rewriteText(run, seen.repository, thing.number, text);
		await postAnswers(run, seen.repository.name, thing, answers, item.newestWord);
	}

	/** For the agent that repairs it. */
	#note({ key }: Item, why: string): void {
		const item = this.#desk.decision.items.get(key);
		if (item?.unsent) this.#take({ ...item, unsent: { ...item.unsent, found: withMore(item.unsent.found, why) } });
	}

	#take(item: Item): void {
		this.#desk.decision.items.set(item.key, item);
	}

	#step(event: Parameters<Decision["step"]>[0], { key }: Item, said = ""): void {
		const { decision, things } = this.#desk;
		const item = decision.items.get(key);
		const thing = things.get(key);
		if (item && thing) decision.step(event, decision.caseOf(item, thing), said);
	}

	/** A failure that may pass ends the tick, and nothing of it is stored. Any other is this item's alone. */
	async #stoppedBy(item: Item, act: () => Promise<void>): Promise<void> {
		try {
			await act();
		} catch (error) {
			if (!(error instanceof Trouble) || error.retry) throw error;
			if (error.isOurs) return this.#heldBack(item, { kind: "refused", why: error.message });
			this.#step(refusalOf(error), item, error.message);
		}
	}
}

/** The change as its reviewer has it before him: what `thing` becomes with it. */
export function shownToItsReviewer(item: Item, thing: Issue | Pull | undefined, seen: Seen): Pull | null {
	const shown = thing === undefined ? null : asItWouldBe(item, thing, seen.repository);
	return shown !== null && isPull(shown) ? shown : null;
}
