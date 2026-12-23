// The contract of a factory whose code lives in a repository (`FactoryFile` in `code.ts`): what a page sees of it and
// does with it, and the card that asks where it was changed there and here. Data only.

import {
	arr,
	bool,
	EpochMs,
	editor,
	int,
	method,
	nul,
	obj,
	oneOf,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { factoryPlugin } from "./plugin.ts";
import { RepositoryName } from "./repository-name.ts";

/** The repository with a factory's code, and how the last look at it went. */
export const CodeSource = obj({
	repository: RepositoryName,
	looking: bool(),
	/** `null`: never yet. */
	lookedAt: union([EpochMs, nul()]),
	/** The commit it was last seen at. */
	commit: union([obj({ head: str(), url: str() }), nul()]),
	/** What was taken over from there last, a sentence each. */
	took: arr(str()),
	/** What is wrong in its files, a sentence each: then nothing of it is taken over. */
	problems: arr(str()),
	failure: union([obj({ text: str(), at: EpochMs, retry: bool() }), nul()]),
	/** The code there, and what of it a person answered about (`heard` in `code-three.ts`), as `codeOut`; `""`: none. */
	there: str(),
	said: str(),
	/** The values (`keyOf`) it says that never got here: they aren't changes made here. */
	owed: arr(str()),
	/** How many new things wait for an answer. */
	asking: int(),
	/** What it says that can't be taken here, a sentence each. */
	cannot: arr(str()),
	/** Whether everybody can read it. */
	isPublic: bool(),
	proposing: bool(),
	/** The open pull request with what was changed here; `null`: none. */
	proposed: union([str(), nul()]),
});

/** The repository with a factory's code (see `CodeSource`). */
export type CodeSource = Static<typeof CodeSource>;

/** The state a factory has for it. */
export const codeState = {
	/** `null`: its code lives nowhere else. */
	code: union([CodeSource, nul()]),
};

/** The methods a factory has for it. */
export const codeMethods = {
	/** Asks about what is new in `repository` from now on, in the name of who says so; `null`: no longer. */
	followCode: method(obj({ repository: union([RepositoryName, nul()]) })),
	/** Looks at it now; answers at once. */
	lookAtCode: method(),
	/** Opens a pull request there with what was changed here; answers at once. */
	proposeCode: method(),
};

/** Where new values come from: the repository with the factory's code, or a new version of the plugin. */
export const CodeAbout = oneOf("repository", "shipped");

/** Where new values come from (see `CodeAbout`). */
export type CodeAbout = Static<typeof CodeAbout>;

/** Asks which of the new values count; nothing changes before the answer. */
export const CodeQuestion = factoryPlugin.request("code-question", {
	version: 1,
	input: obj({
		about: CodeAbout,
		/** `owner/name`; `""`: a new version of the plugin. */
		repository: str({ max: 140 }),
		/** The commit; `""`: none. */
		url: str({ max: 2000 }),
		/** Each change (`Change` in `code-change.ts`) as `changesOut`: a page puts it in its reader's words. */
		changes: arr(str(), { min: 1 }),
	}),
	/** The keys (`keyOf`) of the changes to take; none: all stays as it is here. */
	answer: obj({ take: arr(str({ max: 500 }), { max: 2000 }) }),
	answeredBy: { atLeast: editor },
	notice: false,
	lasts: 90 * 86_400_000,
	title: messages.message("codeAsks"),
	describe: ({ about, repository, changes }) =>
		about === "repository" ? `${changes.length} new in ${repository}` : `${changes.length} new with this version`,
	waiting: "Waiting for an answer",
});

/** How pull requests are merged in `repository`: one that steers the agents never merges by itself. */
export function mergeRuleIn(repository: string, merge: "ask" | "by-itself", code: string | null): "ask" | "by-itself" {
	return code?.toLowerCase() === repository.toLowerCase() ? "ask" : merge;
}
