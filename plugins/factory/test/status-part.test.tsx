// What the factories add to the status line: over all of them in the line, each by itself in the details.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { waitFor } from "@testing-library/dom";
import type { Said } from "../../status/contract.web.ts";
import { FACTORY_PART } from "../status-part.tsx";
import { type Shown, shown, state, VIEWER } from "./page-kit.tsx";
import { ago } from "./sample.ts";

let on: Shown | undefined;
afterEach(async () => {
	await on?.page.close(context);
	on = undefined;
});

const { component: Factories } = FACTORY_PART;

function Line({ figures, details }: Said) {
	return (
		<>
			<ul>
				{figures.map(({ key, tone, words }) => (
					<li data-tone={tone} key={key}>
						{words}
					</li>
				))}
			</ul>
			<div data-details="">{details?.(() => undefined)}</div>
		</>
	);
}

const said = () =>
	[...document.querySelectorAll("li")].map((figure) => `${figure.dataset.tone}: ${figure.textContent}`);

async function open(now = state(), options: Parameters<typeof shown>[1] = {}): Promise<Shown> {
	on = await shown(now, {
		...options,
		draws: <Factories now={Date.now()}>{(all) => <Line {...all} />}</Factories>,
	});
	return on;
}

it("says what is at work, what waits and what failed, to a reader too", async () => {
	const figures = { working: 2, waiting: 1, failing: 3 };
	const { page } = await open(state({ figures }), { ticks: VIEWER });
	await waitFor(() =>
		assert.deepEqual(said(), ["calm: 2 at work", "tight: 1 waits for you", "wrong: 3 loops failed"]),
	);
	const link = page.screen.getByRole<HTMLAnchorElement>("link", { name: "Factory" });
	assert.match(link.href, /\/t\//);
	assert.match(
		document.querySelector("[data-details]")?.textContent ?? "",
		/2 at work · 1 waits for you · 3 loops failed/,
	);
});

it("says that everything stands still, for as long as it does", async () => {
	await open(state({ pause: { text: "The allowance is used up.", until: ago(-30) } }));
	await waitFor(() => assert.deepEqual(said(), ["calm: 0 at work", "tight: Stands still"]));
	assert.match(document.querySelector("[data-details]")?.textContent ?? "", /The allowance is used up\./);
	await on!.page.close(context);
	await open(state({ pause: { text: "The allowance is used up.", until: ago(5) } }));
	await waitFor(() => assert.deepEqual(said(), ["calm: 0 at work"]));
});

it("says nothing without a factory", async () => {
	await open(state(), { factories: [] });
	await waitFor(() => assert.ok(document.querySelector("ul") !== null));
	assert.deepEqual(said(), []);
});
