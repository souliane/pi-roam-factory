// The review of a change by somebody without write access. Nothing of it may be run, and nothing it says may lead the
// agent to a file that isn't part of it: so this session gets no shell, no script and no file tool, only what is here.
// `look` shows the change and the files around it, confined on the server (`look-at-change.ts`).

import { editor, int, method, nul, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { factoryPlugin } from "./plugin.ts";
import { StrangersReport } from "./reports.ts";

/** Where a long text goes on: hand it back as it is. */
const Position = obj({ byte: int({ min: 0 }), line: int({ min: 1 }) });

/** What to look at. */
export const Look = obj({
	/** A file or folder of the change's worktree, as the change names it; `.`: the worktree itself. Left out: the change. */
	path: opt(str({ min: 1, max: 4000 })),
	from: opt(Position),
});

/** What to look at (see `Look`). */
export type Look = Static<typeof Look>;

/**
 * The most one look answers, in bytes of its JSON, and what its tool lets through: Pi cuts a longer answer without the
 * server knowing, which would take for shown what no agent got.
 */
export const LOOK_BYTES = 40_000;
export const LOOK_LIMITS = { maxBytes: LOOK_BYTES + 10_000, maxLines: 2000 } as const;

/** What was seen: a file's lines with their numbers, or a folder's names; `next`: where it goes on. */
export const Seen = obj({ text: str(), next: union([Position, nul()]) });

/** What was seen (see `Seen`). */
export type Seen = Static<typeof Seen>;

/** In the session that reviews a stranger's change: shows it, and takes the verdict. */
export const StrangerReviewKind = factoryPlugin.thing("stranger-review", {
	version: 3,
	input: obj({}),
	methods: { look: method(Look, Seen), handIn: method(StrangersReport) },
	ticks: {
		report: { label: messages.message("tickReport"), for: "agents", gives: ["look", "handIn"], atLeast: editor },
	},
});
