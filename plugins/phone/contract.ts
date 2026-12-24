// What an admin sets for the whole Pi (`souliane.phone.server`, one in Pi), what each person sets for themself
// (`MyPhone`), and what their pages say while they are there (`PageHere`).

import { bool, invalid, method, obj, PersonId, Server, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { phonePlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The server messages go through. Pi's server calls its address, so only an admin of Pi sets it. */
export const PhoneServerKind = phonePlugin.thing("server", {
	version: 1,
	seed: { name: "Phone messages", input: {} },
	input: obj({}),
	state: {
		/** `address`: `""`, none, so nothing is sent. Nobody gets to see the token again. */
		sender: obj({ address: str(), hasToken: bool() }),
	},
	methods: {
		/** Forgets the token: it was meant for the old one. */
		setAddress: method(obj({ address: str({ max: 300 }) })),
		setToken: method(obj({ token: str({ max: 500 }) })),
	},
	ticks: {
		configure: {
			label: messages.message("tickConfigure"),
			for: "people",
			gives: ["sender", "setAddress", "setToken"],
		},
	},
});

/** The form of a topic, as ntfy takes it; `""`: none, so nothing is sent. */
export const TOPIC_FORM = "^[A-Za-z0-9_-]{0,64}$";

/** The signed-in person's own phone: nobody else reads or changes it, an admin neither. */
export const MyPhone = phonePlugin.remote("mine", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	/** `failure`: why the last message didn't go out, in a sentence; `""`: it did. */
	state: { mine: obj({ topic: str(), hasServer: bool(), failure: str() }) },
	methods: {
		setTopic: method(obj({ topic: str({ pattern: TOPIC_FORM }) })),
		/** Sends one message now; refused with why it didn't go out. */
		test: method(),
	},
});

/** A page of the person's saying that they are there. Nobody reads it: it only keeps their phone quiet. */
export const PageHere = phonePlugin.remote("here", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	/** `inbox`: the page shows the Inbox, or did until now, so what waits there is seen. */
	methods: { here: method(obj({ inbox: bool() })) },
});

/** The Inbox's piece of the coding app's address. */
export const INBOX = "~inbox";

/** This machine itself: only what goes there may go unencrypted. */
const HERE: readonly string[] = ["localhost", "127.0.0.1", "[::1]"];

/**
 * `written` as the address of an ntfy server, without what may follow a name; `undefined`: it is none. The token and the
 * topics go there with each message, so it has to be https. `""` stays: none.
 */
export function serverIn(written: string): string | undefined {
	if (written === "") return "";
	const url = URL.parse(/^[a-z]+:\/\//i.test(written) ? written : `https://${written}`);
	const isSafe = url?.protocol === "https:" || (url?.protocol === "http:" && HERE.includes(url.hostname));
	return url !== null && isSafe && url.href === `${url.origin}/` ? url.origin : undefined;
}

/** Whether `written` can stand in a header as an access token. */
export function isAToken(written: string): boolean {
	return /^[\x21-\x7e]{1,500}$/.test(written);
}

/** A refusal a person reads. */
export function refusal(text: "noAddress" | "noToken" | "notReady") {
	return invalid("args", `souliane.phone: ${text}`, { message: messages.message(text) });
}
