// How a piece of work is named by who asks about it, and what one waits for. Data only.

import { EpochMs, int, nul, obj, oneOf, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { RepositoryName } from "./repository-name.ts";

/** A piece of work: by its number on GitHub, or by its key where it has none. */
export const WORK_ASKED = {
	repository: RepositoryName,
	number: opt(int({ min: 1 })),
	key: opt(str({ min: 1, max: 300 })),
};

/** A piece of work (see `WORK_ASKED`). */
export const WorkAsked = obj(WORK_ASKED);

export type WorkAsked = Static<typeof WorkAsked>;

/**
 * What a piece of work's session waits for: a free place among the agents, another agent to leave the same work or
 * branch, its loop to be switched on, the machine to have room, a skill it has to read, a person's answer in the session
 * (its own question, not one of `WorkItem.request`), or that somebody lets it go on; `null`: nothing.
 */
export const Waits = union([oneOf("place", "taken", "off", "busy", "setup", "skills", "answer", "hold"), nul()]);

/** Why the whole factory stands still, such as an allowance that is used up, and until when, if that is known. */
export const Pause = obj({ text: str(), until: union([EpochMs, nul()]) });

/** Why the whole factory stands still (see `Pause`). */
export type Pause = Static<typeof Pause>;
