// The report kinds on the server: what a session's agent hands in is kept with that session's work, until its run
// ended.

import {
	type Ctx,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	type Reference,
	type Self,
	type SessionId,
	sessionOf,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { AdviceKind, decisionIn, QuestionKind, withDecisions } from "./advice.ts";
import { keptSecond } from "./advice-written.ts";
import type { Kept } from "./engine-run.ts";
import { FactoryStore } from "./own.server.ts";
import { refused } from "./refused.ts";
import { mustAnswer } from "./repair-answers.ts";
import { CodeKind, ReviewKind, type ReviewReport, SecondReviewKind, ShipKind } from "./reports.ts";
import { factsOf, judgedIn } from "./session-facts.ts";
import { StrangerReviewKind } from "./stranger-review.ts";
import { incomplete, missingIn, missingInSecond, othersMissing, ranOutsiders, withOthers } from "./verdict.ts";

/** Serves the kinds a session's agent reports through on `host`. */
export function serveReports(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, ReviewKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: (report, ctx) => reviewIn(store, sessionOf(workspace), report, ctx),
			};
		},
	});
	thingServer(host, SecondReviewKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: async (report, ctx) => {
					const facts = (await store.factsOf({ session: sessionOf(workspace) }, ctx)) ?? "{}";
					const missing = missingInSecond(report, judgedIn({ facts }).weakened);
					if (missing !== undefined) throw incomplete(missing);
					return handedIn<"second">(store, sessionOf(workspace), keptSecond({ facts }, report), ctx);
				},
			};
		},
	});
	thingServer(host, StrangerReviewKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				look: (look, ctx) => store.look({ session: sessionOf(workspace), look }, ctx),
				handIn: (report, ctx) => reviewIn(store, sessionOf(workspace), report, ctx),
			};
		},
	});
	thingServer(host, CodeKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: async ({ title, text: its, others = "" }, ctx) => {
					if (others.trim() === "") throw othersMissing();
					const session = sessionOf(workspace);
					const decisions = await decisionsOf(store, session, ctx);
					const pull = { title, text: withDecisions(withOthers(its, others), decisions) };
					await mustBePublic(store, { session, text: `${pull.title}\n${pull.text}`, answers: [] }, ctx);
					return handedIn<"code">(store, session, pull, ctx);
				},
				nothingToDo: ({ reason }, ctx) =>
					handedIn<"code">(store, sessionOf(workspace), { nothing_to_do: reason }, ctx),
			};
		},
	});
	thingServer(host, ShipKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				names: () => namesIn(self, store, sessionOf(workspace)),
				handIn: async (handed, ctx) => {
					const session = sessionOf(workspace);
					mustAnswer(handed.answers, await store.factsOf({ session }, ctx));
					const report = { ...handed, description: await describedIn(store, session, handed.description, ctx) };
					const answers = report.answers.map(({ text }) => text);
					const text = [report.title, report.description].filter(Boolean).join("\n");
					await mustBePublic(store, { session, text, answers }, ctx);
					return handedIn<"ship">(store, session, report, ctx);
				},
			};
		},
	});
}

/** Serves what a session asks first, and what another one answers. */
export function serveQuestions(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, QuestionKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			const session = sessionOf(workspace);
			const row = self.liveQuery(store.forAPerson.session, { session }, { first: 100 });
			return {
				mayAsk: () => self.derive([row], ([{ rows }]) => rows.includes(true)),
				ask: (asked, ctx) => store.askFirst({ session, asked }, ctx),
			};
		},
	});
	thingServer(host, AdviceKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(FactoryStore, {});
			return {
				handIn: async (advice, ctx) => taken(await store.advise({ session: sessionOf(workspace), advice }, ctx)),
			};
		},
	});
}

/** The new text of a pull request, with what another agent decided; `null`: the old one holds. */
async function describedIn(
	store: Reference<typeof FactoryStore>,
	session: SessionId,
	description: string | null,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string | null> {
	const facts = await store.factsOf({ session }, ctx);
	const { body, body_is_ours: isOurs } = facts === null ? {} : factsOf({ facts });
	const old = description ?? (isOurs === true ? (body ?? null) : null);
	if (old === null) return description;
	const text = withDecisions(old, await decisionsOf(store, session, ctx));
	if (text === body) return null;
	return text === old ? description : text;
}

const NOT_SHOWN = "- One answer isn't shown here: it holds something that stays private.";

/**
 * What another agent decided for the work of `session`. Each was looked through when it came, but what is private may have
 * grown since: then that one is left out, since the agent that hands its work in can't say it in other words.
 */
async function decisionsOf(
	store: Reference<typeof FactoryStore>,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<readonly string[]> {
	const lines: string[] = [];
	for (const decided of await store.decided({ session }, ctx)) {
		const text = decisionIn(decided);
		if (text === null) continue;
		lines.push((await store.heldBack({ session, text, answers: [] }, ctx)) === null ? text : NOT_SHOWN);
	}
	return lines;
}

/** Refuses a text that must not get onto GitHub, while its agent can still say it in other words. */
async function mustBePublic(
	store: Reference<typeof FactoryStore>,
	texts: Parameters<Reference<typeof FactoryStore>["heldBack"]>[0],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const held = await store.heldBack(texts, ctx);
	if (held === null) return;
	throw invalid("args", `This was not taken, since it goes onto GitHub and holds ${held}. Say it in other words.`);
}

/** Takes a review's verdict once nothing in it is missing. */
async function reviewIn(
	store: Reference<typeof FactoryStore>,
	session: SessionId,
	report: ReviewReport,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<null> {
	const facts = await store.factsOf({ session }, ctx);
	if (facts === null) return taken(false);
	// From what the engine said when the session was made, never from the report.
	const change = judgedIn({ facts });
	const outsider = change.nothingWasRun;
	if (outsider && (report.proof ?? []).length > 0) throw ranOutsiders();
	const missing = missingIn(report, change);
	if (missing !== undefined) throw incomplete(missing);
	// Nothing of a stranger's change is run, so nobody saw it: what such a report names could be anything.
	const looks = outsider ? [] : (report.seen ?? []);
	const { wrong, faults } = await store.lookedAt({ session, looks }, ctx);
	if (wrong !== null) throw incomplete(wrong);
	const findings = report.findings.map((each) => ({ file: null, line: null, ...each }));
	return handedIn<"review">(store, session, { ...report, findings, page_faults: faults }, ctx);
}

/** The names of `session`'s row, live. */
function namesIn(self: Self<PiRoamPrincipal>, store: Reference<typeof FactoryStore>, session: SessionId) {
	const row = self.liveQuery(store.namesOf.session, { session }, { first: 1 });
	return self.derive([row], ([{ rows }]) => textsIn(rows[0] ?? "{}"));
}

function textsIn(json: string): Record<string, string> {
	const kept: Record<string, unknown> = JSON.parse(json);
	return Object.fromEntries(
		Object.entries(kept).flatMap(([name, text]) => (typeof text === "string" ? [[name, text]] : [])),
	);
}

/** Keeps `report` for the engine, in the shape it reads for that task. */
async function handedIn<T extends keyof Kept>(
	store: Reference<typeof FactoryStore>,
	session: SessionId,
	report: Kept[T],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<null> {
	return taken(await store.report({ session, report: JSON.stringify(report) }, ctx));
}

function taken(kept: boolean): null {
	if (kept) return null;
	throw refused("reviewOver");
}
