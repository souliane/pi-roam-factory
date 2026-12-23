// What becomes of a value changed in the repository, here, or in both; and what the repository counts as having said.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Code, type OwnLoopCode, SHIPPED_CODE } from "../code.ts";
import { keyOf } from "../code-change.ts";
import { difference } from "../code-difference.ts";
import { originsOf, unsaid } from "../code-origin.ts";
import { hiddenIn, toPropose } from "../code-propose.ts";
import { changed, heard, sorted } from "../code-three.ts";
import { providerNames } from "../code-words.ts";
import type { SkillSet } from "../skill-sync.ts";
import { stepsOf } from "../step-members.ts";
import { unset } from "../step-store.ts";
import type { SkillName } from "../steps.ts";
import { repository, SETTINGS } from "./sample.ts";

const press: OwnLoopCode = {
	name: "Press",
	on: true,
	when: { kind: "every", minutes: 60 },
	model: null,
	text: "Read.",
};

/** A factory as a repository described it. */
function code(over: Partial<Code> = {}, settings: Code["settings"] = {}): Code {
	return {
		settings: { ...SHIPPED_CODE.settings, privateWords: [], ...settings },
		loops: {
			code: { on: true, everyMinutes: 5, text: null },
			review: { on: true, everyMinutes: 5, text: null },
			ship: { on: true, everyMinutes: 5, text: null },
		},
		ownLoops: [press],
		repositories: ["acme/shop"],
		...over,
	};
}

/** `code()` with another text for its coding loop. */
const withText = (text: string | null) =>
	code({ loops: { ...code().loops, code: { on: true, everyMinutes: 5, text } } });

/** What was said before, with `owed` of it never made here. */
const told = (said: Code | null, ...owed: string[]) => ({ said, owed });

/** The keys of what is asked and what is kept. */
function what(before: Code | null, there: Code, here: Code) {
	const { asked, kept } = sorted(told(before), there, here);
	return { asked: asked.map(keyOf), kept: kept.map(keyOf) };
}

const NOTHING = { asked: [], kept: [] };

describe("a value", () => {
	it("that is the same everywhere, or was changed to the same in both, needs nothing", () => {
		assert.deepEqual(what(code(), code(), code()), NOTHING);
		assert.deepEqual(what(code(), code({}, { agents: 4 }), code({}, { agents: 4 })), NOTHING);
	});

	it("changed only in the repository is asked", () => {
		assert.deepEqual(what(code(), code({}, { agents: 4 }), code()), { ...NOTHING, asked: ["settings.agents"] });
		assert.deepEqual(what(code(), withText("Build."), code()), { ...NOTHING, asked: ["loops.code.text"] });
	});

	it("changed only here stays, also when the repository changes another", () => {
		const there = code({}, { tries: 3 });
		assert.deepEqual(what(code(), there, code({}, { agents: 4 })), {
			asked: ["settings.tries"],
			kept: ["settings.agents"],
		});
	});

	it("changed in both is asked, and taken back to the repository's by its change", () => {
		const [there, here] = [withText("Build."), withText("Build well.")];
		const { asked } = sorted(told(code()), there, here);
		assert.deepEqual(asked.map(keyOf), ["loops.code.text"]);
		assert.deepEqual(difference(asked.reduce(changed, here), there), []);
	});

	it("the repository says nothing about stays, whatever it said before", () => {
		const there: Code = { settings: { agents: 2 }, loops: {} };
		assert.deepEqual(what(code(), there, code({}, { tries: 5 })), NOTHING);
	});
});

describe("a loop of one's own", () => {
	const none = code({ ownLoops: [] });
	const longer = code({ ownLoops: [{ ...press, text: "Read more." }] });

	it("comes and goes with the repository", () => {
		assert.deepEqual(what(none, code(), none), { ...NOTHING, asked: ["ownLoops.Press"] });
		const { asked } = sorted(told(code()), none, code());
		assert.deepEqual(asked, [{ kind: "gone-own", name: "Press" }]);
	});

	it("made or deleted only here stays so", () => {
		assert.deepEqual(what(none, none, code()), { ...NOTHING, kept: ["ownLoops.Press"] });
		assert.deepEqual(what(code(), code(), none), { ...NOTHING, kept: ["ownLoops.Press"] });
	});

	it("deleted in one and changed in the other is asked", () => {
		assert.deepEqual(what(code(), none, longer), { ...NOTHING, asked: ["ownLoops.Press"] });
		assert.deepEqual(what(code(), longer, none), { ...NOTHING, asked: ["ownLoops.Press"] });
	});

	it("made in both is asked only where the two differ", () => {
		assert.deepEqual(what(none, code(), longer), { ...NOTHING, asked: ["ownLoops.Press.text"] });
	});
});

