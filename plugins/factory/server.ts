// The plugin on the server: the store with its jobs, the kinds over it, and the question it asks.

import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveRequestTypes, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveChatRule } from "./chat-rule-server.ts";
import { ENGINE, EngineInUse } from "./engine-call.ts";
import { Factories } from "./factories.ts";
import { serveFactory } from "./factory-server.ts";
import { serveFacts } from "./facts.ts";
import { takeOldCardsBack } from "./old-cards.ts";
import { OldQuestion } from "./old-question.ts";
import { servePictureStore } from "./picture-store.ts";
import { servePlace } from "./place-server.ts";
import { FactoryQuestion } from "./question.ts";
import { serveQuestions, serveReports } from "./reports-server.ts";
import { serveScoreCard } from "./score-server.ts";
import { serveSkillStore } from "./skill-store.ts";
import { serveStepHistory } from "./step-history-server.ts";
import { serveStepStore } from "./step-store.ts";
import { serveStore } from "./store.ts";

export default defineFacet((host, self) => {
	serveRequestTypes(self, [FactoryQuestion, OldQuestion]);
	host.serve(EngineInUse, { compose: (brought) => brought.at(-1)?.value ?? ENGINE });
	serveSelections(host, [Factories]);
	serveChatRule(host);
	serveStore(host);
	serveFacts(host);
	serveStepStore(host);
	serveStepHistory(host);
	serveSkillStore(host);
	serveScoreCard(host);
	servePictureStore(host);
	serveFactory(host);
	servePlace(host);
	takeOldCardsBack(host);
	serveReports(host);
	serveQuestions(host);
});
