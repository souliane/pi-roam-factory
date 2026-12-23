// What becomes of a value changed in the repository, here, or in both; and what the repository counts as having said.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Code, type OwnLoopCode, SHIPPED_CODE } from "../code.ts";
import { keyOf } from "../code-change.ts";
import { difference } from "../code-difference.ts";
import { originsOf, unsaid } from "../code-origin.ts";
import { changed, heard, sorted, toPropose } from "../code-three.ts";
import { providerNames } from "../code-words.ts";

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
