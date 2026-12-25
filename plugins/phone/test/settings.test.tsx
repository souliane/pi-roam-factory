// Both settings on page stand-ins: an admin's server with its token, and a person's own phone.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type PersonId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	type StandIn,
	standIn,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { CHANGED, listed, rowsIn } from "../../shared/test/few-settings.ts";
import { MyPhone, PhoneServerKind } from "../contract.ts";
import { MyPhoneSection } from "../settings.tsx";
import { PHONE_PART } from "../status-part.tsx";
import web from "../web.tsx";

const pi = ids.workspace("pi");
const THING = ids.thing("server", PhoneServerKind);
const ADDRESS = "https://ntfy.example.com";

let page: PageStandIns | undefined;
afterEach(async () => {
	await page?.close(context);
	page = undefined;
});

function Page() {
	return <PageView current page={usePageView()} />;
}

const { component: Phone } = PHONE_PART;

/** The status line as the plugin Status draws it, in short. */
function InStatus() {
	return (
		<Phone now={0}>
			{({ figures, details }) => (
				<div data-line="">
					{figures.map(({ key, tone, words }) => `${key} ${tone}: ${words}`).join()}
					{details?.(() => undefined)}
				</div>
			)}
		</Phone>
	);
}

type Sender = { readonly address: string; readonly hasToken: boolean };
type Mine = { readonly topic: string; readonly hasServer: boolean; readonly failure: string };
type Set = { readonly sender?: Partial<Sender>; readonly mine?: Partial<Mine> };

const sent = () =>
	page!.log.calls
		.filter(({ contract }) => contract === PhoneServerKind.name || contract === MyPhone.name)
		.map(({ method, args }) => [method, args]);

async function open(what: "server" | "mine" | "status", { sender, mine }: Set = {}) {
	const phone: StandIn = {
		serve: (host, calls) =>
			host.serve(
				MyPhone,
				(_params, _principal, _admitted, self) => ({
					mine: standInValue<Mine>({
						topic: "mine",
						hasServer: true,
						failure: "",
						...mine,
					}).watch(self),
					setTopic: (args, ctx) =>
						calls.answer({ contract: MyPhone.name, method: "setTopic", args } as never, ctx) as never,
					test: (ctx) => calls.answer({ contract: MyPhone.name, method: "test", args: {} } as never, ctx) as never,
				}),
				{ admit: () => constant(allow({ person: "dana" as PersonId })) },
			),
	};
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				role: "admin",
				things: [{ thing: THING, kind: PhoneServerKind.name, name: "Phone messages", ticks: ["configure"] }],
			},
			serve: [
				phone,
				standIn(PhoneServerKind, ({ self, answer }) => ({
					sender: () => standInValue<Sender>({ address: ADDRESS, hasToken: false, ...sender }).watch(self),
					setAddress: (args, ctx) => answer("setAddress", args, ctx) as never,
					setToken: (args, ctx) => answer("setToken", args, ctx) as never,
				})),
			],
			answers: () => null,
			builtIns: ["things", "preferences"],
			facets: [{ name: "souliane.phone", facet: web }],
			address: `/w/${pi}/t/${THING}/settings`,
		},
		context,
	);
	page.render({ server: <Page />, mine: <MyPhoneSection />, status: <InStatus /> }[what]);
	const there = { server: "[data-phone-server]", mine: "[data-my-phone]", status: "[data-line]" }[what];
	await waitFor(() => assert.ok(document.querySelector(there) !== null));
	return page;
}

describe("the server's settings", () => {
	it("take an address, and only then a token", async () => {
		const { user, screen } = await open("server", { sender: { address: "" } });
		assert.ok(screen.queryByLabelText("Access token") === null);
		const field = await screen.findByRole("textbox", { name: "ntfy server" });
		await user.type(field, "https://ntfy.example.com/topic{Enter}");
		await screen.findByText(/^Write an https address such as/);
		await user.clear(field);
		await user.type(field, `${ADDRESS}{Enter}`);
		await waitFor(() => assert.deepEqual(sent(), [["setAddress", { address: ADDRESS }]]));
	});

	it("send a token away and keep nothing of it on the page", async () => {
		const { user, screen } = await open("server", { sender: { hasToken: true } });
		await screen.findByText(/^One is kept, and nobody sees it again/);
		const field = (await screen.findByLabelText("Access token")) as HTMLInputElement;
		assert.equal(field.type, "password");
		await user.type(field, "two words");
		await screen.findByText(/^This is no access token/);
		await user.clear(field);
		await user.type(field, "tk_good{Enter}");
		await waitFor(() => assert.deepEqual(sent(), [["setToken", { token: "tk_good" }]]));
		await waitFor(() => assert.equal(field.value, ""));
	});
});

describe("a person's own phone", () => {
	it("needs a server and a topic, and says beside the topic that it is like a password", async () => {
		const { user, screen } = await open("mine", { mine: { topic: "", hasServer: false } });
		await screen.findByText(/^An admin of Pi has to choose an ntfy server first/);
		await screen.findByText(/without one nothing is sent. Treat it like a password/);
		assert.ok(screen.queryByRole("button", { name: "Send a test" }) === null);
		const field = await screen.findByRole("textbox", { name: "Topic" });
		await user.type(field, "my phone{Enter}");
		await screen.findByText(/^A topic has at most 64/);
		await user.clear(field);
		await user.type(field, "my-phone{Enter}");
		await waitFor(() => assert.deepEqual(sent(), [["setTopic", { topic: "my-phone" }]]));
	});

	it("is tried, says why a message didn't go out, and its topic is taken away", async () => {
		const { user, screen } = await open("mine", { mine: { failure: "The ntfy server can't be reached." } });
		await screen.findByText("The ntfy server can't be reached.");
		await user.click(await screen.findByRole("button", { name: "Send a test" }));
		await screen.findByText(/^Sent\./);
		const field = await screen.findByRole("textbox", { name: "Topic" });
		await user.clear(field);
		await user.type(field, "{Enter}");
		await waitFor(() =>
			assert.deepEqual(sent(), [
				["test", {}],
				["setTopic", { topic: "" }],
			]),
		);
	});
});

describe("the status line", () => {
	it("says on every page that the phone gets no messages, why, and where to try", async () => {
		await open("status", { mine: { failure: "The ntfy server can't be reached." } });
		await waitFor(() =>
			assert.match(
				document.querySelector("[data-line]")!.textContent!,
				/^phone wrong: Your phone gets no messages.*The ntfy server can't be reached\..*a test in your own settings, under Phone/,
			),
		);
	});

	it("says nothing while all is well", async () => {
		const { screen } = await open("status");
		await new Promise((done) => setTimeout(done, 200));
		assert.equal(document.querySelector("[data-line]")!.textContent, "");
		assert.ok(screen.queryByText(/phone/i) === null);
	});
});

for (const [what, there] of [
	["server", "[data-phone-server]"],
	["mine", "[data-my-phone]"],
] as const)
	it(`has the rows that the list says (${what})`, async () => {
		const { user } = await open(what);
		const rows = await rowsIn(document.querySelector(there)!, (fold) => user.click(fold));
		assert.deepEqual(rows, listed(`phone: ${what}`, rows), CHANGED);
	});
