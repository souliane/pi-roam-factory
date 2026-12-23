// The list on page stand-ins: its groups, adding, ticking off, changing and moving, and the button that opens it beside a chat.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet, epochOf } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { Components, componentOf, PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { SessionSideProvider, TranscriptEntryLink } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import { type From, type Item, TodoKind } from "../contract.ts";
import { OpenCount } from "../open-count.tsx";
import web from "../web.tsx";

const pi = ids.workspace("pi");
const LIST = ids.thing("todo", TodoKind);

let page: PageStandIns | undefined;
afterEach(async () => {
	await page?.close(context);
	page = undefined;
});

function Page() {
	return <PageView current page={usePageView()} />;
}

const item = (number: number, text: string, over: Partial<Item> = {}): Item => ({
	item: number,
	text,
	state: "open",
	who: "",
	waitsFor: "",
	doneWhen: "",
	proof: "",
	links: [],
	from: null,
	changedAt: epochOf(number),
	...over,
});

/** Opens the list with `items`; `more`: what the app beside it brings. */
async function open(
	items: Item[],
	ticks: readonly string[] = ["read", "write"],
	more: readonly { readonly name: string; readonly facet: typeof web }[] = [],
): Promise<PageStandIns> {
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "editor",
				things: [{ thing: LIST, kind: TodoKind.name, name: "To-do list", ticks: [...ticks] }],
			},
			serve: [
				standIn(TodoKind, ({ self, answer }) => ({
					items: () => standInValue(items).watch(self),
					add: (args, ctx) => answer("add", args, ctx) as never,
					change: (args, ctx) => answer("change", args, ctx) as never,
					move: (args, ctx) => answer("move", args, ctx) as never,
					remove: (args, ctx) => answer("remove", args, ctx) as never,
				})),
			],
			answers: ({ method }) => (method === "add" ? [9] : null),
			builtIns: ["things", "transcript", "mentions", "preferences"],
			facets: [{ name: "souliane.todo", facet: web }, ...more],
			address: `/w/${pi}/t/${LIST}`,
		},
		context,
	);
	page.render(<Page />);
	await waitFor(() => assert.ok(document.querySelector("[data-todo]") !== null));
	return page;
}

const sent = () =>
	page!.log.calls
		.filter(({ contract }) => contract === TodoKind.name)
		.map(({ method, args }) => [method, args] as const);

const shown = () =>
	[...document.querySelectorAll("[data-todo-item]")].map((line) => line.textContent?.replace(/\s+/g, " ").trim());

it("shows what waits for a person first, then what is at work, and what is done folded", async () => {
	const { user, screen } = await open([
		item(1, "Write it down"),
		item(2, "Merge", { state: "working", who: "core", doneWhen: "tests pass" }),
		item(3, "Choose a name", { state: "asks", waitsFor: "Ada" }),
		item(4, "Old", { state: "done", proof: "commit 1a2b3c4" }),
	]);
	assert.deepEqual(shown(), ["Choose a nameWaits for Ada", "MergeWith coreDone when tests pass", "Write it down"]);
	await user.click(await screen.findByRole("button", { name: "Done (1)" }));
	assert.equal(shown().at(-1), "Oldcommit 1a2b3c4");
});

/** The app's part that knows a message's address. */
const entryLinks = defineFacet((_host, self) => {
	self.contribute(Components, [
		componentOf(TranscriptEntryLink, ({ session, conversation, entry, children }) =>
			children(`/${session}/${conversation}/${entry}`),
		),
	]);
});

it("links to what there is to read, and to the message it comes from where the app can show one", async () => {
	const from = { session: ids.session("s1"), conversation: ids.conversation("1"), entry: 7 as From["entry"] };
	const items = [item(1, "Merge", { links: [{ title: "Pull request 12", url: "https://example.com/12" }], from })];
	const links = () =>
		[...document.querySelectorAll("[data-todo-item] a")].map((a) => [a.textContent, a.getAttribute("href")]);
	const pull = ["Pull request 12", "https://example.com/12"];
	const { screen } = await open(items, ["read"], [{ name: "test.links", facet: entryLinks }]);
	await screen.findByRole("link", { name: "Message" });
	assert.deepEqual(links(), [pull, ["Message", "/s1/1/7"]]);
	await page!.close(context);
	await open(items);
	assert.deepEqual(links(), [pull]);
});

it("adds by hand, one after the other", async () => {
	const { user, screen } = await open([]);
	await screen.findByText(/^Nothing to do/);
	const field = await screen.findByRole("textbox", { name: "What is to do?" });
	await user.type(field, "  Call the bank {Enter}");
	await waitFor(() => assert.deepEqual(sent(), [["add", { items: [{ text: "Call the bank" }] }]]));
	await waitFor(() => assert.equal((field as HTMLInputElement).value, ""));
});

it("ticks off, and takes it back", async () => {
	const { user, screen } = await open([item(1, "a"), item(2, "b", { state: "done" })]);
	await user.click(await screen.findByRole("checkbox", { name: "Done: a" }));
	await waitFor(() => assert.deepEqual(sent(), [["change", { changes: [{ item: 1, state: "done" }] }]]));
	await user.click(await screen.findByRole("button", { name: "Done (1)" }));
	await user.click(await screen.findByRole("checkbox", { name: "Not done yet: b" }));
	await waitFor(() => assert.deepEqual(sent().at(-1), ["change", { changes: [{ item: 2, state: "open" }] }]));
});

it("changes, moves and removes one", async () => {
	const { user, screen } = await open([item(1, "a"), item(2, "b")]);
	await user.click(await screen.findByRole("button", { name: "Change: a" }));
	await user.click(await screen.findByRole("button", { name: "Down" }));
	await waitFor(() => assert.deepEqual(sent().at(-1), ["move", { item: 1, before: null }]));
	await user.click(await screen.findByRole("button", { name: "Cancel" }));
	await user.click(await screen.findByRole("button", { name: "Change: b" }));
	await user.type(await screen.findByRole("textbox", { name: "Who is on it" }), "Ada{Enter}");
	await waitFor(() => assert.deepEqual(sent().at(-1), ["change", { changes: [{ item: 2, who: "Ada" }] }]));
	await user.click(await screen.findByRole("button", { name: "Change: b" }));
	await user.click(await screen.findByRole("button", { name: "Up" }));
	await waitFor(() => assert.deepEqual(sent().at(-1), ["move", { item: 2, before: 1 }]));
	await user.click(await screen.findByRole("button", { name: "Remove" }));
	await waitFor(() => assert.deepEqual(sent().at(-1), ["remove", { item: 2 }]));
});

it("is only to look at for a reader", async () => {
	const { screen } = await open([item(1, "a")], ["read"]);
	assert.deepEqual(shown(), ["a"]);
	assert.ok(screen.queryByRole("textbox") === null);
	assert.ok(screen.queryByRole("button", { name: "Change: a" }) === null);
});

it("a button beside a chat says how much is to do, and opens the list", async () => {
	const { user, screen, render } = await open([
		item(1, "a"),
		item(2, "b", { state: "asks" }),
		item(3, "c", { state: "done" }),
	]);
	const opened: unknown[] = [];
	const side = { area: "a", open: (what: unknown) => void opened.push(what) };
	render(
		<SessionSideProvider value={side}>
			<OpenCount focus={() => {}} insert={() => {}} where={{ session: pi } as never} />
		</SessionSideProvider>,
	);
	await user.click(await screen.findByRole("button", { name: "To-do list: 2 to do, 1 for you" }));
	assert.deepEqual(opened, [LIST]);
});
