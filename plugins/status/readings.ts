// The readings behind the line (`Readings`): the machine's room and the AI allowance, read again every minute, and at once
// when the settings change, for as long as somebody looks. They are kept in memory only: a reading is worth nothing after a
// restart, and storing one each minute would only fill the store and its backups.

import {
	type Ctx,
	epochNow,
	eq,
	type FacetHost,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	queries,
	query,
	reportError,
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
import { Pulse } from "../shared/pulse.ts";
import { readAllowance } from "./allowance.ts";
import { Allowance, Room, StatusId } from "./contract.ts";
import { statusPlugin } from "./plugin.ts";
import { figuresFrom, roomAfter } from "./room.ts";
import { Settings } from "./tables.ts";

type Own = Ctx<PiRoamPrincipal>;

/** How often the machine and the allowance are read. */
const LOOK_MS = 60_000;

/** What people set. */
export const StatusStore = statusPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** Where the allowance is told; no row: nowhere. */
		allowanceFrom: queries(str(), { of: obj({ line: StatusId }) }),
		readAllowanceFrom: method(obj({ line: StatusId, from: str() })),
	},
});

/** The readings; `null`: there is nothing to read, or it wasn't read yet. */
export const Readings = statusPlugin.local("readings", {
	version: 1,
	params: { line: StatusId },
	members: { room: union([Room, nul()]), allowance: union([Allowance, nul()]) },
});

export function serveReadings(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(StatusStore, (_params, self) => {
		const settings = self.table(Settings);
		return {
			allowanceFrom: self.queries(
				settings,
				{ map: ({ allowanceFrom }) => allowanceFrom },
				{ of: ({ line }) => query(Settings).where((row) => eq(row.line, line)) },
			),
			readAllowanceFrom: ({ line, from }, ctx) =>
				self.tx(async (tx) => {
					tx.put(settings, { line, allowanceFrom: from });
					return null;
				}, ctx),
		};
	});
	host.serve(Readings, ({ line }, self) => {
		const machines = self.registry(MachineConnections);
		const room = self.writable<Room | null>(null);
		const allowance = self.writable<Allowance | null>(null);
		const settings = self.liveQuery(self.get(StatusStore, {}).allowanceFrom.of, { line }, { first: 1 });
		const pulse = new Pulse();
		self.on(settings, () => pulse.beat());

		const look = async (ctx: Own) => {
			const machine = await piMachine(machines.value, ctx);
			const from = settings.value.rows[0] ?? "";
			const figures = machine === undefined ? undefined : await figuresFrom(machine, ctx);
			room.set(roomAfter(room.value, figures, epochNow()));
			allowance.set(from === "" ? null : await allowanceAt(from, machine, ctx));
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
				await pulse.next(LOOK_MS, ctx);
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

async function allowanceAt(from: string, machine: MachineHost | undefined, ctx: Own): Promise<Allowance> {
	if (machine === undefined) return { at: null, problem: "away", logins: [] };
	return readAllowance(machine, from, epochNow(), ctx);
}
