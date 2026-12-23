// A factory on page stand-ins: its state as the test sets it, its ticks for the reader, and the calls the page made.

import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	defineFacet,
	invalid,
	type KindName,
	ordered,
	PI_WORKSPACE,
	type SessionId,
	type ThingId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	type PageStandInsOptions,
	pageStandIns,
	type StandIn,
	type StandInCall,
	standIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { appView, ChatBubbleIcon, PageView, type RouteShape, usePageView } from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows } from "@earendil-works/pi-roam/v1/web/coding";
import type { ReactNode } from "react";
import { LoopsKind, type Loop as OwnLoop } from "../../loops/contract.ts";
import loopsWeb from "../../loops/web.tsx";
import { StatusParts } from "../../status/contract.web.ts";
import type { FitsCode } from "../code-skills.ts";
import type { CodeSource } from "../code-sync.ts";
import {
	type Catalog,
	FactoryKind,
	type FactorySummary,
	type Loop,
	type LoopRun,
	type Pause,
	type Repository,
	type Settings,
	Ticket,
	WorkItem,
} from "../contract.ts";
import type { FromBefore, SettingsCopy } from "../copy-sync.ts";
import { Factories, FactoryApp } from "../factories.ts";
import { figuresOf } from "../figures.ts";
import { messages } from "../messages.ts";
import { FactoryPlace } from "../place.ts";
import type { SkillSet } from "../skill-sync.ts";
import { type GivenTo, StepHistory, type TakenStep } from "../step-history.ts";
import { stepsOf } from "../step-members.ts";
import type { StepSettings } from "../steps.ts";
import { FactoryView } from "../view-route.ts";
import factoryWeb from "../web.tsx";
import { PLAIN_METHODS } from "./members.ts";
import { CATALOG, loops, repository, run, SETTINGS } from "./sample.ts";

const pi = ids.workspace("pi");
export const PLACE = ids.workspace("place");
export const THING = ids.thing("factory", FactoryKind);

/** What each reader holds. */
export const VIEWER = ["read"] as const;
export const PARTICIPANT = ["read", "write", "switch"] as const;
const EDITOR = ["read", "write", "switch", "configure"] as const;

export type State = {
	settings: Settings;
	loops: Loop[];
	preset: string | null;
	pause: Pause | null;
	/** Left out: counted from the Board. */
	figures?: FactorySummary;
	repositories: Repository[];
	runs: LoopRun[];
	catalog: Catalog;
	tickets: Ticket[];
	board: WorkItem[];
	steps: StepSettings[];
	code: CodeSource | null;
	copy: SettingsCopy;
	before: FromBefore | null;
	skillSets: SkillSet[];
	skillFits: FitsCode[];
};

/** A factory of one repository with every loop on and nothing on the Board. */
export function state(over: Partial<State> = {}): State {
	return {
		settings: SETTINGS,
		loops: loops(),
		preset: "working",
		pause: null,
		repositories: [repository()],
		runs: [run("code"), run("review"), run("ship")],
		catalog: CATALOG,
		tickets: [],
		board: [],
		steps: stepsOf([], SETTINGS),
		code: null,
		copy: { writtenAt: null, failure: null },
		before: null,
		skillSets: [],
		skillFits: [],
		...over,
	};
}

type Options = {
	readonly part?: "board" | "loops" | "settings";
	/** Another address to open, such as the app's. */
	readonly address?: string;
	/** The factories of the Pi, each with its Board: by default the one of `now`. */
	readonly factories?: readonly { readonly thing: typeof THING; readonly name: string; readonly board: WorkItem[] }[];
	/** The rest of the page's start, such as who opens it. */
	readonly start?: Pick<
		PageStandInsOptions,
		"as" | "components" | "defaultApp" | "storage" | "viewport" | "kinds" | "workspaceKinds"
	>;
	/** Whether the factories live in a place of the factory's own, `PLACE`, the sessions too. */
	readonly ownPlace?: boolean;
	/** The loops people made right there; left out: no list of them. */
	readonly own?: readonly OwnLoop[];
	/** What to draw instead of the page at the address. */
	readonly draws?: ReactNode;
	/** Sessions of the Pi the reader may open. */
	readonly sessions?: readonly SessionId[];
	/** What the reader may make in the Pi. */
	readonly makes?: readonly KindName[];
	readonly ticks?: readonly string[];
	readonly serve?: readonly StandIn[];
	/** Whether the page has its command menu, whose keys nobody serves here. */
	readonly commandMenu?: boolean;
	/** The steps every line on the Board took. */
	readonly taken?: readonly TakenStep[];
	/** The skills its agents had. */
	readonly given?: readonly GivenTo[];
	/** Which calls are refused: every one, or those it says, told how many calls went before. */
	readonly refuse?: true | ((call: StandInCall, before: number) => boolean);
	/** What a refusal says to the person. */
	readonly refusal?: ReturnType<typeof messages.message>;
};

