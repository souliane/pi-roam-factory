// The plugin's contract. Data only: every facet imports it.
//
// - `DictationService` (`souliane.dictate.service`), the signed-in person's own: single-use addresses of the two
//   sockets, which of their pages reads aloud, the speech service's voices and a sample of one.
// - `LISTEN_PATH` (`WS`): the person's microphone in (16 kHz mono PCM16LE), the speech service's messages out.
// - `SPEAK_PATH/<session>` (`WS`): sentences of that session's answers in (`Speak`), the speech service's audio out.

import {
	arr,
	bytes,
	lit,
	method,
	nullable,
	num,
	obj,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { dictatePlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The speed a voice may speak at, 1 its normal one. */
export const SPEED = { min: 0.5, max: 2 } as const;

/** A voice's id, as the speech service names it. */
export const VoiceId = str({ pattern: "^[A-Za-z0-9_-]{1,32}$" });

/** A language's tag, as the speech service names it. */
export const LanguageId = str({ pattern: "^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$" });

const MANNER = { voice: nullable(VoiceId), language: nullable(LanguageId), speed: num(SPEED) };

/** How something is said: the voice and the language (`null`: the speech service's own choice) and the speed. */
export const Manner = obj(MANNER);

/** How something is said (see `Manner`). */
export type Manner = Static<typeof Manner>;

/** The longest text the reading socket takes at once. */
export const SPEAK_MAX = 600;

/** What the page asks of the reading socket: a sentence to say, its audio coming under `id`. */
export const Speak = obj({
	type: lit("speak"),
	id: str({ pattern: "^[0-9]{1,9}$" }),
	text: str({ min: 1, max: SPEAK_MAX }),
	...MANNER,
});

/** A voice or a language of an engine. */
const Named = obj({ id: str({ max: 64 }), name: str({ max: 200 }) });

/** The voices one can choose, by engine, each with the languages it speaks; `voice`: the one spoken without a choice. */
export const Voices = obj({
	voice: VoiceId,
	engines: arr(obj({ name: str({ max: 200 }), voices: arr(Named), languages: arr(Named) })),
});

/** The voices one can choose (see `Voices`). */
export type Voices = Static<typeof Voices>;

/** Dictation and reading aloud as a page uses them. */
export const DictationService = dictatePlugin.remote("service", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** The page that reads aloud for the person: the one they used last; `null` before any. */
	state: { reader: nullable(str()) },
	methods: {
		/** A single-use address of the listening socket for the calling person's sign-in. */
		address: method(obj({}), obj({ url: str() })),
		/** The same of the reading socket, for the answers of `session`. */
		speakAddress: method(obj({ session: SessionId }), obj({ url: str() })),
		/** Makes `page` the one that reads aloud. */
		readHere: method(obj({ page: str({ min: 1, max: 64 }) })),
		/** `null`: the speech service doesn't answer. */
		voices: method(obj({}), nullable(Voices)),
		/** A few words spoken as asked, as a WAV file; `null`: the speech service didn't. */
		sample: method(Manner, nullable(obj({ wav: bytes() }))),
	},
});

/** `WS`: the listening socket (reached through a single-use address). */
export const LISTEN_PATH = dictatePlugin.route("listen");

/** `WS`: the reading socket, `<SPEAK_PATH>/<session>` (reached through a single-use address). */
export const SPEAK_PATH = dictatePlugin.route("speak");
