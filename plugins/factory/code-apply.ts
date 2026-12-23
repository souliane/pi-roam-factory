// Sets a factory to what files say of it, or to what is shipped: what it would be then, and one act for each thing that
// changes. What the files don't name stays as it is.

import { type Context, equal } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { LoopHands, LoopsHere, LoopId as OwnLoopId } from "../loops/contract.ts";
import type { MayConfigure } from "./access.ts";
import {
	CODE_STEPS,
	type Code,
	type LoopCode,
	type OwnLoopCode,
	SHIPPED_CODE,
	sameText,
	sameWhen,
	shippedText,
} from "./code.ts";
import { type CodeFile, filesOf } from "./code-files.ts";
import { LOOPS } from "./contract.ts";
import type { TextsIn } from "./messages.ts";
import { loopName, SETTING_WORDS } from "./names.ts";
import { namesTwice } from "./names-twice.ts";
import { inOrder } from "./skill-order.ts";

/** Where it is done: the factory, and the loops made beside it as they are. */
export type Place = { readonly may: MayConfigure; readonly own: LoopsHere };

/** One thing that changes, by its name, and the way to change it. */
export type Act = { readonly what: string; readonly make: (place: Place, ctx: Context) => Promise<unknown> };

/** `now` once the files that say `said` were read in. */
export function withFiles(now: Code, said: Code): Code {
	return {
		settings: over(now.settings, said.settings),
		steps: Object.fromEntries(CODE_STEPS.map((step) => [step, over(now.steps?.[step] ?? {}, said.steps?.[step])])),
		loops: Object.fromEntries(LOOPS.map((loop) => [loop, over(now.loops[loop] ?? {}, said.loops[loop], OF_LOOP)])),
		ownLoops: joined(now.ownLoops, said.ownLoops, ({ name }) => name, OF_OWN_LOOP),
		repositories: [
			...(now.repositories ?? []),
			...(said.repositories ?? []).filter((name) => !now.repositories?.some((each) => isSame(each, name))),
		],
		skillSets: inOrder(
			joined(now.skillSets, said.skillSets, ({ repository }) => repository.toLowerCase()),
			(said.skillSets ?? []).map(({ repository }) => repository),
		),
	};
}

/** `now` as it is shipped, but for what only a person can know. */
export function asShipped(now: Code): Code {
	return withFiles(now, SHIPPED_CODE);
}

/** How the fields of a `T` are compared that aren't plain values. */
type Same<T> = { readonly [Field in keyof T]?: (a: T[Field], b: T[Field]) => boolean };

/** A loop's text; `null` is the shipped one. */
const OF_LOOP: Same<LoopCode> = {
	text: (a, b) => (typeof a === "string" && typeof b === "string" ? sameText(a, b) : a === b),
};
const OF_OWN_LOOP: Same<OwnLoopCode> = { text: sameText, when: sameWhen };

/** `now` with what `said` says of it; what says the same stays as it is written. */
function over<T extends object>(now: T, said: Partial<T> | undefined, same: Same<T> = {}): T {
	return { ...now, ...differing(now, said, same) };
}

/** What `said` says otherwise than `now`. */
function differing<T extends object>(now: Partial<T> = {}, said: Partial<T> = {}, same: Same<T> = {}): Partial<T> {
	const news: Partial<T> = {};
	for (const field of fieldsOf(said)) {
		const [before, value] = [now[field], said[field]];
		if (value === undefined) continue;
		if (before === undefined || !(same[field] ?? equal)(before, value)) news[field] = value;
	}
	return news;
}

function fieldsOf<T extends object>(each: Partial<T>): Extract<keyof T, string>[] {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: it is plain data, with the fields of its type and no others
	return Object.keys(each) as Extract<keyof T, string>[];
}