const WorkItems = ordered(WorkItem, { key: ["repository", "key"], order: ["since"], direction: "desc" });
const Tickets = ordered(Ticket, { key: ["ticket"], order: ["createdAt"], direction: "desc" });

const BUILT_INS = ["things", "transcript", "mentions", "preferences", "sessions", "providers", "environments"] as const;

/** What the methods answer that don't answer nothing. */
const ANSWERS: Readonly<Record<string, object>> = {
	picture: { mime: "image/png", content: new Uint8Array() },
	addLoop: { loop: "l-new" },
	createTicket: { ticket: "t9", repositories: [] },
};

function Page() {
	return <PageView current page={usePageView()} />;
}

export type Shown = {
	readonly page: PageStandIns;
	/** The page's calls on the factory: each method with its argument. */
	readonly sent: () => readonly (readonly [method: string, args: unknown])[];
	readonly set: (over: Partial<Pick<State, "loops" | "preset" | "repositories" | "runs" | "catalog">>) => void;
};

/** What other plugins show: the coding app as an address that is taken, with its list of rows, and the status line. */
const codingApp = defineFacet((host, self) => {
	host.serve(CodingRailRows, { compose: () => new Map() });
	host.serve(StatusParts, { compose: () => [] });
	appView(self, {
		id: CodingApp,
		title: messages.message("sessions"),
		icon: ChatBubbleIcon,
		component: () => null,
		route: ANY_PIECE,
	});
});
const ANY_PIECE: RouteShape<readonly string[]> = {
	parse: (segments) => ({ value: segments, inner: [] }),
	format: (segments) => segments,
};

