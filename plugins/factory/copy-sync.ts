// What a page sees of the copy a factory keeps of its settings, and of the one it found in its folder when it was made.

import { EpochMs, method, nul, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";

/** The copy a factory keeps. */
export const SettingsCopy = obj({
	/** When its own was written last; `null`: not yet. */
	writtenAt: union([EpochMs, nul()]),
	/** Why its own could not be written; `null`: it was. */
	failure: union([str(), nul()]),
});

/** The copy a factory keeps (see `SettingsCopy`). */
export type SettingsCopy = Static<typeof SettingsCopy>;

/** The settings of a factory that was in the folder before, as `codeOut`. */
export const FromBefore = obj({ code: str(), at: EpochMs });

/** The settings from before (see `FromBefore`). */
export type FromBefore = Static<typeof FromBefore>;

/** The state a factory has for it. */
export const copyState = {
	copy: SettingsCopy,
	/** Until a person took or left them; `null`: none. Another factory's, private words and all: for who may configure. */
	before: union([FromBefore, nul()]),
};

/** The method a factory has for it. */
export const copyMethods = {
	/** Speaks of the settings from before no more. Their files stay. */
	leaveBefore: method(),
};
