// One tick: look at GitHub, decide, do what the engine does itself, and hand the rest to the plugin.

import { privateFor } from "./behind.ts";
import { runCancelledAgain } from "./cancelled.ts";
import { itsChecksAllowAReview } from "./case.ts";
import { isPublishedHere } from "./case-here.ts";
import { broughtBy, changedHere, otherWorkBelow, stillChanged, unreadableIn } from "./changed-here.ts";
import { logsOf } from "./check-logs.ts";
import { cleanUp } from "./cleanup.ts";
import { Decision, type MergeToDo, type Unposted } from "./decide.ts";
import { refusalOf, TASKS } from "./flow.ts";
import { gitMustBeNewEnough } from "./gh.ts";
import { closePull, gotWhatIsNew, merge, openPull, readChangedFiles, readPullNow } from "./github.ts";
import { keyOf } from "./identity.ts";
import { signedOut } from "./kept-here.ts";
import { builtOnOpen, clashesWithBase, joinPieces } from "./landing.ts";
import { ruleIn } from "./lessons.ts";
import { look } from "./look.ts";
import { readMarks } from "./look-twice.ts";
import { makeCommit, sendCommit, whyNotToSend } from "./one-commit.ts";
import { ownNames } from "./own-names.ts";
import { showsOnGitHub } from "./pictures.ts";
import { passagesFor, passagesOfSaid, placesOf, whyNotToPost } from "./privacy.ts";
import { repairOfMain } from "./red-main.ts";
import { postWhatSessionsSay } from "./replies.ts";
import { postReview, sayThatItWasRead } from "./review.ts";
import type { RunProgram } from "./run.ts";
import { type Hands, Sender, shownToItsReviewer } from "./send-here.ts";
import { Line } from "./send-line.ts";
import { asksIn, sensitiveIn } from "./sensitive.ts";
import {
	DONE,
	type Item,
	judges,
	type ReviewToPost,
	type Seen,
	type Start,
	type TickInput,
	type TickOutput,
	type Unsent,
} from "./shapes.ts";
import { type Issue, isPull, type Pull, type PullNow } from "./things.ts";
import { DAY } from "./time.ts";
import { says, Trouble } from "./trouble.ts";
import { whatPeopleSee } from "./visible.ts";
import { type ChangedFile, mayBeALink, whatIsWeakened } from "./weakened.ts";
import { whileAsked } from "./while-asked.ts";
import { nameOf } from "./words.ts";
import { Clone } from "./worktree.ts";

const MERGE_LATER = ["try the merge again", "already in progress"];
const NOT_THERE_YET = ["find remote ref refs/pull/", "invalid reference: ", "not a valid object"];

/** GitHub's answers are a few seconds behind what was pushed, posted or merged. */
export type Wait = () => Promise<void>;

const fiveSeconds: Wait = () => new Promise((done) => setTimeout(done, 5000));

/** Throws `Trouble` when the tick failed. Then nothing may be stored, and the same input can be given again. */
export async function tick(
	run: RunProgram,
	given: TickInput,
	wait: Wait = fiveSeconds,
	hands: Hands = { joinPieces, clashesWithBase, builtOnOpen, makeCommit, sendCommit, whyNotToSend },
): Promise<TickOutput> {
	await gitMustBeNewEnough(run);
	if (given.runs.some(({ task }) => task === "code" || task === "ship")) await wait();
	const before = await look(run, given);
	const { count, ...unposted } = await postWhatSessionsSay(run, given, before);
	if (count > 0) await wait();
	const now = count === 0 ? before : await look(run, given);
	const { seen, log } = await runCancelledAgain(run, given, now);
	const output = await new Tick({ run, given, seen, wait, unposted, hands }).go();
	return { ...output, log: [...log, ...output.log] };
}

type Work = {
	readonly run: RunProgram;
	readonly given: TickInput;
	readonly seen: Seen;
	readonly wait: Wait;
	readonly unposted: Unposted;
	readonly hands: Hands;
};

class Tick {
	readonly #run: RunProgram;
	readonly #given: TickInput;
	readonly #seen: Seen;
	readonly #wait: Wait;
	readonly #decision: Decision;
	readonly #clone: Clone;
	readonly #things: ReadonlyMap<string, Issue | Pull>;
	readonly #sender: Sender;