/** Opens a page showing the factory in `now`; the caller closes `page`. */
export async function shown(now: State, options: Options = {}): Promise<Shown> {
	const {
		part = "board",
		ticks = EDITOR,
		serve = [],
		refuse,
		refusal,
		start = {},
		makes = [],
		sessions = [],
		own,
		ownPlace = false,
		taken = [],
		given = [],
	} = options;
	const { factories = [{ thing: THING, name: "Factory", board: now.board }] } = options;
	const loopTicks = ticks.filter((tick) => ["read", "switch", "configure"].includes(tick));
	const inside = {
		children: sessions.map((workspace) => ({ workspace, kind: SessionWorkspace.name, name: "A session" })),
		things: [
			...factories.map(({ thing, name }) => ({ thing, kind: FactoryKind.name, name, ticks: [...ticks] })),
			...(own === undefined
				? []
				: [{ thing: ids.thing("own", LoopsKind), kind: LoopsKind.name, name: "Loops", ticks: loopTicks }]),
		],
	};
	const values = {
		loops: standInValue(now.loops),
		preset: standInValue(now.preset),
		repositories: standInValue(now.repositories),
		runs: standInValue(now.runs),
		catalog: standInValue(now.catalog),
	};
	const boards = new Map(
		factories.map(({ thing, board }, index) => [thing, standInRows(`board-${index}`, WorkItems, board)] as const),
	);
	const boardOf = (thing: ThingId) => factories.find((each) => each.thing === thing)?.board ?? [];
	const tickets = standInRows("tickets", Tickets, now.tickets);
	let answered = 0;
	const place = `/w/${pi}/t/${THING}`;
	const page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "editor",
				makes: [...makes],
				...(ownPlace
					? {
							children: [
								{
									workspace: PLACE,
									kind: FactoryPlace.name,
									name: "Factory",
									role: "editor" as const,
									opensWith: { kind: "app" as const, app: FactoryApp },
									...inside,
								},
							],
						}
					: inside),
			},
			selections: [{ selection: Factories, workspace: PI_WORKSPACE, rows: factories.map(({ thing }) => thing) }],
			serve: [
				...boards.values(),
				tickets,
				standIn(FactoryKind, ({ self, answer, thing }) => ({
					settings: () => standInValue(now.settings).watch(self),
					loops: () => values.loops.watch(self),
					preset: () => values.preset.watch(self),
					pause: () => standInValue(now.pause).watch(self),
					repositories: () => values.repositories.watch(self),
					runs: () => values.runs.watch(self),
					catalog: () => values.catalog.watch(self),
					code: () => standInValue(now.code).watch(self),
					copy: () => standInValue(now.copy).watch(self),
					before: () => standInValue(now.before).watch(self),
					skillSets: () => standInValue(now.skillSets).watch(self),
					skillFits: () => standInValue(now.skillFits).watch(self),
					steps: () => standInValue(now.steps).watch(self),
					figures: () => standInValue(now.figures ?? figuresOf(boardOf(thing), [])).watch(self),
					tickets: () => tickets.list(self, "tickets").value,
					board: () => boards.get(thing)!.list(self, "board").value,
					...(Object.fromEntries(
						PLAIN_METHODS.map((method) => [method, (args: never, ctx: never) => answer(method, args, ctx)]),
					) as object as Record<(typeof PLAIN_METHODS)[number], () => Promise<null>>),
					status: (args, ctx) => answer("status", args, ctx) as never,
					work: (args, ctx) => answer("work", args, ctx) as never,
					picture: (args, ctx) => answer("picture", args, ctx) as never,
					createTicket: (args, ctx) => answer("createTicket", args, ctx) as never,
					changeSettings: (args, ctx) => answer("changeSettings", args, ctx) as never,
				})),
				standIn(
					LoopsKind,
					({ self, answer }) =>
						({
							loops: () => standInValue([...(own ?? [])]).watch(self),
							keepDays: () => standInValue(3).watch(self),
							...Object.fromEntries(
								["addLoop", "changeLoop", "switchLoop", "removeLoop", "runLoop", "keepFor"].map((method) => [
									method,
									(args: never, ctx: never) => answer(method, args, ctx),
								]),
							),
						}) as never,
				),
				{
					serve: (host) =>
						host.serve(StepHistory, () => ({ steps: constant([...taken]), given: constant([...given]) }), {
							admit: () => constant(allow({})),
						}),
				},
				...serve,
			],
			answers: (call) => {
				const before = answered++;
				if (refuse === true || refuse?.(call, before))
					throw refusal === undefined ? new Error("refused") : invalid("args", "refused", { message: refusal });
				return (call.method === "changeSettings" ? now.settings : ANSWERS[call.method]) ?? null;
			},
			builtIns: [...BUILT_INS, ...(options.commandMenu ? ["commands" as const] : [])],
			facets: [
				{ name: "souliane.loops", facet: loopsWeb },
				{ name: "souliane.factory", facet: factoryWeb },
				{ name: "test.coding", facet: codingApp },
			],
			...start,
			address:
				options.address ??
				(part === "settings"
					? `${place}/settings`
					: `${place}${part === "loops" ? "/-/loops" : ""}?view=${FactoryView}`),
		},
		context,
	);
	page.render(options.draws ?? <Page />);
	return {
		page,
		sent: () =>
			page.log.calls
				.filter(({ contract }) => contract === FactoryKind.name || contract === LoopsKind.name)
				.map(({ method, args }) => [method, args] as const),
		set: (over) => {
			for (const [name, value] of Object.entries(over)) values[name as keyof typeof values].set(value as never);
		},
	};
}

/** A `section` or line of the page by its attribute, for its text. */
export function part(attribute: string, value: string): HTMLElement {
	const found = document.querySelector<HTMLElement>(`[data-factory-${attribute}="${value}"]`);
	if (found === null) throw new Error(`nothing is marked data-factory-${attribute}="${value}"`);
	return found;
}

/** The names of the buttons, switches, radios and fields a person can use. */
export function controls(within: ParentNode = document): readonly string[] {
	return [...within.querySelectorAll<HTMLElement>("button, [role=switch], [role=radio], input, textarea")]
		.filter((control) => !control.matches("[role=tab], :disabled, [inert], [aria-hidden=true], input[tabindex='-1']"))
		.map((control) => control.getAttribute("aria-label") ?? control.textContent ?? "");
}
