// What is wrong in a file of a factory's code, in words: the file, the value, and what to write there.

import type { Problem, Refused } from "./code-read.ts";
import type { TextsIn } from "./messages.ts";

const PLAIN = {
	private: "faultPrivate",
	"no-text": "faultNoText",
	unused: "faultUnused",
	"no-zone": "faultNoZone",
	twice: "faultTwice",
	form: "faultForm",
} as const;

/** The words of a problem. */
export function problemWords({ file, where, what }: Problem, { t }: TextsIn): string {
	return t(
		"faultIn",
		[file, where].filter(Boolean).join(", "),
		what.kind === "said" ? what.said : t(PLAIN[what.kind]),
	);
}

const REFUSED = {
	"no-factory-file": "fileNoFactory",
	"no-json": "fileNoJson",
	"other-file": "fileOther",
	newer: "fileNewer",
} as const;

/** Why files are no factory's code. */
export function refusalWords({ refused, why = "" }: Refused, { t }: TextsIn): string {
	return [t(REFUSED[refused]), why].filter(Boolean).join(" ");
}