function isSame(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

/** `now` with each entry that `said` names in the place of the one of that name, the new ones last. */
function joined<T extends object>(
	now: readonly T[] | undefined,
	said: readonly T[] | undefined,
	nameOf: (each: T) => string,
	same?: Same<T>,
): readonly T[] {
	const find = (list: readonly T[] | undefined, one: T) => list?.find((each) => nameOf(each) === nameOf(one));
	return [
		...(now ?? []).map((each) => over(each, find(said, each), same)),
		...(said ?? []).filter((each) => find(now, each) === undefined),
	];
}

/** What to do for `from` to be `to`, in the order in which it is done. */
export function actsFor(from: Code, to: Code, { t }: Pick<TextsIn, "t">): readonly Act[] {
	const nameOf = (loop: string) => t(loopName(loop) ?? "loopCode");
	return [
		...act(t("settings"), differing(from.settings, to.settings), (change, { may }, ctx) =>
			may.changeSettings(change, ctx),
		),
		// A step can only have a skill whose set is there.
		...skillActs(from, to, t("skills")),
		...CODE_STEPS.flatMap((step) =>
			act(t(SETTING_WORDS[step]), differing(from.steps?.[step], to.steps?.[step]), (change, { may }, ctx) =>
				may.changeStep({ step, ...change }, ctx),
			),
		),
		...LOOPS.flatMap((loop) => {
			const { on, text, ...change } = differing(from.loops[loop], to.loops[loop], OF_LOOP);
			const set = { ...change, ...(text === undefined ? {} : { instruction: text }) };
			return [
				...act(nameOf(loop), on === undefined ? {} : { on }, (is, { may }, ctx) =>
					may.switchLoop({ loop, on: is.on === true }, ctx),
				),
				...act(nameOf(loop), set, (each, { may }, ctx) => may.changeLoop({ loop, ...each }, ctx)),
			];
		}),
		...(to.ownLoops ?? []).flatMap((loop) =>
			ownActs(
				from.ownLoops?.find(({ name }) => name === loop.name),
				loop,
			),
		),
		...(to.repositories ?? [])
			.filter((repository) => !from.repositories?.includes(repository))
			.map(
				(repository): Act => ({ what: repository, make: ({ may }, ctx) => may.addRepository({ repository }, ctx) }),
			),
	];
}

/** One act for `change`, none where it is empty. */
function act<T extends object>(
	what: string,
	change: T,
	make: (change: T, place: Place, ctx: Context) => Promise<unknown>,
): Act[] {
	return Object.keys(change).length === 0 ? [] : [{ what, make: (place, ctx) => make(change, place, ctx) }];
}

function ownActs(before: OwnLoopCode | undefined, { name, ...loop }: OwnLoopCode): Act[] {
	if (before === undefined) {
		const { text: instruction, ...made } = loop;
		return [{ what: name, make: ({ own }, ctx) => handsOn(own).add({ name, ...made, instruction }, ctx) }];
	}
	const { on, text, ...change } = differing(before, loop, OF_OWN_LOOP);
	const set = { ...change, ...(text === undefined ? {} : { instruction: text }) };
	return [
		...act(name, on === undefined ? {} : { on }, (is, { own }, ctx) =>
			handsOn(own).switch(idOf(name, own), is.on === true, ctx),
		),
		...act(name, set, (each, { own }, ctx) => handsOn(own).change(idOf(name, own), each, ctx)),
	];
}

function skillActs(from: Code, to: Code, what: string): Act[] {
	const names = (code: Code) => (code.skillSets ?? []).map(({ repository }) => repository);
	const news = (to.skillSets ?? []).filter((set) => !from.skillSets?.some((each) => equal(each, set)));
	const added = names(to).filter((name) => !names(from).includes(name));
	return [
		...news.map((set): Act => ({ what: set.repository, make: ({ may }, ctx) => may.addSkillSet(set, ctx) })),
		...(equal([...names(from), ...added], names(to))
			? []
			: [{ what, make: ({ may }: Place, ctx: Context) => may.orderSkillSets({ repositories: names(to) }, ctx) }]),
	];
}

function idOf(name: string, { loops }: LoopsHere): OwnLoopId {
	const found = loops.find((loop) => loop.name === name);
	if (found === undefined) throw new Error(`The loop ${name} is gone.`);
	return found.loop;
}

function handsOn({ hands }: LoopsHere): LoopHands {
	if (hands === undefined) throw new Error("You may not change the loops here.");
	return hands;
}

/** A file that would be another one, before and after. */
export type FileChange = { readonly path: string; readonly from: string; readonly to: string };

/** The files of `from` and `to` that differ; the shipped text of a loop stands in for one that has none of its own. */
export function fileChanges(from: Code, to: Code): readonly FileChange[] {
	const [before, after] = [textsOf(from), textsOf(to)];
	return [...new Set([...before.keys(), ...after.keys()])]
		.map((path) => ({ path, from: before.get(path) ?? "", to: after.get(path) ?? "" }))
		.filter((file) => file.from !== file.to);
}

function textsOf({ loops, ...code }: Code): ReadonlyMap<CodeFile["path"], CodeFile["text"]> {
	const whole = Object.fromEntries(
		LOOPS.map((loop) => [loop, { ...loops[loop], text: loops[loop]?.text ?? shippedText(loop) }]),
	);
	return new Map(filesOf({ ...code, loops: whole }).map(({ path, text }) => [path, text]));
}

type Model = Pick<ModelChoice, "provider" | "model">;

/** Whether this Pi offers a model. */
export type Offers = (model: Model) => boolean;

/** What of `said` can be taken here, and what can't: models this Pi doesn't offer, loops whose name two have here. */
export function takeable(said: Code, now: Code, offers: Offers) {
	const models = new Set<string>();
	const known = <T extends { readonly model?: Model | null }>(each: T): T => {
		if (!each.model || offers(each.model)) return each;
		models.add(each.model.model);
		const { model: _missing, ...others } = each;
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: a model may be left out everywhere
		return others as T;
	};
	const twice = namesTwice((now.ownLoops ?? []).map((loop) => loop.name)).filter((name) =>
		said.ownLoops?.some((loop) => loop.name === name),
	);
	const code: Code = {
		...said,
		settings: known(said.settings),
		steps: Object.fromEntries(Object.entries(said.steps ?? {}).map(([step, set]) => [step, known(set)])),
		ownLoops: (said.ownLoops ?? []).filter(({ name }) => !twice.includes(name)).map(known),
	};
	return { code, models: [...models], twice };
}
