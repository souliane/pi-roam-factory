// The line in the title bar: what it says, what a press opens, what another plugin adds to it, and where there is none.

import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet, type EpochMs, epochOf } from "@earendil-works/pi-roam/v1";
import { ids, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf, PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { waitFor } from "@testing-library/dom";
import { type Allowance, type Room, StatusKind } from "../contract.ts";
import { type Said, type StatusPart, StatusParts } from "../contract.web.ts";
import { StatusLineHold } from "../status-line.tsx";
import statusWeb from "../web.tsx";

const PI = ids.workspace("pi");
const LINE = ids.thing("line", StatusKind);

const ago = (minutes: number): EpochMs => epochOf(Date.now() - minutes * 60_000);
/** `at` is made anew each time it is read: a file's tests may run for longer than a minute. */
const ROOM: Room = {
	get at() {
		return ago(1);
	},
	away: false,
	load: 1.4,
	processors: 8,
	memory: 0.6,
	disk: 0.41,
};

const Bar = componentOf(TitleBarItem, ({ children }) => <div data-bar="">{children}</div>);
const line = () => document.querySelector<HTMLElement>("[data-status-line]");
const details = () => document.querySelector<HTMLElement>("[data-status-details]")?.textContent ?? "";

let page: PageStandIns | undefined;
afterEach(async () => {
	await page?.close(context);
	page = undefined;
});

type State = { readonly room?: Room | null; readonly allowance?: Allowance | null };

/** A page whose bar holds the line; `there: false`: the reader sees no status line in Pi; `said`: another plugin's part. */
async function open(
	{ room = ROOM, allowance = null }: State,
	options: {
		there?: boolean;
		said?: Said;
		phone?: boolean;
		/** The line's own page instead of the bar. */
		isOnItsPage?: boolean;
	} = {},
) {
	const { there = true, said, phone = false, isOnItsPage = false } = options;
	const now = { room: standInValue(room), allowance: standInValue(allowance) };
	const orders: StatusPart = { name: "acme.orders", order: 50, component: ({ children }) => children(said!) };
	page = await pageStandIns(
		{
			tree: {
				workspace: PI,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "editor",
				things: there ? [{ thing: LINE, kind: StatusKind.name, name: "Status line", ticks: ["read"] }] : [],
			},
			serve: [
				standIn(StatusKind, ({ self }) => ({
					room: () => now.room.watch(self),
					allowance: () => now.allowance.watch(self),
				})),
			],
			builtIns: ["things", "preferences", "commands"],
			components: [Bar],
			facets: [
				{ name: "souliane.status", facet: statusWeb },
				...(said === undefined
					? []
					: [{ name: "acme.orders", facet: defineFacet((_host, self) => self.contribute(StatusParts, orders)) }]),
			],
			address: isOnItsPage ? `/w/${PI}/t/${LINE}` : `/w/${PI}`,
			...(phone ? { viewport: PHONE } : {}),
		},
		context,
	);
	page.render(isOnItsPage ? <Page /> : <StatusLineHold />);
	return { page, set: (next: Room) => now.room.set(next) };
}

function Page() {
	return <PageView current page={usePageView()} />;
}

const press = async () => {
	await waitFor(() => assert.ok(line() !== null));
	await page!.user.click(line()!);
	await waitFor(() => assert.notEqual(details(), ""));
};

describe("the line", () => {
	it("says how the machine stands, also to a screen reader, and follows it", async () => {
		const { set } = await open({});
		await waitFor(() => assert.equal(line()?.textContent, "Load 1.4Memory 60%Disk 41%"));
		assert.equal(line()?.getAttribute("aria-label"), "How things stand: Load 1.4, Memory 60%, Disk 41%");
		set({ ...ROOM, memory: 0.9 });
		await waitFor(() => assert.match(line()?.textContent ?? "", /Memory 90%/));
		assert.equal(line()?.querySelector("[data-tone=tight]")?.textContent, "Memory 90%");
	});

	it("has what another plugin adds after it, with its details", async () => {
		const said: Said = {
			figures: [{ key: "late", words: "2 orders late", tone: "wrong" }],
			details: () => "The oldest is from Monday.",
		};
		await open({}, { said });
		await waitFor(() => assert.match(line()?.textContent ?? "", /Disk 41%2 orders late$/));
		await press();
		assert.match(details(), /Load.*The oldest is from Monday\./);
	});

	it("says the two things that matter most on a phone", async () => {
		const said: Said = { figures: [{ key: "late", words: "2 orders late", tone: "wrong" }] };
		await open({ room: { ...ROOM, memory: 0.96 } }, { said, phone: true });
		await waitFor(() => assert.equal(line()?.textContent, "2 orders lateMemory 96%"));
	});

	it("isn't there for a person who sees nothing of it, but has another plugin's part", async () => {
		await open({}, { there: false, said: { figures: [{ key: "late", words: "2 orders late", tone: "wrong" }] } });
		await waitFor(() => assert.equal(line()?.textContent, "2 orders late"));
	});
});

describe("the details", () => {
	it("tell each figure, and since when the machine is away", async () => {
		await open({ room: { ...ROOM, at: ago(20.6), away: true } });
		await press();
		for (const part of [
			"1.4 on 8 processors",
			"60%",
			"41%",
			"The machine can't be read. The figures are from 20 minutes ago.",
		])
			assert.ok(details().includes(part), `${part} in ${details()}`);
	});

	it("tell each sign-in with its time, and why one isn't known", async () => {
		const logins = [
			{ name: "ada", left: 0.18, backAt: ago(-3 * 24 * 60), seenAt: ago(1) },
			{ name: "shop", left: 1, backAt: ago(-4 * 24 * 60), seenAt: ago(400) },
			{ name: "old", left: null, backAt: null, seenAt: ago(3000) },
		];
		await open({ allowance: { at: ago(2), problem: null, logins } });
		await waitFor(() => assert.match(line()?.textContent ?? "", /AI 59%, more /));
		await press();
		assert.match(details(), /ada18%.?Full again: [^·]*shop100%.?as of 6 hours agoold.*not known: it began anew/);
	});

	it("say what is wrong with the place that tells the allowance", async () => {
		await open({ allowance: { at: null, problem: "away", logins: [] } });
		await waitFor(() => assert.match(line()?.textContent ?? "", /AI not known$/));
		await press();
		assert.match(details(), /The file that tells it can't be read\./);
	});
});

describe("the page of its own", () => {
	it("has every figure", async () => {
		await open({}, { isOnItsPage: true });
		await page!.screen.findByText("1.4 on 8 processors");
		await page!.screen.findByText("41%");
	});

	it("says that the machine wasn't read yet", async () => {
		const room = { at: null, away: true, load: null, processors: null, memory: null, disk: null };
		await open({ room }, { isOnItsPage: true });
		await page!.screen.findByText("The machine couldn't be read yet.");
	});
});
