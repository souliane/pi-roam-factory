// The card about a repository whose setup fails. The Inbox shows its first paragraph alone while it is folded: so the
// cause stands there, and before it that this was tried again.

import type { EpochMs } from "@earendil-works/pi-roam/v1";

/** The choices, the recommended one first. */
export const REPAIR = "Let an agent repair it";
export const AGAIN = "Try again";
export const WITHOUT = "Start without it";

/** How a setup failed. */
export type Failed = {
	/** The one line that says it best. */
	readonly cause: string;
	/** The commit of the default branch at that time; `""`: not known. */
	readonly base: string;
	/** All that is told of it. */
	readonly why: string;
};

/** The failure before this one, if there was one. */
export type Before = Pick<Failed, "cause" | "base"> & { readonly at: EpochMs };

export function setupCard(repository: string, now: Failed & { readonly at: EpochMs }, before: Before | undefined) {
	return {
		title: `The setup of ${repository} fails`,
		text: [
			`${before === undefined ? "" : `${triedAgain(now, before)} `}${repository}: ${now.cause}`,
			`Its .factory/setup runs before each session and failed, so nothing starts there.${sameState(now, before)}`,
			now.why,
			`“${REPAIR}” starts one agent without the setup; its pull request goes the usual way, the rest waits for it. ` +
				`“${AGAIN}” helps once something was put right, in the repository or on the machine. ` +
				`“${WITHOUT}” lets all agents work without it.`,
		].join("\n\n"),
		choices: [REPAIR, AGAIN, WITHOUT],
	};
}

function triedAgain({ at, cause }: Pick<Before, "at" | "cause">, before: Before): string {
	return `Tried again at ${clock(at)}: ${cause === before.cause ? "the same error" : "another error now"}.`;
}

function sameState({ base }: Pick<Failed, "base">, before: Before | undefined): string {
	if (before === undefined || base === "" || before.base === "") return "";
	return base === before.base
		? " Nothing had changed in the repository since the try before."
		: " The repository had changed since the try before.";
}

/** The machine's own time, with its zone: the text is written before anybody reads it. */
function clock(at: EpochMs): string {
	const parts = { hour: "2-digit", minute: "2-digit", timeZoneName: "short" } as const;
	return new Intl.DateTimeFormat("en-GB", parts).format(new Date(at));
}

const SAID = "What it said:";

/** What of such a ticket isn't the factory's own words: what the setup printed. */
export function printedIn(ticket: string): string {
	return ticket.slice(ticket.indexOf(SAID) + SAID.length);
}

/** The ticket an agent repairs the setup by. */
export function repairTicket(repository: string, { why }: Pick<Failed, "why">) {
	return {
		title: `Repair .factory/setup of ${repository}`,
		text: [
			`\`.factory/setup\` prepares a fresh worktree of ${repository} before an agent starts in it. It fails, so no agent ` +
				"can start there. Find out why, and repair it.",
			"It is done when the script ends with 0 in a fresh worktree, and once more when it runs there a second time. " +
				"Show both runs. Take out no check only to get it through.",
			"If the cause is on the machine and not in the repository, don't work around it: say what a person has to do there.",
			`${SAID}\n\n${why}`,
		].join("\n\n"),
	};
}
