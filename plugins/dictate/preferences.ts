// What a person chose about reading aloud, kept per person and the same on all their pages.

import { bool, nullable, num } from "@earendil-works/pi-roam/v1";
import { LanguageId, SPEED, VoiceId } from "./contract.ts";
import { dictatePlugin } from "./plugin.ts";

/** Whether answers are read aloud: off until the person's first tap. */
export const ReadAloud = dictatePlugin.preference<boolean>("read-aloud", {
	version: 1,
	schema: bool(),
	default: false,
});

/** Whether the reading button shows at all; without it nothing is read. */
export const ShowReading = dictatePlugin.preference<boolean>("show-reading", {
	version: 1,
	schema: bool(),
	default: true,
});

/** The voice; `null`: the speech service's own. */
export const ReadingVoice = dictatePlugin.preference<string | null>("reading-voice", {
	version: 1,
	schema: nullable(VoiceId),
	default: null,
});

/** The language the voice reads in; `null`: the speech service's own. */
export const ReadingLanguage = dictatePlugin.preference<string | null>("reading-language", {
	version: 1,
	schema: nullable(LanguageId),
	default: null,
});

/** How fast, 1 the voice's normal speed. */
export const ReadingSpeed = dictatePlugin.preference<number>("reading-speed", {
	version: 1,
	schema: num(SPEED),
	default: 1,
});

export const PREFERENCES = [ReadAloud, ShowReading, ReadingVoice, ReadingLanguage, ReadingSpeed] as const;
