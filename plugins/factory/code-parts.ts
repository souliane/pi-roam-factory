// What the files of the code store share: its tables, its beat, and the way to the machine and the engine.

import type { PiRoamPrincipal, StoreSelf } from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { Pulse } from "../shared/pulse.ts";
import { CodeAsked, CodeSources, ShippedTexts } from "./code-tables.ts";
import { EngineInUse, type Reach } from "./engine-call.ts";
import { FactoryStore } from "./own.server.ts";

export type CodeParts = ReturnType<typeof openCodeParts>;

/** The parts of the store that `self` serves. */
export function openCodeParts(self: StoreSelf<PiRoamPrincipal>) {
	const runtime = self.registry(ServerRuntime);
	const machines = self.registry(MachineConnections);
	const engine = self.registry(EngineInUse);
	const reach: Reach = { host: () => runtime.value.host, keep: () => machines.value, engine: () => engine.value };
	return {
		self,
		reach,
		factories: self.get(FactoryStore, {}),
		sources: self.table(CodeSources),
		asked: self.table(CodeAsked),
		shippedTexts: self.table(ShippedTexts),
		pulse: new Pulse(),
	};
}

/** Every row of `rows`. */
export async function all<T>(rows: AsyncIterable<T>): Promise<T[]> {
	const list: T[] = [];
	for await (const row of rows) list.push(row);
	return list;
}
