// The words of a change. What the server writes is the same wherever it stands; a page knows its reader.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { describe, it } from "node:test";
import type { Change } from "../code-change.ts";
import { TEXTS_IN } from "../code-run.ts";
import { changeWords } from "../code-words.ts";

const HOUR = { kind: "every", minutes: 60 } as const;
const MONDAY = { kind: "days", days: ["mon"], at: "07:00", zone: "Europe/Vienna" } as const;
const CHANGE: Change = { kind: "own", name: "Press", field: "when", from: HOUR, to: { ...MONDAY, days: ["mon"] } };
const SAID = "Monday at 7:00 AM (Europe/Vienna)";

/** What a server says of it, whose machine has this time zone and language. */
function saidOn(TZ: string, LC_ALL: string): string {
	const urls = ["../code-run.ts", "../code-words.ts"].map((path) =>
		JSON.stringify(new URL(path, import.meta.url).href),
	);
	const script = `const [{ TEXTS_IN }, { changeWords }] = await Promise.all([import(${urls[0]}), import(${urls[1]})]);
process.stdout.write(changeWords(${JSON.stringify(CHANGE)}, TEXTS_IN).to);`;
	const register = import.meta.resolve("@earendil-works/pi-roam/v1/testing/register");
	return execFileSync(process.execPath, ["--import", register, "--input-type=module", "-e", script], {
		env: { ...process.env, TZ, LC_ALL },
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"],
	});
}

describe("a time in words", () => {
	it("written by the server names its zone, and is the same whatever machine that runs on", () => {
		assert.deepEqual([saidOn("UTC", "C"), saidOn("Europe/Vienna", "de_AT.UTF-8")], [SAID, SAID]);
	});

	it("leaves the zone out only for a reader who is known to be in it", () => {
		const { t } = TEXTS_IN;
		const to = (readerZone?: string) =>
			changeWords(CHANGE, { t, locale: "en", ...(readerZone === undefined ? {} : { readerZone }) }).to;
		assert.deepEqual([to("Europe/Vienna"), to("UTC"), to()], ["Monday at 7:00 AM", SAID, SAID]);
	});
});
