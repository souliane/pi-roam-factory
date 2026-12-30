// acme/shop as a public repository: what is built there is read here before it is on GitHub. How the one commit is made and
// sent is played, everything else is the engine.

import type { TestContext } from "node:test";
import type { Hands } from "../../engine/send-here.ts";
import { HEAD_1 } from "./played-github.ts";
import { CHANGES, PASS, Shop } from "./shop.ts";

const NOTHING_TOLD = { owner: [], examples: [], weakness: [], unread: [] };
export const PASSED = { ...PASS, tells: NOTHING_TOLD };
export const FOUND = { ...CHANGES, tells: NOTHING_TOLD };
export const BUILT = { kind: "pull request", title: "Add a gift card", text: "Customers can give one." };

type No = Awaited<ReturnType<Hands["whyNotToSend"]>>;

export class PublicShop extends Shop {
	/** What stands in the session's folder: another text is another commit. `null`: it committed nothing. */
	written: string | null = "one";
	/** What the factory's own look says of a commit. */
	no: No = null;
	/** The pieces that don't fit onto what goes before them, and those of which nothing is left. */
	conflicting: readonly number[] = [];
	empty: readonly number[] = [];
	/** Those whose one commit holds only a part of their work. */
	parts: readonly number[] = [];
	/** Onto what the line was last set: a branch, or `null` for the default one. */
	open: string | null = null;
	/** The pieces that don't merge into the default branch any more, and which were held against it each time. */
	clashing: readonly number[] = [];
	readonly tried: number[][] = [];
	/** Somebody pushed to the branch. */
	isBehind = false;
	/** The branch of a repair holds what it may not. */
	isUnfit = false;
	/** The commits that went out, in order. */
	readonly sent: string[] = [];
	/** What a commit was last looked through for. */
	words: readonly string[] = [];

	constructor(test: TestContext) {
		super(test);
		this.repository.isPrivate = false;
		this.hands = {
			joinPieces: async (_run, _place, { open }, pieces) => {
				this.open = open;
				const others = [...this.conflicting, ...this.empty, ...this.parts];
				const fits = pieces.filter(({ key }) => !isOne(others, key));
				return {
					fits: fits.map((piece) => ({ ...piece, isOnBase: true })),
					conflicts: pieces
						.filter(({ key }) => isOne(this.conflicting, key))
						.map(({ key, commit }) => ({ key, commit, onto: "0".repeat(40), files: ["src/cart.py"] })),
					parts: pieces.map(({ key }) => key).filter((key) => isOne(this.parts, key)),
					empty: pieces.map(({ key }) => key).filter((key) => isOne(this.empty, key)),
				};
			},
			builtOnOpen: async () => [],
			clashesWithBase: async (_run, _place, _base, pieces) => {
				this.tried.push(pieces.map(({ key }) => Number(key.split("#")[1])));
				return pieces
					.filter(({ key }) => isOne(this.clashing, key))
					.map(({ key, commit }) => ({ key, commit, onto: "f".repeat(40), files: ["src/cart.py"] }));
			},
			makeCommit: async (_run, _clone, { before, former }, { title, at }) => {
				if (this.isBehind) return { kind: "behind" };
				if (this.isUnfit && former !== null) return { kind: "unfit", commit: former, onto: "f".repeat(40) };
				if (this.written === null || this.written === before) return { kind: "nothing" };
				return { kind: "made", commit: hashOf(`${this.written} ${title} ${at}`) };
			},
			whyNotToSend: async (_run, _clone, _what, { words }) => {
				this.words = words;
				return this.no;
			},
			sendCommit: async (_run, _clone, { branch, commit }, { isAllowed }) => {
				if (this.no !== null && !(this.no.kind === "asks" && isAllowed)) return this.no;
				this.sent.push(commit);
				const pull = [...this.pulls.values()].find(({ headRefName }) => headRefName === branch);
				if (pull !== undefined) this.push(pull, commit);
				return { kind: "sent" };
			},
		};
	}

	/** GitHub's pull request is at the commit that was sent before it was opened. */
	override async tick(...args: Parameters<Shop["tick"]>): ReturnType<Shop["tick"]> {
		const output = await super.tick(...args);
		for (const pull of this.pulls.values())
			if (pull.headRefOid === HEAD_1 && this.sent[0] !== undefined) this.push(pull, this.sent.at(-1));
		return output;
	}

	/** An agent built #7 and handed it in. */
	async build(written = "one"): Promise<void> {
		this.written = written;
		this.addIssue();
		await this.tick("code");
		await this.finish("code", 7, BUILT);
	}

	/** What everybody can read: titles, texts, comments, reviews. */
	get public(): string {
		// An answer in a thread is a mutation, which `writes` doesn't know.
		const mutations = this.calls.map(({ args }) => args.join(" ")).filter((line) => line.includes("mutation"));
		return JSON.stringify([...this.writes, ...mutations]);
	}
}

function isOne(numbers: readonly number[], key: string): boolean {
	return numbers.some((each) => key.endsWith(`#${each}`));
}

function hashOf(text: string): string {
	return Buffer.from(text.padEnd(20, "-")).toString("hex").slice(0, 40);
}