describe("a repository on the list", () => {
	it("is added and taken off with the repository, and one added here stays", () => {
		const here = code({ repositories: ["acme/shop", "acme/Search"] });
		assert.deepEqual(what(code(), code({ repositories: ["acme/emails"] }), here), {
			asked: ["repositories.acme/emails", "repositories.acme/shop"],
			kept: ["repositories.acme/search"],
		});
	});
});

describe("a set of skills", () => {
	const [first, second] = ["a".repeat(40), "b".repeat(40)] as const;
	const at = (commit: string, repository = "acme/skills") => ({ repository, commit });
	const style = "style" as SkillName;

	it("is asked about when its commit moves there, and one taken off here is proposed", () => {
		const [said, there] = [code({ skillSets: [at(first)] }), code({ skillSets: [at(second)] })];
		assert.deepEqual(what(said, there, said), { ...NOTHING, asked: ["skillSets.acme/skills"] });
		assert.deepEqual(what(said, said, code({ skillSets: [] })), { ...NOTHING, kept: ["skillSets.acme/skills"] });
		assert.deepEqual(toPropose(told(said), said, code({ skillSets: [] })).code.skillSets, []);
	});

	it("keeps its place when it moves, since the earlier set counts", () => {
		const said = code({ skillSets: [at(first), at(first, "acme/more")] });
		const here = code({ skillSets: [at(second), at(first, "acme/more")] });
		assert.deepEqual(toPropose(told(said), said, here).code.skillSets, here.skillSets);
	});

	it("counts by its place: another order is a change, also with a new set between", () => {
		const said = code({ skillSets: [at(first), at(first, "acme/more")] });
		const turned = code({ skillSets: [at(first, "acme/more"), at(first)] });
		assert.deepEqual(what(said, turned, said), { ...NOTHING, asked: ["skillOrder"] });
		assert.deepEqual(toPropose(told(said), said, turned).code.skillSets, turned.skillSets);
		const there = code({ skillSets: [at(first), at(first, "acme/new"), at(first, "acme/more")] });
		const changes = difference(said, there);
		assert.deepEqual(changes.map(keyOf), ["skillSets.acme/new", "skillOrder"]);
		assert.deepEqual(changes.reduce(changed, said).skillSets, there.skillSets);
	});

	it("tells no hidden name by its place either", () => {
		const there = code({ skillSets: [at(first), at(first, "acme/more")] });
		const secret = at(first, "acme/secret");
		const propose = (...skillSets: { repository: string; commit: string }[]) =>
			toPropose(told(there), there, code({ skillSets }), {
				repositories: ["acme/secret", "acme/skills"],
				skills: [],
			});
		assert.deepEqual(propose(secret, at(first), at(first, "acme/more")).changes, []);
		const { changes, code: next } = propose(at(first, "acme/more"), secret, at(first));
		assert.ok(!JSON.stringify([changes, next]).includes("acme/secret"));
		assert.deepEqual(next.skillSets, [at(first, "acme/more"), at(first)]);
	});

	it("isn't named in a public repository, unless it is worked on and public itself", () => {
		const shown = { ...repository("acme/open"), public: true };
		const sets = ["acme/skills", "acme/open"].map(
			(name): SkillSet => ({
				repository: name,
				commit: first,
				looking: false,
				failure: null,
				skills: [],
				newer: null,
			}),
		);
		const now = { repositories: [shown], skillSets: sets, skillFits: [], steps: [] };
		assert.deepEqual(
			[true, false].map((isPublic) => hiddenIn(isPublic, now).repositories),
			[["acme/skills"], []],
		);
		const there = code({ skillSets: [] });
		const here = code({ skillSets: [at(first), at(first, "acme/open")] });
		const { code: next, hidden } = toPropose(told(there), there, here, hiddenIn(true, now));
		assert.deepEqual([next.skillSets, hidden], [[at(first, "acme/open")], ["acme/skills"]]);
	});

	it("keeps the names of its skills and their files out of a public repository, too", () => {
		const of = (name: string, ...skills: string[]): SkillSet => ({
			repository: name,
			commit: first,
			looking: false,
			failure: null,
			skills: skills.map((each) => ({ name: each, description: "", requires: [], problem: null, fits: [] })),
			newer: null,
		});
		const [billing, open] = ["initech-billing" as SkillName, "open" as SkillName];
		const now = {
			repositories: [{ ...repository("acme/open"), public: true }],
			skillSets: [of("initech/skills", "initech-billing", "open"), of("acme/open", "open")],
			skillFits: [{ skill: billing, files: ["initech/billing.py"] }],
			steps: stepsOf(
				[
					{ ...unset("code"), skills: [billing, open] },
					{ ...unset("review"), skills: [billing] },
				],
				SETTINGS,
			),
		};
		const steps = (code: SkillName[] | null, review: SkillName[] | null): NonNullable<Code["steps"]> => ({
			code: { skills: code },
			review: { skills: review },
		});
		const there = code({ skillSets: [], skillFits: [], steps: steps(null, null) });
		const here = code({
			skillSets: [at(first, "initech/skills"), at(first, "acme/open")],
			skillFits: now.skillFits,
			steps: steps([billing, open], [billing]),
		});
		const { code: next, changes, hidden } = toPropose(told(there), there, here, hiddenIn(true, now));
		assert.ok(!JSON.stringify([next, changes]).includes("initech"));
		assert.deepEqual(hidden, ["initech/skills", "initech-billing"]);
		assert.deepEqual([next.steps?.code?.skills, next.steps?.review?.skills], [[open], null]);
		// Merged, there is nothing left to propose.
		assert.deepEqual(toPropose(told(next), next, here, hiddenIn(true, now)).changes, []);
		const said = { ...there, skillFits: [{ skill: billing, files: ["*.py"] }] };
		assert.deepEqual(toPropose(told(said), said, here, hiddenIn(true, now)).code.skillFits, here.skillFits);
	});

	it("has files that ask for a skill, which can go back to what is shipped", () => {
		const [said, here] = [code({ skillFits: [{ skill: style, files: ["*.css"] }] }), code({ skillFits: [] })];
		assert.deepEqual(what(said, said, here), { ...NOTHING, kept: ["skillFits.style"] });
		assert.deepEqual(toPropose(told(said), said, here).code.skillFits, []);
		assert.deepEqual(unsaid(said, code()).map(keyOf), ["skillFits.style"]);
		assert.deepEqual(unsaid(said, here).map(keyOf), []);
	});
});

