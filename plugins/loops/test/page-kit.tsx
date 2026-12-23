// A place with a list of loops on page stand-ins: its loops as the test sets them, its ticks for the reader, and the calls
// the page made.

import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { type Loop, LoopsKind } from "../contract.ts";
import { LoopsAt } from "../contract.web.ts";
import loopsWeb from "../web.tsx";
import { NEW_LOOP, SESSION } from "./sample.ts";

const pi = ids.workspace("pi");
/** The machine Pi runs on. */
export const DEVICE = ids.thing("device", ThisDevice);
const LIST = ids.thing("list", LoopsKind);

/** What each reader holds. */
export const VIEWER = ["read"] as const;
const EDITOR = ["read", "switch", "configure"] as const;

const METHODS = ["switchLoop", "runLoop", "changeLoop", "removeLoop", "keepFor"] as const;

const ANSWERS: Readonly<Record<string, object>> = { addLoop: { loop: NEW_LOOP }, makeThing: { thing: LIST } };

function Page() {
	return <PageView current page={usePageView()} />;
}

type Options = {
	readonly ticks?: readonly string[];
	/** Whether the reader may make a list there. */
	readonly makes?: boolean;
	/** The list's settings instead. */
	readonly settings?: boolean;
	/** The list's own page instead. */
	readonly view?: boolean;
	/** Sessions of the Pi the reader may open. */
	readonly sessions?: readonly (typeof SESSION)[];
};

export type Shown = {
	readonly page: PageStandIns;
	/** The page's calls on the list and on the place: each method with its argument. */
	readonly sent: () => readonly (readonly [method: string, args: unknown])[];
	readonly set: (loops: Loop[]) => void;
};

/** Opens a page showing the place's loops; `undefined`: it has no list. The caller closes `page`. */
export async function shown(loops: readonly Loop[] | undefined, options: Options = {}): Promise<Shown> {
	const { ticks = EDITOR, makes = false, settings = false, view = false, sessions = [SESSION] } = options;
	const now = standInValue([...(loops ?? [])]);
	const page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "editor",
				makes: makes ? [LoopsKind.name] : [],
				children: sessions.map((workspace) => ({ workspace, kind: SessionWorkspace.name, name: "A session" })),
				things: [
					{ thing: DEVICE, kind: ThisDevice.name, name: "This device", ticks: ["read"] },
					...(loops === undefined
						? []
						: [{ thing: LIST, kind: LoopsKind.name, name: "Loops", ticks: [...ticks] }]),
				],
			},
			serve: [
				standIn(LoopsKind, ({ self, answer }) => ({
					loops: () => now.watch(self),
					keepDays: () => standInValue(3).watch(self),
					...(Object.fromEntries(
						METHODS.map((method) => [method, (args: never, ctx: never) => answer(method, args, ctx)]),
					) as object as Record<(typeof METHODS)[number], () => Promise<null>>),
					addLoop: (args, ctx) => answer("addLoop", args, ctx) as never,
				})),
			],
			answers: ({ method }) => ANSWERS[method] ?? null,
			builtIns: [
				"things",
				"transcript",
				"mentions",
				"preferences",
				"sessions",
				"providers",
				"commands",
				"environments",
			],
			facets: [{ name: "souliane.loops", facet: loopsWeb }],
			address: view || settings ? `/w/${pi}/t/${LIST}${settings ? "/settings" : ""}` : `/w/${pi}`,
		},
		context,
	);
	page.render(settings || view ? <Page /> : <LoopsAt workspace={pi} />);
	return {
		page,
		sent: () =>
			page.log.calls
				.filter(({ contract, method }) => contract === LoopsKind.name || method === "makeThing")
				.map(({ method, args }) => [method, args] as const),
		set: (next) => now.set(next),
	};
}

/** The names of the buttons, switches and fields a person can use. */
export function controls(within: ParentNode): readonly string[] {
	return [...within.querySelectorAll<HTMLElement>("button, [role=switch], input, textarea")]
		.filter((control) => !control.matches(":disabled, [inert], [aria-hidden=true], input[tabindex='-1']"))
		.map((control) => control.getAttribute("aria-label") ?? control.textContent ?? "");
}
