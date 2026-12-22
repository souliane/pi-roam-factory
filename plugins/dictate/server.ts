// The plugin on the server: a signed-in person's object (the sockets' addresses, which of their pages reads aloud, the
// voices), the sockets' bridge to the speech service, and their preferences' declarations.

import { allow, type Ctx, constant, defineFacet, deny, forbidden } from "@earendil-works/pi-roam/v1";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { serveBridge } from "./bridge.ts";
import { personIn } from "./caller.ts";
import { DictationService, LISTEN_PATH, SPEAK_PATH } from "./contract.ts";
import { PREFERENCES } from "./preferences.ts";
import { sampleSpoken, voicesOffered } from "./speech.ts";

export default defineFacet((host, self) => {
	self.contribute(Preferences, PREFERENCES);
	host.serve(
		DictationService,
		(_params, _principal, _admitted, self) => {
			const signIns = self.get(SignIns, {});
			const reader = self.writable<string | null>(null);
			/** Samples of this person's being spoken: the service is shared, so one at a time. */
			let sampling = false;
			const addressOf = async (path: string, ctx: Ctx) => {
				// The calling sign-in: one object serves every sign-in of a person.
				const signIn = personIn(ctx)?.signIn;
				if (signIn === undefined) throw forbidden("souliane.dictate: speech needs a person's sign-in");
				return signIns.urlToken({ signIn, path }, ctx);
			};
			return {
				reader: self.derive([reader], ([page]) => page),
				address: (_input, ctx) => addressOf(LISTEN_PATH, ctx),
				speakAddress: ({ session }, ctx) => addressOf(`${SPEAK_PATH}/${session}`, ctx),
				readHere: async ({ page }) => {
					reader.set(page);
					return null;
				},
				voices: () => voicesOffered(),
				sample: async (manner) => {
					if (sampling) return null;
					sampling = true;
					try {
						const wav = await sampleSpoken(manner);
						return wav === null ? null : { wav };
					} finally {
						sampling = false;
					}
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({}) : deny("souliane.dictate: a signed-in person's only")),
		},
	);
	serveBridge(host);
});
