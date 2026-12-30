// A piece of work, the settings and a changed file as they are when nothing happened yet: a test says what is different.
import type { Item, Settings } from "../../engine/shapes.ts";
import type { ChangedFile } from "../../engine/weakened.ts";

export function changed(name: string, patch: string | null = null, change: Partial<ChangedFile> = {}): ChangedFile {
	return { name, status: "modified", previousName: null, changes: 1, patch, ...change };
}

export const ITEM: Item = {
	key: "acme/shop#7",
	kind: "issue",
	number: 7,
	title: "Add a gift card",
	url: null,
	state: "found",
	head: null,
	branch: null,
	tries: 0,
	rounds: 0,
	repairs: 0,
	newestWord: "",
	lacksRepair: false,
	resumedAt: null,
	shown: null,
	askedAt: null,
	outdated: false,
	since: "2026-12-22T10:00:00Z",
	note: "",
	whyAside: null,
	secondTries: 0,
	asideAt: null,
	conflictAt: null,
	conflictRepairs: 0,
	broughtUpFrom: null,
	alsoAsked: null,
	weakened: [],
	visible: [],
	sensitive: [],
	asks: [],
	passedHead: null,
	found: [],
	taught: [],
	rule: null,
	secret: null,
	setupFails: null,
	told: null,
	wishes: [],
	sentBack: null,
	forPerson: null,
	isByOutsider: false,
	repairedHead: null,
	redAtRepair: false,
	unsent: null,
	sent: null,
	leftovers: null,
};

export const SETTINGS: Settings = {
	merge: "ask",
	label: "factory",
	tries: 2,
	picturesOnGitHub: true,
	keepDays: 3,
	privateWords: [],
};

/** `.factory/look-twice` on the default branch of a played GitHub, whose newest commit is `at`. */
export function nameForASecondLook(
	{ rest }: { readonly rest: Record<string, unknown> },
	content: string | Buffer,
	at = "a".repeat(40),
): void {
	const size = Buffer.byteLength(content);
	rest[`contents/.factory?ref=${at}`] = [
		{ name: "setup", type: "file", size: 10, sha: "setup" },
		{ name: "look-twice", type: "file", size, sha: "look-twice" },
	];
	rest["git/blobs/look-twice"] = { content: Buffer.from(content).toString("base64") };
}
