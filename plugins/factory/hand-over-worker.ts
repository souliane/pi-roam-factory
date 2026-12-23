// A chat in a factory's project, on its worker: closes what could change code, and tells the agent what to do instead. The
// hook is in every session of Pi, by an extension that is always there.

import { contribute, type defineFacet } from "@earendil-works/pi-roam/v1";
import { defineExtension, type PromptSection, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { ChatRule } from "./chat-rule.ts";
import { Guard } from "./hand-over-hook.ts";
import { CHATS } from "./instructions.generated.ts";
import { factoryPlugin } from "./plugin.ts";
import { SECTION } from "./stored-standing.ts";

type Host = Parameters<Parameters<typeof defineFacet>[0]>[0];

export function closeChats(host: Host): void {
	contribute(host, factoryPlugin.id("chats"), (part) => {
		const { session, host: worker } = part.registry(WorkerRuntime).value;
		// Through the worker itself: a question outlives the call it was asked for, whose context alone would carry a host.
		const guard = new Guard((context) =>
			worker.root(async (ctx) => (await ctx.get(ChatRule, { session })).standing({}, ctx), context),
		);
		const section: PromptSection = {
			key: SECTION,
			render: async ({ shown }, context) => {
				const wasShown = async () => shown[SECTION] !== undefined;
				return (await guard.turn(wasShown, context)) === "chat" ? CHATS.trim() : undefined;
			},
		};
		part.contribute(HarnessPlugins, [
			defineExtension({ name: factoryPlugin.id("chats"), sections: [section], hooks: [guard.hook()] }),
		]);
	});
}
