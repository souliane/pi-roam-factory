// What gh prints of an answer: the log of a job as it is, all else as JSON.

import type { Ran } from "../../engine/run.ts";

/** gh refuses a text with colours in it, as nearly every log has them, unless it is told not to. */
export function asGhGivesIt(answer: unknown, args: readonly string[]): Ran {
	if (!args.some((each) => each.endsWith("/logs"))) return asJson(answer);
	const text = String(answer);
	if (!text.includes("\u001b") || args.includes("--allow-escape-sequences"))
		return { code: 0, stdout: text, stderr: "" };
	const stderr = "the response contains terminal escape sequences; pass --allow-escape-sequences to output it anyway";
	return { code: 1, stdout: "", stderr };
}

/** Where GitHub refused a part, gh prints what it answered all the same, and fails. */
function asJson(answer: unknown): Ran {
	const stdout = JSON.stringify(answer);
	const isInPart = typeof answer === "object" && answer !== null && "errors" in answer;
	return isInPart ? { code: 1, stdout, stderr: "gh: Resource not accessible" } : { code: 0, stdout, stderr: "" };
}
