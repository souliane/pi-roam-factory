// A new version of the plugin may bring another text for a loop. Who has the shipped one gets it by itself; who wrote
// their own keeps it and is asked, as when a repository changed it.

import { type Context, eq, type Implementation, query } from "@earendil-works/pi-roam/v1";
import { sameText } from "./code.ts";
import type { Change } from "./code-change.ts";
import { all, type CodeParts } from "./code-parts.ts";
import { type Asking, askAbout, askedOf } from "./code-questions.ts";
import type { CodeStore } from "./code-store.server.ts";
import { changesIn, changesOut } from "./code-stored.ts";
import { ShippedTexts } from "./code-tables.ts";
import { type FactoryId, LOOPS } from "./contract.ts";

/** Compares the texts that are shipped now with those a factory last knew; the first time it only learns them. */
export function shippedNow(parts: CodeParts, jobs: Asking): Implementation<typeof CodeStore>["shippedNow"] {
	const { self, shippedTexts } = parts;
	return async ({ factory, texts }, ctx) => {
		const known = await knownTexts(parts, factory, ctx);
		const news = LOOPS.flatMap((loop) => {
			const [before, after] = [known.get(loop), texts[loop]];
			return after === undefined || before === after ? [] : [{ loop, before, after }];
		});
		if (news.length === 0) return null;
		const own = await ownTexts(parts, factory, ctx);
		await self.tx(async (tx) => {
			for (const { loop, after: text } of news) tx.put(shippedTexts, { factory, loop, text });
			if (own === null) return;
			const { texts: mine, ...whose } = own;
			const isOpen = (await askedOf(parts, tx, factory))
				.filter(({ about }) => about === "shipped")
				.flatMap(({ changes }) => changesIn(changes));
			const asked = LOOPS.flatMap((loop): Change[] => {
				const [from, now] = [mine.get(loop), texts[loop]];
				const isNews = news.some((each) => each.loop === loop && each.before !== undefined);
				const wasAsked = isOpen.some((change) => change.kind === "loop" && change.loop === loop);
				if (from === undefined || now === undefined || sameText(from, now) || !(isNews || wasAsked)) return [];
				return [{ kind: "loop", loop, field: "text", from, to: null }];
			});
			const changes = changesOut(asked);
			await askAbout(parts, jobs, tx, { factory, about: "shipped", changes, ...whose, repository: "", url: "" });
		}, ctx);
		return null;
	};
}

/** The texts a factory last knew, by loop. */
function knownTexts({ self, shippedTexts }: CodeParts, factory: FactoryId, ctx: Context) {
	const mine = query(ShippedTexts).where((row) => eq(row.factory, factory));
	return self.tx(
		async (tx) => new Map((await all(tx.rows(shippedTexts, mine))).map(({ loop, text }) => [loop, text])),
		ctx,
	);
}

/** The loops with a person's own text, and in whose name they are asked; `null`: the factory is gone. */
async function ownTexts({ factories: store }: CodeParts, factory: FactoryId, ctx: Context) {
	const whose = await store.whose({ factory }, ctx);
	if (whose === null) return null;
	const { items } = await store.loops.of.page({ factory }, LOOPS.length, ctx);
	return { ...whose, texts: new Map(items.flatMap((each) => (each.shipped ? [] : [[each.loop, each.instruction]]))) };
}
