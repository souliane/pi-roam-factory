// The readings behind the line (`Readings`): the machine's room and the AI allowance, read again every minute for as long
// as somebody looks. They are kept in memory only: a reading is worth nothing after a restart, and storing one each minute
// would only fill the store and its backups.

import {
	type Ctx,
	epochNow,
	type FacetHost,
	nul,
	type PiRoamPrincipal,
	reportError,
	sleep,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	MachineConnections,
	type MachineHost,
	type MachineKeep,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { readAllowance } from "./allowance.ts";
import { Allowance, Room, type StatusId } from "./contract.ts";
import { statusPlugin } from "./plugin.ts";
import { figuresFrom, roomAfter } from "./room.ts";

type Own = Ctx<PiRoamPrincipal>;

/** How often the machine and the allowance are read. */
const LOOK_MS = 60_000;

/** The readings; `null`: there is nothing to read, or it wasn't read yet. */
export const Readings = statusPlugin.local("readings", {
	version: 1,
	// Without a parameter it would begin with the server, before the machine is there, and go on with nobody looking.
	params: { line: str<StatusId>() },
	members: { room: union([Room, nul()]), allowance: union([Allowance, nul()]) },
});

export function serveReadings(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Readings, (_params, self) => {
		const machines = self.registry(MachineConnections);
		const room = self.writable<Room | null>(null);
		const allowance = self.writable<Allowance | null>(null);

		const look = async (ctx: Own) => {
			const machine = await piMachine(machines.value, ctx);
			const figures = machine === undefined ? undefined : await figuresFrom(machine, ctx);
			room.set(roomAfter(room.value, figures, epochNow()));
			allowance.set(machine === undefined ? allowance.value : await readAllowance(machine, epochNow(), ctx));
		};
		self.onLive(async (ctx) => {
			while (true) {
				try {
					await look(ctx);
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					reportError("souliane.status: the machine could not be read", error, ctx);
					room.set(roomAfter(room.value, undefined, epochNow()));
				}
				await sleep(LOOK_MS, ctx);
			}
		});
		return {
			room: self.derive([room], ([now]) => now),
			allowance: self.derive([allowance], ([now]) => now),
		};
	});
}

/** The machine Pi runs on, as the server reaches it; `undefined`: it isn't there yet. */
async function piMachine(keep: MachineKeep, ctx: Own): Promise<MachineHost | undefined> {
	const things = await ctx.get(Things, {});
	const { thing } = await ctx.get(OneThing, { kind: ThisDevice.name });
	return thing.value === "" ? undefined : reachMachine(things, keep, await things.pi({}, ctx), thing.value, ctx);
}
