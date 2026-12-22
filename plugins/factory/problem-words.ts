// What is wrong in a file of a factory's code, in words: the file, the line, the value, and what to write there.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Wanted } from "./check-shape.ts";
import type { Problem } from "./code-read.ts";
import { messages } from "./messages.ts";

const PLAIN = {
	unknown: "faultUnknown",
	"no-text": "faultNoText",
	unused: "faultUnused",
	"no-zone": "faultNoZone",
	twice: "faultTwice",
} as const;

/** The words of a problem, for the reader. */
export function useProblemWords(): (problem: Problem) => string {
	const { t } = useMessages(messages);
	const wantedWords = (wanted: Wanted): string => {
		switch (wanted.is) {
			case "number":
				return t("faultNumber", wanted.min, wanted.max);
			case "text":
				return t("faultText", wanted.min, wanted.max);
			case "list":
				return t("faultList", wanted.min, wanted.max);
			case "one":
				return t("faultOne", wanted.values.join(", "));
			case "form":
				return t("faultForm");
			case "yes-or-no":
				return t("faultYesNo");
			case "fields":
				return t("faultFields");
		}
	};
	const whatWords = (what: Problem["what"]): string => {
		if (what.kind === "wrong") return wantedWords(what.wanted);
		return what.kind === "missing" ? t("faultMissing", what.field) : t(PLAIN[what.kind]);
	};
	return ({ file, line, where, what }) =>
		line === null || where === ""
			? t("faultIn", file, whatWords(what))
			: t("faultAt", file, line, where, whatWords(what));
}
