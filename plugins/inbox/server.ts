// The plugin on the server: the request type the agents' `ask` raises, the tools kind's switch (a value per thing, the
// harness's `serveToolSwitches`), and the open questions, followed until their answer reached the agent that asked
// (`store.ts`). A session removed for good takes its questions with it.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { ASK_SWITCHES, ChoiceQuestion, QuestionsKind } from "./contract.ts";
import { QuestionStore } from "./own.server.ts";
import { inboxPlugin } from "./plugin.ts";
import { serveQuestions } from "./session-questions.ts";
import { serveStore } from "./store.ts";

/** The ask tools' switches, a value per thing (`switchesValue`). */
const QuestionSwitches = inboxPlugin.thingValue(QuestionsKind, "switches", switchesValue(ASK_SWITCHES));

export default defineFacet((host, self) => {
	serveRequestTypes(self, [ChoiceQuestion]);
	serveToolSwitches(host, QuestionsKind, ASK_SWITCHES, QuestionSwitches);
	serveStore(host);
	serveQuestions(host);
	self.contribute(SessionRemoved, async (session, ctx) => {
		await (await ctx.get(QuestionStore, {})).forget({ session }, ctx);
	});
});
