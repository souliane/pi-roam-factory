// Reading aloud in the person's settings, drawn from the plugin's own contributions: the voice, its language and its
// speed with a sample each, whether the button shows, and one line instead of it all without a speech server.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { RowList, useMessageText, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PreferenceViews } from "@earendil-works/pi-roam/v1/web/preferences";
import { waitFor, within } from "@testing-library/dom";
import { CHANGED, listed, rowsIn } from "../../shared/test/few-settings.ts";
import { ReadingLanguage, ReadingVoice, ShowReading } from "../preferences.ts";
import { pageVoice } from "../voice.ts";
import dictatePage from "../web.tsx";
import { Audio, installFakes, removeFakes } from "./fakes.ts";
import { serviceStandIn } from "./service-stand-in.ts";

let page: PageStandIns | undefined;

afterEach(async () => {
	await page?.close(context);
	page = undefined;
	pageVoice.close();
	removeFakes();
});

/** The plugin's rows, as the settings draw them. */
function Rows() {
	const text = useMessageText();
	return (
		<RowList>
			{(useRegistry(PreferenceViews) ?? []).map(({ preference, title, description, component: Row }) => (
				<Row
					description={description === undefined ? undefined : text(description)}
					key={preference.name}
					label={text(title)}
				/>
			))}
		</RowList>
	);
}

async function open({ reachable = true, voice = null as string | null, language = null as string | null } = {}) {
	const service = serviceStandIn();
	service.reachable = reachable;
	const p = await pageStandIns(
		{
			tree: { workspace: ids.workspace("pi"), kind: ids.kind("pi.things.pi"), name: "Root" },
			serve: [service.standIn],
			builtIns: ["things", "transcript", "preferences"],
			facets: [{ name: "souliane.dictate", facet: dictatePage }],
			preferences: [
				[ReadingVoice, voice],
				[ReadingLanguage, language],
			],
		},
		context,
	);
	page = p;
	installFakes();
	p.render(<Rows />);
	const choice = (name: string) => p.screen.findByRole("combobox", { name: new RegExp(`^${name}`) });
	const shows = (name: string, value: string) => p.screen.findByRole("combobox", { name: `${name} ${value}` });
	/** The values offered; picks `value` when given. */
	const offered = async (name: string, value?: string) => {
		await p.user.click(await choice(name));
		const list = await p.screen.findByRole("listbox");
		const options = within(list).getAllByRole("option");
		const labels = options.map((option) => option.textContent);
		if (value === undefined) await p.user.keyboard("{Escape}");
		else await p.user.click(options[labels.indexOf(value)]!);
		await waitFor(() => assert.ok(p.screen.queryByRole("listbox") === null));
		return labels;
	};
	const sample = async () => p.user.click(await p.screen.findByRole("button", { name: "Play a sample" }));
	return { p, service, shows, offered, sample };
}

it("offers the voices, the languages the voice speaks and the speeds, each kept at once", async () => {
	const { shows, offered } = await open();
	await shows("Voice", "Default");
	await shows("Speed", "1×");
	assert.deepEqual(await offered("Language"), ["Default", "English", "Deutsch"]);
	assert.deepEqual(await offered("Voice", "One, Ben"), ["Default", "One, Ann", "One, Ben", "Two, Cat"]);
	await shows("Voice", "One, Ben");
	await offered("Language", "Deutsch");
	await shows("Language", "Deutsch");
	await offered("Speed", "1.5×");
	await shows("Speed", "1.5×");
});

it("leaves the language to the server when the new voice doesn't speak it", async () => {
	const { shows, offered } = await open({ voice: "one-B", language: "de" });
	await shows("Language", "Deutsch");
	await offered("Voice", "One, Ann");
	await shows("Voice", "One, Ann");
	await shows("Language", "Deutsch");
	await offered("Voice", "Two, Cat");
	await shows("Language", "Default");
	assert.deepEqual(await offered("Language"), ["Default", "English"]);
});

it("plays a sample of the settings as they are, one in place of the other", async () => {
	const { service, shows, sample } = await open({ voice: "one-B", language: "de" });
	await shows("Voice", "One, Ben");
	await sample();
	await waitFor(() => assert.equal(Audio.playing.length, 1));
	assert.deepEqual(service.samples, [{ voice: "one-B", language: "de", speed: 1 }]);
	await sample();
	await waitFor(() => assert.equal(service.samples.length, 2));
	await waitFor(() => assert.equal(Audio.playing.length, 1));
});

it("hides the button for good", async () => {
	const { p } = await open();
	const shown = await p.screen.findByRole("switch", { name: /Reading button/ });
	assert.equal(shown.getAttribute("aria-checked"), "true");
	await p.user.click(shown);
	await waitFor(() => assert.equal(shown.getAttribute("aria-checked"), "false"));
	const [call] = p.log.calls.filter(({ method }) => method === "set");
	assert.match(JSON.stringify(call), new RegExp(ShowReading.name));
});

it("says in one line how to get a speech server while none answers, and shows the settings once one does", async () => {
	const { p, service, shows } = await open({ reachable: false, voice: "one-B" });
	await p.screen.findByText(/show once a speech server answers/);
	for (const name of ["Reading button", "Voice", "Language", "Speed"])
		await waitFor(() => assert.ok(p.screen.queryByText(name) === null, name));
	service.reachable = true;
	globalThis.dispatchEvent(new Event("focus"));
	await shows("Voice", "One, Ben");
	assert.ok(p.screen.queryByText(/show once a speech server answers/) === null);
});

it("says so when a sample can't be had", async () => {
	const { p, service, sample } = await open();
	// Each of the four rows has its answer: a later one would hide it.
	await waitFor(() => assert.equal(service.asked, 4));
	service.reachable = false;
	await sample();
	await p.screen.findByText("No sample: the speech server isn't reachable or refused it.");
	assert.equal(Audio.playing.length, 0);
});

it("has the rows that the list says", async () => {
	const { p } = await open();
	await p.screen.findByRole("combobox", { name: /^Voice/ });
	const rows = await rowsIn(document.body, (fold) => p.user.click(fold));
	assert.deepEqual(rows, listed("dictate: preferences", rows), CHANGED);
});
