// The two buttons depend on a speech server: none, and no word about it, while none answers; both once one does, on the
// real composer with the plugin's own page facet.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { insertText, type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { Composer } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import dictatePage from "../web.tsx";
import { installFakes, removeFakes } from "./fakes.ts";
import { serviceStandIn } from "./service-stand-in.ts";

const pi = ids.workspace("pi");

let page: PageStandIns | undefined;

afterEach(async () => {
	await page?.close(context);
	page = undefined;
	removeFakes();
});

/** A page with a message box, its speech server there or not. */
async function open(reachable: boolean) {
	const service = serviceStandIn();
	service.reachable = reachable;
	const p = await pageStandIns(
		{
			tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root" },
			serve: [service.standIn],
			builtIns: ["things", "transcript", "preferences"],
			facets: [{ name: "souliane.dictate", facet: dictatePage }],
		},
		context,
	);
	page = p;
	installFakes();
	const sent: string[] = [];
	p.render(
		<Composer
			draft="start"
			send={async (parts) => {
				sent.push(parts.join(""));
			}}
			slots={["controls"]}
			where={{ workspace: pi }}
		/>,
	);
	return { p, service, sent };
}

const buttons = () => document.querySelectorAll("[data-dictate], [data-read]").length;

it("shows no button and says nothing while no speech server answers, and writing goes on", async () => {
	const { p, service, sent } = await open(false);
	await waitFor(() => assert.ok(service.asked > 0));
	const field = await waitFor(() => {
		const found = document.querySelector<HTMLElement>("[data-message]");
		assert.ok(found !== null);
		return found;
	});
	await p.user.click(field);
	insertText(field, "Still here.");
	await p.user.keyboard("{Enter}");
	await waitFor(() => assert.deepEqual(sent, ["Still here."]));
	assert.equal(buttons(), 0);
	assert.ok(p.screen.queryByRole("alert") === null);

	service.reachable = true;
	globalThis.dispatchEvent(new Event("focus"));
	await waitFor(() => assert.equal(buttons(), 2));
});

it("shows both buttons when one answers", async () => {
	const { p } = await open(true);
	await waitFor(() => assert.equal(buttons(), 2));
	await p.screen.findByRole("button", { name: "Dictate" });
	await p.screen.findByRole("button", { name: "Read answers aloud" });
});
