// The plugin's server in the pictures: it only tells what the walk wrote down, `FACTORY_TOLD`, and hands over the pictures in
// the folder `FACTORY_SEEN`. The walk puts it in the place of `server.ts` in a copy of the plugin.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { allow, constant, defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, serveSelections, thingServer } from "@earendil-works/pi-roam/v1/server";
import { FactoryKind } from "../../contract.ts";
import { Factories } from "../../factories.ts";
import { FactoryQuestion } from "../../question.ts";
import { StepHistory } from "../../step-history.ts";
import { METHODS } from "../members.ts";

const told = () => JSON.parse(process.env.FACTORY_TOLD ?? "{}");

export default defineFacet((host, self) => {
	serveRequestTypes(self, [FactoryQuestion]);
	serveSelections(host, [Factories]);
	host.serve(StepHistory, () => ({ steps: constant(told().history), given: constant([]) }), {
		admit: () => constant(allow({})),
	});
	const picture = async (args: { readonly picture: string }) => ({
		mime: "image/png",
		content: new Uint8Array(readFileSync(join(process.env.FACTORY_SEEN ?? "", `${args.picture}.png`))),
	});
	const nothing = async () => null as never;
	thingServer(host, FactoryKind, {
		implement: () =>
			Object.fromEntries([
				...Object.keys(told().kind).map((name) => [name, () => constant(told().kind[name])]),
				...METHODS.map((name) => [name, nothing]),
				["picture", picture],
			]) as never,
	});
});
