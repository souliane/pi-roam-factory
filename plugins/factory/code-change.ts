// One change of a factory, with the value before and after: what "Back to shipped" and a file that is read in are made
// of, so both show and do the same.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { MayConfigure } from "./access.ts";
import type { LoopName, OwnLoopCode, SettingsCode } from "./code.ts";
import type { OwnLoop, OwnLoopId, When } from "./own-loops.ts";

/** A setting a factory's code has. */
export type SettingName = keyof SettingsCode;

type Between<T> = { readonly from: T; readonly to: T };

type OfSetting = {
	[Name in SettingName]-?: { readonly kind: "setting"; readonly name: Name } & Between<
		Exclude<SettingsCode[Name], undefined>
	>;
}[SettingName];

type OfLoop = { readonly kind: "loop"; readonly loop: LoopName } & (
	| ({ readonly field: "on" } & Between<boolean>)
	| ({ readonly field: "everyMinutes" } & Between<number>)
	/** `null`: the shipped text. */
	| ({ readonly field: "text" } & Between<string | null>)
);

type OfOwnLoop = { readonly kind: "own"; readonly name: string } & (
	| ({ readonly field: "on" } & Between<boolean>)
	| ({ readonly field: "when" } & Between<When>)
	| ({ readonly field: "text" } & Between<string>)
	| ({ readonly field: "model" } & Between<OwnLoop["model"]>)
);

/** One change (see the file's head). */
export type Change =
	| OfSetting
	| OfLoop
	| OfOwnLoop
	| { readonly kind: "new-own"; readonly made: OwnLoopCode }
	| { readonly kind: "gone-own"; readonly name: string }
	| { readonly kind: "new-repository" | "gone-repository"; readonly repository: string };

/** The value `change` is about, the same for every change of it. */
export function keyOf(change: Change): string {
	switch (change.kind) {
		case "setting":
			return `settings.${change.name}`;
		case "loop":
			return `loops.${change.loop}.${change.field}`;
		case "own":
			return `ownLoops.${change.name}.${change.field}`;
		case "new-own":
			return `ownLoops.${change.made.name}`;
		case "gone-own":
			return `ownLoops.${change.name}`;
		case "new-repository":
		case "gone-repository":
			return `repositories.${change.repository.toLowerCase()}`;
	}
}

/** Where a change is made: the factory a person may change, with its own loops as they are. */
export type Place = { readonly may: MayConfigure; readonly ownLoops: readonly OwnLoop[] };

/** Makes `change`. */
export async function make(change: Change, { may, ownLoops }: Place, ctx: Context): Promise<void> {
	switch (change.kind) {
		case "setting":
			await may.changeSettings({ [change.name]: change.to }, ctx);
			return;
		case "loop":
			await changeLoop(change, may, ctx);
			return;
		case "own":
			await changeOwnLoop(change, idOf(change.name, ownLoops), may, ctx);
			return;
		case "new-own": {
			const { text: instruction, ...made } = change.made;
			await may.addOwnLoop({ ...made, instruction }, ctx);
			return;
		}
		case "new-repository":
			await may.addRepository({ repository: change.repository }, ctx);
			return;
		case "gone-own":
			await may.removeOwnLoop({ loop: idOf(change.name, ownLoops) }, ctx);
			return;
		case "gone-repository":
			await may.removeRepository({ repository: change.repository }, ctx);
	}
}

async function changeLoop({ loop, field, to }: OfLoop, may: MayConfigure, ctx: Context): Promise<void> {
	if (field === "on") await may.switchLoop({ loop, on: to }, ctx);
	else await may.changeLoop(field === "text" ? { loop, instruction: to } : { loop, everyMinutes: to }, ctx);
}

async function changeOwnLoop({ field, to }: OfOwnLoop, loop: OwnLoopId, may: MayConfigure, ctx: Context) {
	if (field === "on") await may.switchOwnLoop({ loop, on: to }, ctx);
	else await may.changeOwnLoop({ loop, change: { [field === "text" ? "instruction" : field]: to } }, ctx);
}

function idOf(name: string, loops: readonly OwnLoop[]): OwnLoopId {
	const found = loops.find((loop) => loop.name === name);
	if (found === undefined) throw new Error(`The loop ${name} is gone.`);
	return found.loop;
}
