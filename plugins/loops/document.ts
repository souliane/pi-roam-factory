// A run's result as a document: made once, and removed after many newer ones, unless somebody made it theirs.

import { createHash } from "node:crypto";
import { type Ctx, callerKeyOf, type PiRoamPrincipal, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type DocumentId, DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { moveIn } from "../shared/session-end.ts";
import { SAID_MAX } from "./contract.ts";
import type { RunLine } from "./tables.ts";

/** Keeps the run's result as a document where its list is; `undefined`: there is nothing to keep. */
export async function keepResult(
	{ run, workspace, person, result, wish }: RunLine,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Pick<RunLine, "document" | "written"> | undefined> {
	if (result === null || result.nothingNew) return undefined;
	// What came of an answer stands on its card, unless that is too small for it.
	if (wish !== undefined && result.text.trim().length <= SAID_MAX) return undefined;
	const by = { kind: "person", person } as const;
	const name = result.title.slice(0, 200);
	const made = { workspace, name, input: { markdown: result.text }, by, key: run };
	const { thing } = await makeThing(await ctx.get(Things, {}), DocumentKind, made, ctx);
	return { document: thing, written: hashOf(name, result.text) };
}

/** Removes a result's document. One that somebody changed, renamed, moved or removed is no longer ours, and stays. */
export async function dropResult(
	{ workspace, document, written }: Pick<RunLine, "workspace" | "document" | "written">,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const things = await ctx.get(Things, {});
	const asked = { workspace, thing: document, callerKey: callerKeyOf({ kind: "server" }) };
	const there = await things.answerOf(asked, ctx);
	if (there === null || hashOf(there.name, await textOf(workspace, document, ctx)) !== written) return;
	await (await moveIn(workspace, ctx)).removeThing({ thing: document }, ctx);
}

export async function textOf(workspace: WorkspaceId, thing: DocumentId, ctx: Ctx<PiRoamPrincipal>): Promise<string> {
	const { readText } = await ctx.get(DocumentKind.contract, { workspace, thing });
	if (readText === undefined) throw new Error("a result can't be read");
	return (await readText({}, ctx)).markdown;
}

/** Pi doesn't say who changed a document, so what we wrote is known by this. */
function hashOf(name: string, text: string): string {
	return createHash("sha256")
		.update(JSON.stringify([name, text]))
		.digest("hex");
}
