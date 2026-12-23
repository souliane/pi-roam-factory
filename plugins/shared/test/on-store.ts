// A host over a store in a file, for the tests that write one with an older version's tables and open it with today's.
import assert from "node:assert/strict";
import {
	BACKGROUND_CONTEXT as context,
	createHost,
	type Facet,
	type Host,
	openStore,
	type PiRoamPrincipal,
	Server,
	sqliteBackend,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";

/** Runs `work` on a host over the store at `path` with `facet` loaded. */
export async function onStore<T>(
	path: string,
	facet: Facet<PiRoamPrincipal>,
	work: (host: Host<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
	const store = await openStore(sqliteBackend(await openNodeSqliteDatabase(path)), context);
	const host = createHost<PiRoamPrincipal>({
		address: Server(),
		principal: { kind: "server" },
		principalKey: callerKey,
		store,
		onError: (error) => assert.fail(error.kind),
	});
	try {
		await host.load([{ name: "test", facet }], context);
		return await work(host);
	} finally {
		await host.close(context);
		await store.close(context);
	}
}
