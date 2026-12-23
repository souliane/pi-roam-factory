// What is kept of a factory's code in a repository: the source with what it said, the questions that are open about it,
// and the jobs that look, ask and propose. Stored shapes: a change is a new version.

import {
	arr,
	bool,
	type ColumnsOf,
	EpochMs,
	int,
	json,
	lit,
	nul,
	obj,
	PersonId,
	type RequestId,
	type RowOf,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { codeIn } from "./code-stored.ts";
import type { CodeAbout } from "./code-sync.ts";
import type { Before } from "./code-three.ts";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

const Texts = arr(str());
const Cannot = obj({ key: str(), text: str() });

/** A factory's repository, a row each. */
export const CodeSources = factoryPlugin.table("code-sources", {
	version: 1,
	columns: {
		factory: FactoryId,
		repository: str(),
		/** Whom changes are made for, and where. */
		person: PersonId,
		workspace: WorkspaceId,
		looking: bool(),
		/** The look under way, or the last one: one that was begun for who followed it before counts no more. */
		look: str(),
		proposing: bool(),
		/** When it is looked at next. */
		nextAt: EpochMs,
		/** 0: never yet. */
		lookedAt: EpochMs,
		/** Looks in a row that failed. */
		failures: int(),
		/** The commit last read; `""`: none. */
		head: str(),
		url: str(),
		/** Whether everybody can read it. */
		isPublic: bool(),
		/** The code there, and what of it counts as said, as `codeOut`; `""`: none. */
		there: str(),
		said: str(),
		/** The values (`keyOf`) a person took that could not be made: asked again at the next look. */
		failed: json(Texts, { version: 1 }),
		/** What can't be taken here: its value (`keyOf`), and why. */
		cannot: json(arr(Cannot), { version: 1 }),
		/** How many new things wait for an answer. */
		asking: int(),
		took: json(Texts, { version: 1 }),
		problems: json(Texts, { version: 1 }),
		failure: json(union([obj({ text: str(), at: EpochMs, retry: bool() }), nul()]), { version: 1 }),
		/** The pull request that is open; `""`: none. */
		proposed: str(),
	},
	key: ["factory"],
});

/** A factory's repository (see `CodeSources`). */
export type CodeSourceLine = RowOf<ColumnsOf<typeof CodeSources>>;

/** The values (`keyOf`) the repository says that never got here. */
export function owedOf({ failed, cannot }: Pick<CodeSourceLine, "failed" | "cannot">): string[] {
	return [...failed, ...cannot.map(({ key }) => key)];
}

/** What the repository said before, as `code-three.ts` compares it. */
export function beforeOf(row: CodeSourceLine): Before {
	return { said: codeIn(row.said), owed: owedOf(row) };
}

/** The open questions: at most one of each kind for a factory. */
export const CodeAsked = factoryPlugin.table("code-asked", {
	version: 1,
	columns: {
		question: str(),
		factory: FactoryId,
		/** Where the values are new: the repository with the factory's code, or a new version of the plugin. */
		about: str<CodeAbout>(),
		/** The changes to the new values, as `changesOut`. */
		changes: json(Texts, { version: 1 }),
		/** In whose name it is asked and answered, and where. */
		person: PersonId,
		workspace: WorkspaceId,
		/** The repository and its commit; `""` for a new version of the plugin. */
		repository: str(),
		url: str(),
		/** Its card; `""`: not made yet. */
		request: str<RequestId>(),
	},
	key: ["question"],
	indexes: { by_factory: ["factory", "question"] },
});

/** An open question (see `CodeAsked`). */
export type CodeAskedLine = RowOf<ColumnsOf<typeof CodeAsked>>;

/** The shipped text of each loop as a factory last knew it: what tells that a new version changed one. */
export const ShippedTexts = factoryPlugin.table("shipped-texts", {
	version: 1,
	columns: { factory: FactoryId, loop: str(), text: str() },
	key: ["factory", "loop"],
});

const Failed = obj({ kind: lit("failed"), text: str(), retry: bool() });
/** `over`: the pull request proposed last, once it is merged or closed; `""`: it is still open, or none. */
const Over = { over: str() };
const Seen = { head: str(), url: str(), isPublic: bool(), ...Over };

const LookedShape = union([
	Failed,
	/** Its files are no factory's code; nothing was taken over. */
	obj({ kind: lit("wrong"), ...Seen, problems: Texts }),
	obj({ kind: lit("empty"), ...Seen }),
	/** `asked`: the changes it is asked about, as `changesOut`. */
	obj({ kind: lit("read"), ...Seen, there: str(), asked: Texts, cannot: arr(Cannot) }),
]);

/** What a look came to. */
export type Looked = Static<typeof LookedShape>;

/** One look at the repository, with what it changes here. */
export const CodeLook = factoryPlugin.job("code-look", {
	version: 1,
	args: obj({ factory: FactoryId, look: str() }),
	result: LookedShape,
	persist: { resume: "rerun" },
});

/** One pull request with what was changed here. */
export const CodePropose = factoryPlugin.job("code-propose", {
	version: 1,
	args: obj({ factory: FactoryId, repository: str(), branch: str() }),
	result: union([Failed, obj({ kind: lit("opened"), url: str() })]),
	persist: { resume: "rerun" },
});

/**
 * One question from its card to what its answer does. `took`: what was taken over, `null`: nobody answered; `failed`: the
 * values (`keyOf`) that were to be taken but could not be made, `problems`: why.
 */
export const CodeAsk = factoryPlugin.job("code-ask", {
	version: 1,
	args: obj({ question: str() }),
	result: obj({ took: union([Texts, nul()]), problems: Texts, failed: Texts }),
	persist: { resume: "rerun" },
});

/** Takes a card back. */
export const CodeUnask = factoryPlugin.job("code-unask", {
	version: 1,
	args: obj({ request: str<RequestId>(), person: PersonId }),
	result: obj({}),
	persist: { resume: "rerun" },
});
