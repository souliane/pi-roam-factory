// The plugin on the server: the store, and over it what an admin sets, each person their own phone and what their pages
// say.

import { allow, constant, defineFacet, deny, invalid, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { isAToken, MyPhone, PageHere, PhoneServerKind, refusal, serverIn } from "./contract.ts";
import { PhoneStore, serveStore } from "./store.ts";

export default defineFacet((host) => {
	serveStore(host);
	thingServer(host, PhoneServerKind, {
		implement: ({ thing, self }) => {
			const store = self.get(PhoneStore, {});
			return {
				sender: () => store.sender,
				setAddress: async ({ address }, ctx) => {
					const server = serverIn(address);
					if (server === undefined) throw refusal("noAddress");
					return store.setSender({ thing, address: server, token: "" }, ctx);
				},
				setToken: async ({ token }, ctx) => {
					if (!isAToken(token)) throw refusal("noToken");
					return store.setSender({ thing, address: store.sender.value.address, token }, ctx);
				},
			};
		},
	});
	host.serve(
		MyPhone,
		(_params, _principal, { person }, self) => {
			const store = self.get(PhoneStore, {});
			const row = self.liveQuery(store.phones.of, { person }, { first: 1 });
			const mine = self.derive([row, store.sender], ([{ rows }, { address }]) => {
				const { topic, failure } = rows[0] ?? { topic: "", failure: "" };
				// Without a server nothing is sent, so nothing fails any more.
				return { topic, failure: address === "" ? "" : failure, hasServer: address !== "" };
			});
			return {
				mine,
				setTopic: ({ topic }, ctx) => store.setTopic({ person, topic }, ctx),
				test: async (ctx) => {
					if (!mine.value.hasServer || mine.value.topic === "") throw refusal("notReady");
					const failure = await store.test({ person }, ctx);
					if (failure !== "") throw invalid("args", `souliane.phone: ${failure}`, { message: failure });
					return null;
				},
			};
		},
		{ admit },
	);
	host.serve(
		PageHere,
		(_params, _principal, { person }, self) => {
			const store = self.get(PhoneStore, {});
			return { here: ({ inbox }, ctx) => store.here({ person, inbox }, ctx) };
		},
		{ admit },
	);
});

const NOT_A_PERSON = deny("souliane.phone: only a person has a phone");

/** Each person their own, and nobody else's. */
function admit(_params: unknown, principal: PiRoamPrincipal) {
	return constant(principal.kind === "person" ? allow({ person: principal.person }) : NOT_A_PERSON);
}
