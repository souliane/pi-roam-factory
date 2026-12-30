// What the engine itself says of an invented piece of work, so that no page test and no picture shows a sentence the
// factory never says.

import type { WorkItem, WorkState } from "../contract.ts";
import { cardFor } from "../engine/cards.ts";
import type { Case } from "../engine/case.ts";
import type { Ask, Item } from "../engine/shapes.ts";
import type { Pull, Repository } from "../engine/things.ts";
import { noteOf, whatAsideWaitsFor, whyStuck } from "../engine/words.ts";
import { ITEM, SETTINGS } from "./engine/samples.ts";

type About = Pick<WorkItem, "kind" | "number" | "title" | "url" | "repository">;

const HEAD = "9b1d3e7c5a2f4d8e6b0a1c3d5e7f9a2b4c6d8e0f";

/** An open pull request of the factory's, green and ready. */
const PULL: Omit<Pull, "number" | "title" | "url"> = {
	kind: "pull",
	body: "",
	author: "ada",
	trusted: true,
	ours: true,
	isOwnBranch: true,
	isUpdate: false,
	openedByFactory: true,
	handedOver: false,
	draft: false,
	head: HEAD,
	branch: "factory/work",
	base: "main",
	checks: "green",
	redChecks: [],
	runningChecks: [],
	cancelledRuns: [],
	mergeState: "clean",
	isEmpty: false,
	needsApproval: false,
	changesRequested: false,
	closes: [],
	threads: [],
	remarks: [],
	answers: [],
	editedAt: null,
	leftAlone: null,
};

function caseOf(about: About, state: WorkState, pull: Partial<Pull>, freeAgents: number): Case {
	const { kind, number, title, url } = about;
	const item: Item = {
		...ITEM,
		key: "work",
		kind,
		number,
		title,
		url,
		state,
		head: null,
		branch: null,
		tries: 2,
		since: "",
	};
	return {
		item,
		thing: kind === "pull" ? { ...PULL, ...pull, number: number ?? 0, title, url: url ?? "" } : null,
		settings: {
			...SETTINGS,
			picturesOnGitHub: null,
		},
		loopsOn: ["code", "review", "ship"],
		now: "2026-12-22T10:00:00Z",
		isOnHold: false,
		itsAuthorLeft: false,
		isPublic: true,
		isHeldByMain: false,
		mendsMain: false,
		mainNow: "",
		alsoAside: [],
		isFirst: false,
		goesBefore: null,
		waitingBehind: 0,
		ourMerges: [],
		mayAskAboutAside: true,
		freeAgents,
		noFolder: "",
		fullLine: "",
		freeCards: 1,
		run: null,
		ownPull: "none",
		isPushed: false,
		readHere: [],
	};
}

/** The engine's sentence for `about` in `state`; `pull`: what is different about its pull request. */
export function noteFor(about: About, state: WorkState, pull: Partial<Pull> = {}, freeAgents = 0): string {
	// What is stuck got there from another state, which is what the sentence tells of.
	if (state === "stuck") return whyStuck(caseOf(about, about.kind === "pull" ? "reviewing" : "building", pull, 0), "");
	if (state === "aside") {
		const { item } = caseOf(about, state, pull, 0);
		return whatAsideWaitsFor({ ...item, whyAside: noteFor(about, "stuck") }, false);
	}
	return noteOf(caseOf(about, state, pull, freeAgents));
}

/** The engine's question whether to merge `about`. */
export function mergeCard(about: About): Ask {
	const [name, url] = [about.repository, `https://github.com/${about.repository}`];
	const repository: Repository = {
		name,
		url,
		defaultBranch: "main",
		viewer: "ada",
		viewerName: "Ada",
		viewerEmail: "ada@example.com",
		mayWrite: true,
		isPublic: true,
		mergeMethod: "squash",
		mergeEach: "merge",
		newest: { head: HEAD, checks: "green", redChecks: [] },
	};
	return cardFor(caseOf(about, "asked-to-merge", {}, 0), repository);
}