describe("a repository looked at for the first time", () => {
	it("is asked about everything that differs, whoever changed it", () => {
		const there = code({ ownLoops: [] }, { agents: 4 });
		const here = code({ ownLoops: [] }, { tries: 5 });
		assert.deepEqual(what(null, there, here), { asked: ["settings.agents", "settings.tries"], kept: [] });
		const { asked } = sorted(told(null), there, here);
		assert.deepEqual(difference(asked.reduce(changed, here), there), []);
	});
});

describe("once a person answered", () => {
	const there = code({ ownLoops: [] }, { agents: 4 });

	it("nothing comes twice, and what was refused is kept", () => {
		const said = heard(code(), there);
		assert.deepEqual(what(said, there, there), NOTHING);
		assert.deepEqual(what(said, there, code()), { asked: [], kept: ["settings.agents", "ownLoops.Press"] });
	});

	it("a refused value is asked again only when it changes there again", () => {
		const said = heard(code(), there);
		assert.deepEqual(what(said, code({ ownLoops: [] }, { agents: 6 }), code()), {
			asked: ["settings.agents"],
			kept: ["ownLoops.Press"],
		});
	});

	it("what could not be made is asked again, and never proposed the other way round", () => {
		const said = told(heard(code(), there), "settings.agents");
		assert.deepEqual(sorted(said, there, code({ ownLoops: [] })).asked.map(keyOf), ["settings.agents"]);
		assert.deepEqual(toPropose(said, there, code({ ownLoops: [] })).changes, []);
	});

	it("what the repository leaves out counts as it said it before", () => {
		const said = heard(code({}, { agents: 4 }), { settings: { tries: 3 }, loops: {} });
		assert.deepEqual([said.settings.agents, said.settings.tries], [4, 3]);
	});
});

describe("where a value comes from", () => {
	const here = code({}, { agents: 4, tries: 3 });

	it("without a repository is what is shipped, or here", () => {
		const originOf = originsOf(here, null);
		assert.deepEqual(
			["agents", "label"].map((name) => originOf(`settings.${name}`)),
			["here", "shipped"],
		);
	});

	it("with one is the repository where both say something else than what is shipped, and here where it says something else", () => {
		const there: Code = { settings: { agents: 4, tries: 5, label: "robot" }, loops: { ship: { everyMinutes: 5 } } };
		const originOf = originsOf(here, there);
		assert.deepEqual(
			["settings.agents", "settings.tries", "settings.label", "settings.keepDays", "loops.ship.everyMinutes"].map(
				originOf,
			),
			["repository", "here", "here", "shipped", "shipped"],
		);
	});

	it("in a part the repository says nothing about is told", () => {
		const there: Code = { settings: { agents: 4 }, loops: {} };
		assert.deepEqual(unsaid(here, there).map(keyOf), ["settings.tries"]);
	});
});

describe("the names of model providers", () => {
	it("are told apart where two have the same, and are ids where nobody knows them", () => {
		const name = providerNames([
			{ provider: "p1", name: "Anthropic" },
			{ provider: "p2", name: "Anthropic" },
			{ provider: "p3", name: "OpenAI" },
		]);
		assert.deepEqual(["p1", "p2", "p3", "p4"].map(name), ["Anthropic (p1)", "Anthropic (p2)", "OpenAI", "p4"]);
	});
});
