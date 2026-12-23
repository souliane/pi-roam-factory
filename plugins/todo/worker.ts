// The plugin on a session's worker: the tools, and what the agents always know of the nearest list.

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationId } from "@earendil-works/pi-roam/v1/worker";
import { SessionSettings, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { type Item, TodoKind } from "./contract.ts";
import { mainHint, ownHint } from "./hint.ts";
import { todoPlugin } from "./plugin.ts";
import { TOOLS, todoTools } from "./tools.ts";

export default defineFacet((host) => {
	contribute(host, todoPlugin.id("part"), (self) => {
		const settings = self.registry(SessionSettings);
		/** The session's settings, once they are known. */
		const known = () => (settings.value?.known === true ? settings.value : undefined);
		const nameOf = (conversation: ConversationId) => known()?.conversations.get(conversationKey(conversation))?.name;
		/** What `conversation` is told of `items`. */
		const hint = (items: readonly Item[], conversation: ConversationId) => {
			if (known()?.main === conversationKey(conversation)) return mainHint(items, TOOLS);
			const name = nameOf(conversation);
			return name === undefined ? undefined : ownHint(items, name, TOOLS);
		};
		thingHarness(self, TodoKind, (things, { here }) => {
			const nearest = things.at(-1);
			return {
				description:
					"The to-do list people see beside the chat: what is at work, what waits for whom, what comes next.",
				tools: todoTools({
					here,
					nearest: nearest?.thing,
					nameOf: ({ conversationId }) => nameOf(conversationId),
				}),
				prompt: [
					{
						key: "todo",
						render: ({ conversationId }) => {
							const items = nearest?.ref.items?.value;
							return items === undefined || conversationId === undefined
								? undefined
								: hint(items, conversationId);
						},
					},
				],
			};
		});
	});
});
