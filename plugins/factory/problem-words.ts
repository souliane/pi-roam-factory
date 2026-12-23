// What is wrong in a file of a factory's code, in words: the file, the line, the value, and what to write there.

import type { Wanted } from "./check-shape.ts";
import type { Problem, Refused } from "./code-read.ts";
import type { TextsIn } from "./messages.ts";

const PLAIN = {
	unknown: "faultUnknown",
	private: "faultPrivate",
	"no-text": "faultNoText",
	unused: "faultUnused",
	"no-zone": "faultNoZone",
	twice: "faultTwice",
} as const;

/** The words of a problem. */
export function problemWords({ file, line, where, what }: Problem, { t }: TextsIn): string {
	const words = whatWords(what, t);
	return line === null || where === "" ? t("faultIn", file, words) : t("faultAt", file, line, where, words);
}

function whatWords(what: Problem["what"], t: TextsIn["t"]): string {
	if (what.kind === "wrong") return wantedWords(what.wanted, t);
	return what.kind === "missing" ? t("faultMissing", what.field) : t(PLAIN[what.kind]);
}

const FORMS = { form: "faultForm", "yes-or-no": "faultYesNo", fields: "faultFields" } as const;
const SIZES = { number: "faultNumber", text: "faultText", list: "faultList" } as const;

function wantedWords(wanted: Wanted, t: TextsIn["t"]): string {
	switch (wanted.is) {
		case "number":
		case "text":
		case "list":
			return t(SIZES[wanted.is], wanted.min, wanted.max);
		case "one":
			return t("faultOne", wanted.values.join(", "));
		default:
			return t(FORMS[wanted.is]);
	}
}

const REFUSED = {
	"no-factory-file": "fileNoFactory",
	"no-json": "fileNoJson",
	"other-file": "fileOther",
	newer: "fileNewer",
} as const;

/** Why files are no factory's code. */
export function refusalWords({ refused, line }: Refused, { t }: TextsIn): string {
	return refused === "no-json" && line !== undefined ? t("fileNoJsonAt", line) : t(REFUSED[refused]);
}
