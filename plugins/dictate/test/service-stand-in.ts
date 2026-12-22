// The plugin's server for a page test, answered by the test.
import { allow, constant } from "@earendil-works/pi-roam/v1";
import { type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { DictationService, LISTEN_PATH, SPEAK_PATH, type Voices } from "../contract.ts";

export const VOICES: Voices = {
	voice: "one-A",
	engines: [
		{
			name: "One",
			voices: [
				{ id: "one-A", name: "Ann" },
				{ id: "one-B", name: "Ben" },
			],
			languages: [
				{ id: "en", name: "English" },
				{ id: "de", name: "Deutsch" },
			],
		},
		{ name: "Two", voices: [{ id: "two-C", name: "Cat" }], languages: [{ id: "en", name: "English" }] },
	],
};

/**
 * The plugin's server for a page: `reader`, which page reads, is the test's too; `reachable` false, no speech server;
 * `asked`, how often its voices were asked for.
 */
export function serviceStandIn() {
	const reader = standInValue<string | null>(null);
	const samples: unknown[] = [];
	const control = { reader, samples, reachable: true, asked: 0 };
	const standIn: StandIn = {
		serve: (host) =>
			host.serve(
				DictationService,
				(_params, _principal, _admitted, self) => ({
					reader: reader.watch(self),
					address: async () => ({ url: `${LISTEN_PATH}?token=one` }),
					speakAddress: async ({ session }) => ({ url: `${SPEAK_PATH}/${session}?token=one` }),
					readHere: async ({ page }) => {
						reader.set(page);
						return null;
					},
					voices: async () => {
						control.asked++;
						return control.reachable ? VOICES : null;
					},
					sample: async (manner) => {
						samples.push(manner);
						return control.reachable ? { wav: Uint8Array.of(1, 2, 3) } : null;
					},
				}),
				{ admit: () => constant(allow({})) },
			),
	};
	return Object.assign(control, { standIn });
}
