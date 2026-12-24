// Gets a session the skills of its step before it is told its work. One that has to be read and can't be loaded is an error, never
// a warning: the session doesn't start, no try counts, and this one piece of work waits with the reason. It is tried
// again after a while, and at once when somebody changed the skills. Nothing is left out in silence.

import { type Ctx, epochNow, epochPlus, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { wasTold } from "../shared/session-told.ts";
import { setsCode } from "./code-skills.ts";
import type { GivenSkill } from "./engine/skills-for.ts";
import { askEngine } from "./engine-call.ts";
import { byOutsider } from "./session-facts.ts";
import { type Asked, FACTORY } from "./session-run.ts";
import { SkillStore } from "./skill-store.server.ts";
import { NONE } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";

/** How long a session waits before its skills are looked for again. */
const HOLD_MS = 10 * 60_000;

/** More than anybody has of sets. */
const ROWS_MAX = 1000;

type Own = Ctx<PiRoamPrincipal>;

export type Skills =
	| { readonly kind: "ready"; readonly given: readonly GivenSkill[] }
	| { readonly kind: "missing"; readonly why: string };

/** The skills of the session `asked` for. A stranger's change is only shown: that session can read no file, so it has none. */
async function skillsOf(parts: Parts, { factory, row, step, isPublic }: Asked, ctx: Own): Promise<Skills> {
	if (row.task === "review" && byOutsider(row)) return { kind: "ready", given: [] };
	const store = await ctx.get(SkillStore, {});
	const sets = setsCode((await store.sets.of.page({ factory: factory.factory }, ROWS_MAX, ctx)).items);
	if (sets.length === 0 && step.skills.length === 0) return { kind: "ready", given: [] };
	const wish = {
		sets,
		root: factory.location?.folder ?? "",
		folder: row.folder,
		always: step.skills,
		isPublic,
	};
	const said = await askEngine(parts.reach, factory, (engine, run) => engine.skillsFor(run, wish), ctx);
	return said.kind === "answered" ? { kind: "ready", given: said.answer } : { kind: "missing", why: said.text };
}

/**
 * What session `asked` for is told of skills; `null`: it was told already, which stands. `undefined`: one can't be had, so
 * it waits again, as if it had never been started.
 */
export async function skillsReady(
	parts: Parts,
	asked: Asked,
	ctx: Own,
): Promise<readonly GivenSkill[] | null | undefined> {
	const { session } = asked.row;
	if (session !== NONE && (await wasTold(session, FACTORY.plugin, ctx))) return null;
	const skills = await skillsOf(parts, asked, ctx);
	const { run, factory, name, key } = asked.row;
	const { rows, pulse } = parts;
	return parts.tx(async (tx) => {
		const row = await tx.get(rows.sessions, { run });
		if (skills.kind === "ready") {
			if (row?.status !== "working") return skills.given;
			const had = skills.given.map(({ name: skill, set, commit, why }) => ({ name: skill, set, commit, why }));
			if (had.length > 0)
				tx.put(rows.sessionSkills, { run, factory, name, key, task: row.task, at: epochNow(), skills: had });
			return skills.given;
		}
		// Its work is no longer wanted: what follows sees to that.
		if (row?.status !== "working") return [];
		tx.update(rows.sessions, { run }, { status: "waiting" });
		tx.update(rows.items, { factory, name, key }, { waits: "skills", busy: skills.why });
		tx.put(rows.skillWaits, { run, factory, until: epochPlus(epochNow(), HOLD_MS), why: skills.why });
		pulse.beat();
		return undefined;
	}, ctx);
}
