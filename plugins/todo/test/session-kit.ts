// A real session whose agent takes given steps, for the tests on a whole server.
import { BACKGROUND_CONTEXT as context, type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	type PagePerson,
	type TestServer,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

/** One step of the model: a script it runs, or the words that end its run. */
export type Step = { readonly script: string } | string;

/** A session in Pi whose model takes `steps` in turn, and its address on the page. */
export async function sessionTaking(
	server: TestServer,
	by: PagePerson,
	steps: readonly Step[],
): Promise<{ readonly session: SessionId; readonly path: string }> {
	const home = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const script = steps.map((step) =>
		typeof step === "string" ? step : callAnswer("codemode", { code: step.script }),
	);
	const provider = await testModelProvider(server, { workspace: home, by, script }, context);
	const session = await server.host.root(async (ctx) => {
		const spec = {
			workspace: home,
			name: "Errands",
			input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } as const },
			by: { kind: "person", person: by.person } as const,
		};
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, spec, ctx)).workspace);
	}, context);
	return { session, path: `/w/${home}/${session}` };
}
