// Sends what is finished in a private repository: all that fits together in one pull request, once none of the factory's is on
// its way any more. What doesn't fit goes back to be repaired at once, on top of what goes before it.

import type { Decision } from "./decide.ts";
import { type Joined, landingOf, type Piece } from "./landing.ts";
import { finishedIn, isPartlyThere, nextOf } from "./line.ts";
import type { Sender } from "./send-here.ts";
import type { Item, Unsent } from "./shapes.ts";
import { Trouble } from "./trouble.ts";
import { nameOf } from "./words.ts";

type Ready = Item & { readonly unsent: Unsent & { readonly commit: string } };

export class Line {
	readonly #sender: Sender;
	readonly #decision: Decision;

	constructor(sender: Sender, decision: Decision) {
		this.#sender = sender;
		this.#decision = decision;
	}

	async go(first: readonly string[], onHold: readonly string[]): Promise<void> {
		const line = finishedIn(this.#decision.items.values(), onHold);
		const onTheirWay = this.#decision.onTheirWay();
		// After a stop in between its own pull request is open already: the rest of its way out is still to be gone.
		const isOut = (item: Item) => onTheirWay.some(({ branch }) => branch === item.branch);
		const goesAtOnce = (item: Item) => first.includes(item.key) || isOut(item);
		for (const item of line.filter(goesAtOnce)) await this.#send([item]);
		const others = line.filter((item) => !goesAtOnce(item));
		const [open, another] = onTheirWay;
		if (open === undefined) await this.#send(nextOf(others));
		// With several open from before nobody knows which is merged first.
		else if (another === undefined && isThroughItsReview(open) && open.branch !== null)
			await this.#makeFit(others, open.branch);
	}

	/** What waits is made to fit while the open one waits for its checks. */
	async #makeFit(items: readonly Item[], open: string): Promise<void> {
		const whole = items.filter((item) => !isPartlyThere(item));
		if (whole.length > 0) await this.#join(whole, open);
	}

	async #send(items: readonly Item[]): Promise<void> {
		const ready: Ready[] = [];
		for (const item of items) if (isReady(item) && (await this.#sender.mayGoOut(item))) ready.push(item);
		const [front] = ready;
		if (front === undefined) return;
		if (isPartlyThere(front)) return this.#sendAlone([front]);
		const joined = await this.#join(ready, null);
		if (joined === "git is too old") return this.#sendAlone([front]);
		const going = ready.flatMap((item) => {
			const fit = joined.fits.find(({ key }) => key === item.key);
			return fit === undefined ? [] : [{ item, commit: fit.commit, isOnBase: fit.isOnBase }];
		});
		const [only, more] = going;
		if (only === undefined) return;
		// Exactly what was read, on its own branch.
		if (more === undefined && only.isOnBase) return this.#sendAlone([only.item]);
		await this.#sendTogether(going);
	}

	#sendAlone(items: readonly Item[]): void {
		for (const item of items) this.#sender.step("Shipping is due", item);
	}

	async #join(items: readonly Item[], open: string | null): Promise<Joined | "git is too old"> {
		const nothing: Joined = { fits: [], conflicts: [], empty: [], parts: [] };
		let joined: Joined | null = nothing;
		await this.#sender.stoppedByAny(items, async () => {
			joined = await this.#sender.join(items.flatMap(pieceOf), open);
		});
		if (joined === null) return "git is too old";
		await this.#sayWhatDoesNotFit(joined, items, open);
		return joined;
	}

	async #sayWhatDoesNotFit({ conflicts, empty, parts }: Joined, items: readonly Item[], open: string | null) {
		for (const { key, onto, files } of conflicts) {
			const item = this.#decision.items.get(key);
			if (item === undefined) continue;
			const names = files.slice(0, 10).join(", ");
			const why =
				`It conflicts with what goes before it, in ${names || "its files"}. Merge the commit ${onto} into your branch ` +
				`(\`git merge ${onto}\`; it is in this clone) and solve it so that both hold. Change nothing else.`;
			this.#sender.note(item, why);
			this.#sender.step("it conflicts with what goes before it", item);
		}
		// On top of others it may only be there twice: that shows once they are merged.
		if (open === null && items.length === empty.length) for (const key of empty) this.#nothingIsLeft(key);
		for (const item of items.filter(({ key }) => parts.includes(key)))
			await this.#sender.stoppedByAny([item], async () => {
				throw new Trouble("Its commit holds only a part of its work, so it isn't sent.");
			});
	}

	#nothingIsLeft(key: string): void {
		const item = this.#decision.items.get(key);
		const why = "It changes nothing any more: the default branch has all of it. A no ends it.";
		if (item !== undefined) this.#sender.heldBack(item, { kind: "never", why });
	}

	async #sendTogether(going: readonly { readonly item: Ready; readonly commit: string }[]): Promise<void> {
		const tip = going.at(-1)?.commit ?? "";
		const items = going.map(({ item }) => item);
		const landing = landingOf(
			tip,
			items.map(({ unsent }) => unsent),
		);
		const commits = going.map(({ commit }) => commit);
		if (!(await this.#sender.openTogether(items, commits, landing))) return;
		for (const item of items) await this.#isOut(item, landing.branch, tip);
		this.#decision.log.push(`${items.map(nameOf).join(", ")}: on GitHub now, in one pull request.`);
	}

	/** From here on it goes the way of that pull request, so its own branch and folder are done with. */
	async #isOut(item: Ready, branch: string, tip: string): Promise<void> {
		this.#sender.step("Shipping is due", item);
		const now = this.#decision.items.get(item.key) ?? item;
		this.#decision.items.set(item.key, { ...now, unsent: null, sent: tip, branch });
		await this.#sender.forget(item);
	}
}

/** Its commit stays, unless its checks turn red. Until then whatever is made to fit onto it would have to be made to fit again. */
function isThroughItsReview({ kind, state }: Item): boolean {
	return kind === "pull" && (state === "ready" || state === "merging");
}

function isReady(item: Item): item is Ready {
	return item.unsent !== null && item.unsent.commit !== null;
}

function pieceOf(item: Item): readonly Piece[] {
	const { key, branch, unsent } = item;
	const commit = unsent?.commit ?? null;
	return commit === null || branch === null || isPartlyThere(item) ? [] : [{ key, branch, commit }];
}
