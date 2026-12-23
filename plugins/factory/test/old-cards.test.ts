// The cards that 0.0.2 left open about a part that is gone, on a real server: a stand-in for 0.0.2 notes one, and after
// the update it is taken back, and still says what it was.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	method,
	obj,
	PersonId,
	Request,
	type RequestId,
	str,
	until,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { RequestOutcomeOf, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { owner, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { asPerson } from "../../shared/as-person.ts";
import { copyPlugins } from "../../shared/test/repository.ts";
import { OldQuestion } from "../old-question.ts";
import { factoryPlugin } from "../plugin.ts";

const NOTE = { request: str<RequestId>(), person: PersonId, workspace: WorkspaceId };
const Old = factoryPlugin.local("code-store", { version: 1, params: {}, members: { note: method(obj(NOTE)) } });

/** Stands in the place of `old-cards.ts`: keeps a card as 0.0.2 did, and takes none back. */
const OF_002 = `
import { method, obj, PersonId, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { factoryPlugin } from "./plugin.ts";
import { OldCards } from "./old-cards-now.ts";

const NOTE = { request: str(), person: PersonId, workspace: WorkspaceId };
const Old = factoryPlugin.local("code-store", { version: 1, params: {}, members: { note: method(obj(NOTE)) } });

export function takeOldCardsBack(facet) {
	facet.serve(Old, (_params, self) => {
		const cards = self.table(OldCards);
		const row = { factory: "f1", about: "repository", changes: ["{}"], repository: "acme/factory", url: "" };
		return {
			note: (card, ctx) => self.tx(async (tx) => (tx.put(cards, { ...row, ...card, question: "q1" }), null), ctx),
		};
	});
}
`;

it("takes back a card that nobody can answer any more", async () => {
	const root = mkdtempSync(join(tmpdir(), "old-cards-"));
	const plugins = copyPlugins(join(root, "repository"));
	const here = join(plugins, "plugins", "factory");
	const now = fileURLToPath(new URL("../old-cards.ts", import.meta.url));
	cpSync(now, join(here, "old-cards-now.ts"));
	writeFileSync(join(here, "old-cards.ts"), OF_002);
	let server = await testServer({ plugins: [plugins] }, context);
	try {
		const { person } = await owner(server, context);
		const request = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const workspace = await things.pi({}, ctx);
			const input = { about: "repository" as const, repository: "acme/factory", url: "", changes: ["{}"] };
			const by = { kind: "person", person } as const;
			const asked = { workspace, input, why: "Merge?", by, key: "q1" };
			const card = await raiseAsServer(things, OldQuestion, asked, ctx);
			await (await ctx.get(Old, {})).note({ request: card.request, person, workspace }, ctx);
			return card.request;
		}, context);

		cpSync(now, join(here, "old-cards.ts"));
		server = await server.restart(context);
		const end = await server.host.root(async (ctx) => {
			const { outcome } = await ctx.get(RequestOutcomeOf, { request });
			return until(outcome, ({ kind }) => kind !== "open", within("the end of the card", ctx));
		}, context);
		assert.equal(end.kind, "closed");
		const card = await asPerson(
			server.host,
			(await owner(server, context)).person,
			async (own) => (await own.get(Request, { request })).read!({}, own),
			context,
		);
		assert.equal(card.description, "Settings from acme/factory: this card is from an older version of Factory.");
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
		rmSync(root, { recursive: true, force: true });
	}
});
