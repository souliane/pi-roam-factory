// A review's report on the server, where no worker and no agent can go round the rule (`engine/pass.ts`). The refusal says
// what is missing, so the agent goes on.

import { forbidden, invalid } from "@earendil-works/pi-roam/v1";
import { type Judged, type Lack, lackOf, lackOfSecond } from "./engine/pass.ts";
import type { ReviewReport } from "./reports.ts";

const MISSING: Readonly<Record<Lack["what"], (about: Lack["about"]) => string>> = {
	"a finding that blocks": () => "a verdict of `changes` needs a finding that is `blocking`: say what must change.",
	"the verdict changes": () => "a finding is `blocking`, or `tells` names something: the verdict is `changes`.",
	"what it tells the world": () =>
		"nothing of this change is public yet: say in `tells` what a stranger would learn from it, an empty list for nothing " +
		"(`owner`, `examples`, `weakness`, `unread`).",
	"what was asked for": () => "`asked` is empty: list each thing the issue, the ticket or the description asks for.",
	"something asked for": (about) =>
		`not everything asked for is done (${about.join("; ")}): the verdict is \`changes\`.`,
	"a reason for a weaker check": (about) =>
		`the change weakens its own checks; say in \`weakened\` why that is right for each: ${about.join(", ")}.`,
	"whether less is checked": (about) =>
		`say in \`checks\` for each \`id\` of the facts' \`weakened\` whether less is checked afterwards, and why: ${about.join(", ")}.`,
	"what a test holds": (about) =>
		`these tests pass without the change, too: say in \`guards\` what each holds (${about.join("; ")}).`,
	"the end of the change": () =>
		"you haven't read the whole change: look at it without a `path`, and go on from `next` until that is null.",
	"what can't be shown": (about) =>
		`nobody could read these files, since they are no text (${about.join("; ")}): the verdict is \`changes\`, with a ` +
		"`blocking` finding that a person has to look at them.",
	"a finding only a person can settle": (about) =>
		`what only a person can do on GitHub never blocks: "${about.join('", "')}" is \`for_person\` and not \`blocking\`.`,
	"a look at the pages": () =>
		"people see something of this change: say in `seen` how each page looks before and after, or in `not_seen` why " +
		"there is nothing to see.",
	"a check of the pages": (about) =>
		`run the script \`page_check\` in these pages and name its answers in \`checked\` (${about.join("; ")}), or say in ` +
		"`not_checked` why that isn't possible.",
	"a proof": () =>
		"no test in `proof` fails without the change: run the change's tests on the code without it and list what you " +
		"see. If none fails there, a behaviour asked for has no test, and the verdict is `changes`; or say in " +
		"`no_proof` why no test is possible.",
};

/** Nothing but the reviewer can say it, and nobody replaces a key that they aren't told of. */
function unsaidKeys({ findings }: Pick<Parameters<typeof lackOfSecond>[0], "findings">): string | undefined {
	const bare = findings.filter((each) => each.private === true && each.key_got_out === undefined);
	return bare.length === 0
		? undefined
		: "say in `key_got_out` of each `private` finding whether a key, a password, a token or a sign-in of a real account could " +
				`have been seen by others, so that somebody has to replace it: "${bare.map(({ text }) => text.slice(0, 80)).join('", "')}".`;
}

/** What is missing for `report` to be taken; `undefined`: nothing. */
export function missingIn(report: ReviewReport, change: Judged): string | undefined {
	const lack = lackOf(report, change);
	return lack === null ? unsaidKeys(report) : MISSING[lack.what](lack.about);
}

/** The same for a second look. `weakened`: the ids of what it has to say about. */
export function missingInSecond(...given: Parameters<typeof lackOfSecond>): string | undefined {
	const lack = lackOfSecond(...given);
	return lack === null ? unsaidKeys(given[0]) : MISSING[lack.what](lack.about);
}

/** The refusal of a report that `missing` says is not complete. */
export function incomplete(missing: string) {
	return invalid("args", `The report was not taken: ${missing}`);
}

const NOT_LOOKED = /^[\s\p{Quotation_Mark}]*not\s+looked\b/iu;

/** `text` with what `others` says under a heading of its own; without that where its agent didn't look. */
export function withOthers(text: string, others: string): string {
	const its = text.trimEnd();
	return NOT_LOOKED.test(others) ? its : `${its}\n\n## How others do it\n\n${others.trim()}`;
}

/** The refusal of a pull request that doesn't say how others solve it. */
export function othersMissing() {
	return invalid(
		"args",
		"This was not taken: say in `others` how others do it: the places you opened, what you took and left out, and why; or " +
			'"not looked, since …" in one line.',
	);
}

/** The refusal of a proof for a change nothing of which may be run. */
export function ranOutsiders() {
	return forbidden(
		"The report was not taken: nothing of this change may be run, since someone without write access wrote it. " +
			"Leave `proof` out.",
	);
}