	constructor({ run, given, seen, wait, unposted, hands }: Work) {
		this.#run = run;
		this.#given = given;
		this.#seen = seen;
		this.#wait = wait;
		this.#decision = new Decision(given, seen, unposted);
		this.#clone = new Clone(run, seen.repository, given.folder);
		this.#things = new Map(seen.things.map((thing) => [keyOf(thing, seen.repository.name), thing]));
		const { things, clone, decision } = { things: this.#things, clone: this.#clone, decision: this.#decision };
		this.#sender = new Sender({ run, given, seen, decision, clone, things, hands });
	}

	async go(): Promise<TickOutput> {
		const decision = this.#decision;
		await this.#mustKnowWhatWasPushed();
		decision.decide();
		await this.#sender.makeAll();
		await this.#bringUpToDate();
		if (decision.actions.some(({ type }) => type === "start")) await this.#clone.makeReady();
		else await this.#clone.renewGuard();
		await this.#sendTheLine();
		if (await this.#sender.sendAll()) await this.#wait();
		await this.#openPulls();
		await this.#postReviews();
		await this.#mergeAll();
		await this.#closeWhatIsEmpty();
		await this.#prepareFolders();
		await this.#cleanUp();

		const texts = whileAsked(this.#given, this.#seen);
		return {
			items: [...decision.items.values()],
			actions: decision.actions,
			steps: decision.steps,
			log: decision.log,
			warnings: [...decision.warnings, ...this.#clone.notes.map((text) => ({ text, url: null }))],
			...(this.#waitsUnseen() && { endsUnseen: true as const }),
			...(this.#isQuiet() && { isQuiet: true as const }),
			...(texts.length > 0 && { whileAsked: texts }),
		};
	}

	async #sendTheLine(): Promise<void> {
		const { loop, loopIsOn, first, onHold } = this.#given;
		if (loop === "ship" && loopIsOn && !this.#seen.repository.isPublic)
			await new Line(this.#sender, this.#decision).go(first, onHold);
	}

	#isQuiet(): boolean {
		const isOver = [...this.#decision.items.values()].every(({ state }) => DONE.includes(state));
		return isOver && this.#seen.repository.newest.endsUnseen !== true;
	}

	/** Whether the loop waits for checks whose end a glance may not show. */
	#waitsUnseen(): boolean {
		const { pulls, repository } = this.#seen;
		// The default branch holds no merge up unless its repair is open.
		const isForMain = this.#given.loop !== "review" && repository.newest.endsUnseen === true;
		if (isForMain && repairOfMain(this.#given, repository) !== null) return true;
		return pulls.some((pull) => pull.endsUnseen && this.#isWaitedFor(pull));
	}

	/**
	 * Shipping merges ours and runs its cancelled checks again, whatever its state. A review waits for those that don't
	 * allow one yet.
	 */
	#isWaitedFor(pull: Pull): boolean {
		const { loop } = this.#given;
		if (pull.draft) return false;
		if (loop === "ship") return pull.ours;
		const item = this.#decision.items.get(keyOf(pull, this.#seen.repository.name));
		return loop === "review" && item?.state === "found" && !itsChecksAllowAReview(this.#decision.caseOf(item, pull));
	}

	/** A repair that GitHub doesn't show yet would count as none. */
	async #mustKnowWhatWasPushed(): Promise<void> {
		const { runs, items } = this.#given;
		const repaired = runs.filter(({ task }) => task === "ship").map(({ key }) => key);
		// What we sent ourselves: its old commit would be taken for a new one, and be reviewed on GitHub.
		const sent = items.filter((item) => item.state === "found" && item.sent !== null).map(({ key }) => key);
		for (const key of new Set([...repaired, ...sent])) {
			const pull = this.#things.get(key);
			if (pull === undefined || !isPull(pull) || !(await this.#clone.exists())) continue;
			const pushed = await this.#clone.headOnGitHub(pull.branch);
			if (pushed !== null && pushed !== pull.head)
				throw new Trouble(`GitHub doesn't show the newest commit of #${pull.number} yet.`, { retry: true });
		}
	}

	/** Where nothing is to be waited for, a repair begins or the merge goes on in this same look. A no stops a merge. */
	async #bringUpToDate(): Promise<void> {
		const { bringUps, items, log } = this.#decision;
		for (const before of bringUps) {
			const pull = this.#things.get(before.key);
			if (pull === undefined || !isPull(pull)) continue;
			const got = await gotWhatIsNew(this.#run, this.#seen.repository.name, pull);
			if (got === true) log.push(`${nameOf(before)}: GitHub merges what is new on ${pull.base} into it.`);
			else if (got && before.state === "ready") this.#refused(before, got);
			else {
				items.set(before.key, { ...before, broughtUpFrom: "" });
				this.#step("Shipping is due", before);
			}
		}
	}

	async #openPulls(): Promise<void> {
		const { pulls } = this.#decision;
		for (const pull of pulls) {
			const found = whyNotToPost(
				`${pull.title}\n${pull.body}`,
				privateFor(this.#given, this.#seen.repository),
				pull,
			);
			const trouble =
				found === null
					? await troubleOf(openPull(this.#run, this.#seen.repository, pull))
					: new Trouble(`Its pull request isn't opened: the text holds ${found}.`, { isOurs: true });
			if (trouble && !says(trouble, "already exists")) this.#refused(pull.item, trouble);
		}
		if (pulls.length > 0) await this.#wait();
	}

	async #postReviews(): Promise<void> {
		const { reviews } = this.#decision;
		for (const review of reviews) {
			const trouble = await troubleOf(this.#postReview(review));
			if (trouble) this.#refused(review.item, trouble);
		}
		for (const { item, pull } of this.#decision.wereRead) {
			const trouble = await troubleOf(sayThatItWasRead(this.#run, this.#seen.repository, pull));
			if (trouble) this.#refused(item, trouble);
		}
		if (reviews.length > 0) await this.#wait();
	}

	async #postReview(review: ReviewToPost): Promise<void> {
		const missing = await postReview(this.#run, this.#seen.repository, review, {
			priv: privateFor(this.#given, this.#seen.repository),
			folder: showsOnGitHub(this.#given.settings, this.#seen.repository)
				? this.#clone.folderOf(review.item, "review")
				: null,
		});
		if (missing === null) return;
		const { number, url } = review.pull;
		this.#decision.warnings.push({ text: `#${number}: the pictures of its review are missing: ${missing}`, url });
	}

	/** GitHub shows it open a moment longer, and it would begin anew. */
	async #closeWhatIsEmpty(): Promise<void> {
		const { closings } = this.#decision;
		for (const { number } of closings) if (number !== null) await closePull(this.#run, this.#seen.repository, number);
		if (closings.length > 0) await this.#wait();
	}

	async #mergeAll(): Promise<void> {
		for (const [position, toDo] of this.#decision.merges.entries()) {
			// One merge changes the branch the next one goes to.
			if (position > 0) await this.#wait();
			await this.#merge(toDo);
		}
	}

	async #merge({ item, head }: MergeToDo): Promise<void> {
		const { repository } = this.#seen;
		const pull = this.#things.get(item.key);
		if (item.number === null || pull === undefined || !isPull(pull)) return;

		const trouble = await troubleOf(merge(this.#run, repository, pull, head));
		if (trouble === null) return this.#step("merged on GitHub", item);

		const now = await this.#readAfterARefusal(item.number, head);
		if (now.ending !== null) this.#step(now.ending === "merged" ? "merged on GitHub" : "closed or taken back", item);
		else if (now.head !== null && now.head !== head) this.#step("seen open", item, "", { ...pull, head: now.head });
		else if (says(trouble, ...MERGE_LATER)) this.#step("GitHub isn't ready for it yet", item, trouble.message);
		else this.#refused(item, trouble);
	}

	/** A merge or a push of somebody else may show a moment late. */
	async #readAfterARefusal(number: number, head: string): Promise<PullNow> {
		const now = await readPullNow(this.#run, this.#seen.repository.name, number);
		if (now.ending !== null || now.head !== head) return now;
		await this.#wait();
		return readPullNow(this.#run, this.#seen.repository.name, number);
	}

	async #prepareFolders(): Promise<void> {
		const decision = this.#decision;
		const starts = decision.actions.filter((action): action is Start => action.type === "start");
		const toBeRead = starts.filter(({ task }) => judges(task)).flatMap(({ key }) => decision.items.get(key) ?? []);
		await this.#sender.sendBackWhatClashes(toBeRead);
		for (const start of starts) {
			const item = decision.items.get(start.key);
			if (item === undefined) continue;
			// It was just sent back or set aside, so nobody reads it.
			if (TASKS[item.state] !== start.task) {
				decision.prepared(start, null);
				continue;
			}
			try {
				decision.prepared(start, await this.#withItsFolder(start, item));
			} catch (error) {
				if (!(error instanceof Trouble)) throw error;
				decision.prepared(start, null);
				this.#notStarted(item, error);
			}
		}
	}

	#notStarted(item: Item, trouble: Trouble): void {
		if (says(trouble, ...NOT_THERE_YET)) this.#step("GitHub isn't ready for it yet", item, trouble.message);
		else this.#refused(item, trouble);
	}

	async #withItsFolder(start: Start, item: Item): Promise<Start> {
		const ticket = this.#decision.ticketBehind(item);
		const said = passagesOfSaid([...this.#decision.items.values()].flatMap(({ wishes }) => wishes));
		const passages = [...(ticket === null ? [] : passagesFor(ticket)), ...said];
		const { folder, note } = await this.#clone.prepare(start, item, passages);
		const facts = {
			...start.facts,
			...(note === null ? {} : { folder_note: note }),
			...(await this.#lookThroughTheChange(start, folder)),
			...(await this.#showAStrangersChange(start, folder)),
			...(await this.#helpToCheckPages(start, folder)),
			...(await this.#tellWhatStaysHere(start, folder)),
			...(await this.#tellWhatItStandsOn(start, folder)),
		};
		const env = { ...ownNames(folder), ...(this.#seen.repository.isPublic ? signedOut(folder) : {}) };
		return { ...start, folder, facts, env };
	}

	/** Who builds what the factory sends is told so; in a public repository nobody is signed in (`kept-here.ts`) to look it up. */
	async #tellWhatStaysHere({ key, task }: Start, folder: string): Promise<Start["facts"]> {
		const { isPublic, name } = this.#seen.repository;
		const thing = this.#things.get(key);
		if (judges(task) || !isPublishedHere({ isPublic, thing: thing ?? null })) return {};
		const pull = thing;
		const red = pull && isPull(pull) ? pull.redChecks : [];
		const sent = { sent_by_factory: isPublic ? true : ("private" as const) };
		if (red.length === 0) return sent;
		const logs = await logsOf(this.#run, name, red);
		return { ...sent, check_logs: await this.#clone.writeCheckLogs(folder, logs) };
	}

	/** Its reviewer runs nothing, git neither. */
	async #showAStrangersChange({ key, task }: Start, folder: string): Promise<Start["facts"]> {
		const pull = this.#things.get(key);
		if (task !== "review" || !pull || !isPull(pull) || pull.trusted) return {};
		return { diff: await this.#clone.writeChange(folder, pull) };
	}

	/** To git the default branch is the commit GitHub named: the clone's name for it says what was fetched last. */
	#shownAs(key: string): (Pull & { readonly onto?: string }) | null {
		const item = this.#decision.items.get(key);
		const pull = item === undefined ? null : shownToItsReviewer(item, this.#things.get(key), this.#seen);
		const { defaultBranch, newest } = this.#seen.repository;
		return pull?.base === defaultBranch ? { ...pull, onto: newest.head } : pull;
	}

	/** What its reviewer runs in the pages. Nothing of a stranger's change is opened. */
	async #helpToCheckPages({ key, task }: Start, folder: string): Promise<Start["facts"]> {
		const pull = this.#shownAs(key);
		const isSeen = (this.#decision.items.get(key)?.visible.length ?? 0) > 0;
		if (task !== "review" || !isSeen || !pull?.trusted) return {};
		return { page_check: await this.#clone.writePageScript(folder) };
	}

	/** What a review has to give reasons for, and to look at. The item keeps it: the verdict is held against it. */
	async #lookThroughTheChange({ key, task }: Start, folder: string): Promise<Start["facts"]> {
		const item = this.#decision.items.get(key);
		const pull = this.#shownAs(key);
		if (task !== "review" || !item || !pull) return {};
		const below = isNew(item) ? await otherWorkBelow(this.#run, folder, pull) : null;
		const listed =
			item.unsent === null
				? await readChangedFiles(this.#run, this.#seen.repository, pull.number)
				: await changedHere(this.#run, folder, pull, below);
		const onto = pull.trusted && below === null ? pull.onto : undefined;
		const files = onto ? listed.filter(await stillChanged(this.#run, folder, onto, pull.head)) : listed;
		const links = await this.#clone.linksIn(folder, files.filter(mayBeALink));
		const known = files.map((file) => (links.has(file.name) ? { ...file, isLink: true as const } : file));
		const weakened = whatIsWeakened(known, pull.isUpdate);
		const visible = whatPeopleSee(files);
		const { patterns, asked } = await readMarks(this.#run, this.#seen.repository);
		const [sensitive, asks] = [sensitiveIn(files, patterns, listed), asksIn(files, asked, listed)];
		const rule = item.taught.length === 0 ? null : ruleIn(files);
		this.#decision.items.set(key, { ...item, weakened, visible, sensitive, asks, rule });
		const here =
			item.unsent === null || !this.#seen.repository.isPublic
				? {}
				: await this.#whatNobodySearched(files, item.unsent);
		return { weakened: weakened.map((what, i) => ({ id: i + 1, what })), visible, ...here };
	}

	/** Its reader compares with what it was built on: work before it in the line is read by itself. */
	async #tellWhatItStandsOn({ key, task }: Start, folder: string): Promise<Start["facts"]> {
		const item = this.#decision.items.get(key);
		const pull = this.#shownAs(key);
		if (!judges(task) || !item || !pull || !isNew(item)) return {};
		const below = await otherWorkBelow(this.#run, folder, pull);
		return below === null ? {} : { base: below };
	}

	/**
	 * What its reader has to look at: what no search can read, and plain words that are names here, only where they stand.
	 * The others would tell the reader what is private.
	 */
	async #whatNobodySearched(files: readonly ChangedFile[], { title, text, answers }: Unsent): Promise<Start["facts"]> {
		const texts = [
			{ place: "the title", text: title },
			{ place: "the text", text },
			...answers.map((answer) => ({ place: "an answer", text: answer.text })),
		];
		const known = placesOf((await this.#sender.known()).told, [...broughtBy(files), ...texts]);
		return { unreadable: unreadableIn(files), ...(known.length === 0 ? {} : { known_words: known }) };
	}

	/** A failure that may pass ends the tick, and nothing of it is stored. Any other is this item's alone. */
	#refused(item: Item, trouble: Trouble): void {
		if (trouble.retry) throw trouble;
		this.#step(refusalOf(trouble), item, trouble.message);
	}

	#step(event: Parameters<Decision["step"]>[0], { key }: Item, refusal = "", thing = this.#things.get(key)): void {
		const item = this.#decision.items.get(key);
		if (item && thing) this.#decision.step(event, this.#decision.caseOf(item, thing), refusal);
	}

	/** Everything finished, whatever loop it belongs to, until nothing of it is left. */
	async #cleanUp(): Promise<void> {
		const { items, actions, warnings } = this.#decision;
		const atWork = [...items.values()].filter(({ state }) => TASKS[state]);
		// Its session is still at work: the plugin ends it after this tick.
		const isStopped = (key: string) => actions.some((action) => action.type === "stop" && action.key === key);
		const left = [...items.values()].filter(
			(item) =>
				DONE.includes(item.state) &&
				item.leftovers !== null &&
				!atWork.some((other) => sharesBranch(item, other)) &&
				!isStopped(item.key),
		);
		if (left.length === 0) return;
		if (!(await this.#clone.exists())) {
			const leftovers = `It can't be cleaned up: the clone ${this.#clone.folder} isn't there.`;
			for (const item of left) items.set(item.key, { ...item, leftovers });
			warnings.push({
				text: `The clone ${this.#clone.folder} isn't there, so finished work can't be cleaned up.`,
				url: null,
			});
			return;
		}

		await this.#clone.mustBeTheRepository();
		for (const item of left) {
			const { left: leftovers, failed } = await cleanUp(this.#run, this.#seen.repository, this.#clone, item, {
				keptUntil: this.#keptUntil(item),
				isBuiltOn: this.#seen.pulls.some(({ base }) => base === item.branch),
			});
			items.set(item.key, { ...item, leftovers });
			if (failed) warnings.push({ text: `${nameOf(item)}: ${leftovers}`, url: item.url });
		}
	}

	#keptUntil(item: Item): string | null {
		const isGoingOn = (other: Item) => sharesBranch(item, other) && !DONE.includes(other.state);
		if ([...this.#decision.items.values()].some(isGoingOn)) return "all work on its branch is done";
		const end = Date.parse(item.since) + this.#given.settings.keepDays * DAY;
		return Date.parse(this.#given.now) >= end ? null : new Date(end).toISOString().slice(0, 10);
	}
}

/** It has no pull request yet, and one commit that says all. */
function isNew({ kind, unsent }: Item): boolean {
	return kind !== "pull" && unsent !== null;
}

/** Whether both are work on one branch. A pull request out of a fork has none here, so it shares none. */
function sharesBranch({ branch }: Item, other: Item): boolean {
	return branch !== null && branch === other.branch;
}

async function troubleOf(attempt: Promise<void>): Promise<Trouble | null> {
	try {
		await attempt;
		return null;
	} catch (error) {
		if (error instanceof Trouble) return error;
		throw error;
	}
}
