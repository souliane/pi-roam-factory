// The questions that version 1 of the table kept open in today's code, with all that was in them; none was taken back.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
	arr,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	method,
	obj,
	query,
	unknown,
} from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { onStore } from "../../shared/test/on-store.ts";
import type { Asked } from "../own.ts";
import { inboxPlugin } from "../plugin.ts";
import { FirstQuestions, Questions, questionOf } from "../tables.ts";

// The store's own name: so its table is the plugin's.
const Store = inboxPlugin.local("store", {
	version: 1,
	params: {},
	members: { write: method(), read: method(obj({}), arr(unknown())) },
});

const conversation = ids.conversation("1");
const asked: Asked = {
	request: "r1" as Asked["request"],
	conversation,
	after: 4,
	question: "DB?",
	choices: ["SQLite"],
};
const session = ids.session("s1");
const chat = { text: "SQLite", at: ids.epochMs(2), conversation };

const old = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const questions = self.table(FirstQuestions);
		return {
			write: (ctx) =>
				self.tx(async (tx) => {
					tx.put(questions, { request: asked.request, session, open: false, asked, chat });
					return null;
				}, ctx),
			read: async () => [],
		};
	});
});

const now = defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const questions = self.table(Questions);
		return {
			write: async () => null,
			read: (_args, ctx) =>
				self.tx(async (tx) => (await tx.page(questions, query(Questions), 10)).items.map(questionOf), ctx),
		};
	});
});

it("opens what version 1 stored", async () => {
	const folder = mkdtempSync(join(tmpdir(), "inbox-store-"));
	try {
		const path = join(folder, "store.db");
		await onStore(path, old, async (host) => (await host.get(Store, {}, context)).write(context));
		const rows = await onStore(path, now, async (host) => (await host.get(Store, {}, context)).read({}, context));
		assert.deepEqual(rows, [{ session, asked, chat, back: null }]);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
