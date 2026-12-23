// What makes one factory's code say what another's says. What the other says nothing about stays; nothing is taken
// away. Pure.

import { equal } from "@earendil-works/pi-roam/v1";
import {
	CODE_STEPS,
	type Code,
	type CodeStepName,
	type LoopCode,
	type LoopName,
	type OwnLoopCode,
	SHIPPED_CODE,
	type StepCode,
	sameText,
	sameWhen,
} from "./code.ts";
import type { Change, SettingName } from "./code-change.ts";
import { skillChanges, skillsGone } from "./code-skills.ts";
import { LOOPS } from "./contract.ts";

/** In the order the settings show them. */
const SETTINGS = [
	"model",
	"agents",
	"tries",
	"label",
	"keepDays",
	"privateWords",
	"check",
	"merge",
	"chatsHandOver",
] as const satisfies readonly SettingName[];

/** The changes that take `from` to what `to` says. */
export function difference(from: Code, to: Code): Change[] {
	const listed = new Set((from.repositories ?? []).map((name) => name.toLowerCase()));
	return [
		...SETTINGS.flatMap((name) => settingChange(name, from, to)),
		...skillChanges(from, to),
		...CODE_STEPS.flatMap((step) => stepChanges(step, from.steps?.[step] ?? {}, to.steps?.[step] ?? {})),
		...LOOPS.flatMap((loop) => loopChanges(loop, from.loops[loop] ?? {}, to.loops[loop] ?? {})),
		...(to.ownLoops ?? []).flatMap((loop) =>
			ownChanges(
				from.ownLoops?.find(({ name }) => name === loop.name),
				loop,
			),
		),
		...(to.repositories ?? [])
			.filter((name) => !listed.has(name.toLowerCase()))
			.map((repository): Change => ({ kind: "new-repository", repository })),
	];
}

/** What `from` has and `to`, which says something about it, has no more: loops of one's own, repositories, skills. */
export function gone(from: Code, to: Code): Change[] {
	const loops = to.ownLoops?.map(({ name }) => name);
	const listed = to.repositories?.map((name) => name.toLowerCase());
	return [
		...(from.ownLoops ?? [])
			.filter(({ name }) => loops?.includes(name) === false)
			.map(({ name }): Change => ({ kind: "gone-own", name })),
		...(from.repositories ?? [])
			.filter((name) => listed?.includes(name.toLowerCase()) === false)
			.map((repository): Change => ({ kind: "gone-repository", repository })),
		...skillsGone(from, to),
	];
}

/** The changes that take `code` back to what is shipped. */
export function backToShipped(code: Code): Change[] {
	return [...difference(code, SHIPPED_CODE), ...gone(code, SHIPPED_CODE)];
}

/** The names two of `loops` have: which one is meant can't be told. */
export function namesTwice(loops: readonly OwnLoopCode[]): string[] {
	const names = loops.map(({ name }) => name);
	return [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
}

function settingChange(name: SettingName, { settings: before }: Code, { settings: after }: Code): Change[] {
	const [from, to] = [before[name], after[name]];
	if (from === undefined || to === undefined || equal(from, to)) return [];
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: TypeScript doesn't tie `name` to its own member of the union
	return [{ kind: "setting", name, from, to } as Change];
}

/** In the order the settings show them. */
const STEP_FIELDS = ["model", "thinking", "minutes", "skills"] as const satisfies readonly (keyof StepCode)[];

function stepChanges(step: CodeStepName, before: StepCode, after: StepCode): Change[] {
	return STEP_FIELDS.flatMap((field) => {
		const [from, to] = [before[field], after[field]];
		if (from === undefined || to === undefined || equal(from, to)) return [];
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: as in `settingChange`
		return [{ kind: "step", step, field, from, to } as Change];
	});
}

function loopChanges(loop: LoopName, from: LoopCode, to: LoopCode): Change[] {
	const changes: Change[] = [];
	if (from.on !== undefined && to.on !== undefined && from.on !== to.on)
		changes.push({ kind: "loop", loop, field: "on", from: from.on, to: to.on });
	if (from.everyMinutes !== undefined && to.everyMinutes !== undefined && from.everyMinutes !== to.everyMinutes)
		changes.push({ kind: "loop", loop, field: "everyMinutes", from: from.everyMinutes, to: to.everyMinutes });
	if (from.text !== undefined && to.text !== undefined && !sameOrBothShipped(from.text, to.text))
		changes.push({ kind: "loop", loop, field: "text", from: from.text, to: to.text });
	return changes;
}

function sameOrBothShipped(a: string | null, b: string | null): boolean {
	return a === null || b === null ? a === b : sameText(a, b);
}

function ownChanges(from: OwnLoopCode | undefined, to: OwnLoopCode): Change[] {
	if (from === undefined) return [{ kind: "new-own", made: to }];
	const { name } = to;
	const changes: Change[] = [];
	const wasOn = from.on ?? false;
	if (to.on !== undefined && wasOn !== to.on) changes.push({ kind: "own", name, field: "on", from: wasOn, to: to.on });
	if (!sameWhen(from.when, to.when)) changes.push({ kind: "own", name, field: "when", from: from.when, to: to.when });
	const model = from.model ?? null;
	if (to.model !== undefined && !equal(model, to.model))
		changes.push({ kind: "own", name, field: "model", from: model, to: to.model });
	if (!sameText(from.text, to.text)) changes.push({ kind: "own", name, field: "text", from: from.text, to: to.text });
	return changes;
}
