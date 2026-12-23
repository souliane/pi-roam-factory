// The two looks at the outside that no loop needs: a repository's setup, and which repositories there are.

import { readFile } from "node:fs/promises";
import { type Ctx, epochNow, type PiRoamPrincipal, type Static, type Tx } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import type { PiUser } from "./engine/agents-user.ts";
import type { RunProgram } from "./engine/run.ts";
import { askEngine, cloneOf, type Engine, engineSettings } from "./engine-call.ts";
import { type EngineFailure, type KeptCheck, shownWarning } from "./engine-kept.ts";
import { Check, Find } from "./jobs.ts";
import { modelOf } from "./no-session.ts";
import { crashed, MACHINE, machineLines } from "./rows.ts";
import { placeKey } from "./schedule.ts";
import { noteSignIn } from "./sign-in.ts";
import { checkAgain } from "./store-acts.ts";
import type { At, Parts } from "./store-parts.ts";
import { stored } from "./stored-values.ts";
import type { FactoryLine, RepositoryLine } from "./tables.ts";

/** The job that checks a repository's setup, once more when what it goes by changed meanwhile. */
export function checkJob(parts: Parts) {
	const { self, rows, reach, tx } = parts;
	/** What each check under way goes by. */
	const goesBy = new Map<string, string>();
	return self.job(Check, {
		run: async (at, ctx) => {
			const factory = await tx((own) => own.get(rows.factories, { factory: at.factory }), ctx);
			const repository = await tx((own) => own.get(rows.repositories, at), ctx);
			if (factory === undefined || repository === undefined)
				return { kind: "failed", text: "This repository is gone.", retry: false } as const;
			goesBy.set(placeKey(at), basisOf(factory));
			const input = {
				repository: repository.repository,
				folder: cloneOf(factory, repository),
				// A check merges nothing.
				settings: engineSettings(factory, repository),
				pi: await piUser(factory, ctx),
			};
			const look = async (use: Engine, run: RunProgram) => {
				const seen = await use.check(run, input);
				// By itself and not with the job's result: that would be another shape, and so a new version of the job.
				await tx((own) => notePublic(parts, own, at, seen.isPublic), ctx);
				return stored({ warnings: seen.warnings, machine: seen.machine });
			};
			const said = await askEngine(reach, factory, look, ctx);
			const model = await modelOf(factory, ctx);
			if (said.kind === "failed" || model.kind === "ready") return said;
			return {
				...said,
				answer: { ...said.answer, warnings: [{ text: model.why, url: null }, ...said.answer.warnings] },
			};
		},
		finish: async (outcome, own) => {
			const at = outcome.args;
			const row = await own.get(rows.repositories, at);
			const basis = goesBy.get(placeKey(at));
			goesBy.delete(placeKey(at));
			if (row === undefined) return;
			const said = outcome.kind === "done" ? outcome.result : crashed(outcome.error);
			own.update(rows.repositories, at, { checking: false, checkedAt: epochNow(), ...found(row, said) });
			await noteSignIn(parts, own, row, said);
			const factory = await own.get(rows.factories, { factory: at.factory });
			// Asked for while this one ran, a check was taken for this one: one runs at a time.
			if (basis !== undefined && factory !== undefined && basis !== basisOf(factory)) checkAgain(parts, own, at);
		},
	});
}

/** The settings a check goes by: a change of one of them asks for a new check. */
function basisOf({ location, model, label }: FactoryLine): string {
	return JSON.stringify([location, model, label]);
}

/** Keeps whether everybody on GitHub can read a repository, if it is still on the list. */
async function notePublic({ rows }: Parts, tx: Tx, at: At, isPublic: boolean): Promise<void> {
	const row = await tx.get(rows.repositories, at);
	if (row !== undefined && row.public !== isPublic) tx.update(rows.repositories, at, { public: isPublic });
}

/** What a check changes in the row of its repository. */
function found(
	{ warnings }: RepositoryLine,
	said: { readonly kind: "answered"; readonly answer: Static<typeof KeptCheck> } | EngineFailure,
): Pick<RepositoryLine, "failure"> & Partial<Pick<RepositoryLine, "warnings">> {
	if (said.kind === "failed") return { failure: { text: said.text, at: epochNow(), retry: said.retry } };
	const { warnings: news, machine } = said.answer;
	return {
		failure: null,
		warnings: { ...warnings, check: news.map(shownWarning), [MACHINE]: machineLines(machine ?? null) },
	};
}

/** Who runs Pi, and on which machine; `null` where the system knows no users by number. */
async function piUser({ location }: FactoryLine, ctx: Ctx<PiRoamPrincipal>): Promise<PiUser | null> {
	const uid = process.getuid?.();
	if (uid === undefined) return null;
	// biome-ignore lint/plugin: only Linux has the file; without it the machine is known by what Pi says of it.
	const machine = await readFile("/etc/machine-id", "utf8").catch(() => "");
	const here = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
	return { uid: String(uid), machine: machine.trim(), isHere: location?.machine === here };
}

/** The job that reads which repositories there are. */
export function findJob({ self, rows, reach, tx }: Parts) {
	return self.job(Find, {
		run: async ({ factory }, ctx) => {
			const row = await tx((own) => own.get(rows.factories, { factory }), ctx);
			if (row === undefined) return { kind: "failed", text: "This factory is gone.", retry: false } as const;
			const list = async (use: Engine, run: RunProgram) => {
				const found = (await use.repositories(run)).repositories;
				return { repositories: found.map(({ url: _url, ...each }) => each) };
			};
			return askEngine(reach, row, list, ctx);
		},
		finish: async (outcome, own) => {
			const { factory } = outcome.args;
			const readAt = epochNow();
			const said = outcome.kind === "done" ? outcome.result : crashed(outcome.error);
			if (said.kind === "failed") {
				const readFailure = { text: said.text, at: readAt, retry: false };
				own.update(rows.factories, { factory }, { reading: false, readAt, readFailure });
				return;
			}
			const found = said.answer.repositories;
			own.update(rows.factories, { factory }, { reading: false, readAt, readFailure: null, found });
			const seen = new Map(found.map((each) => [each.repository.toLowerCase(), each.public]));
			for (const { name } of await rows.repositoriesOf(own, factory)) {
				const shown = seen.get(name);
				if (shown !== undefined) own.update(rows.repositories, { factory, name }, { public: shown });
			}
		},
	});
}
