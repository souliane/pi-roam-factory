// The plugin on the page: a factory's view, settings and making step, the card of its questions, and the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	appView,
	HowToVoteIcon,
	PublishedWithChangesIcon,
	requestForm,
	thingPage,
	workspacePage,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows } from "@earendil-works/pi-roam/v1/web/coding";
import { StatusParts } from "../status/contract.web.ts";
import { FACTORY_SETTINGS, factoryRoute } from "./app-route.ts";
import { CodeQuestionCard, CodeQuestionLine } from "./code-question-card.tsx";
import { CodeQuestion } from "./code-sync.ts";
import { factoryCommands } from "./commands.tsx";
import { FactoryKind } from "./contract.ts";
import { FactoryApp } from "./factories.ts";
import { FactoryAppView } from "./factory-app.tsx";
import { FactoryMake } from "./factory-make.tsx";
import { FactorySettings, SETTINGS_READ } from "./factory-settings.tsx";
import { FactoryScreen, VIEW_READ } from "./factory-view.tsx";
import { mentionFactory } from "./mention-page.ts";
import { messages } from "./messages.ts";
import { FactoryPlace } from "./place.ts";
import { FactoryQuestion } from "./question.ts";
import { QuestionCard, QuestionLine } from "./question-card.tsx";
import { FACTORY_ROWS } from "./rail-row.tsx";
import { FACTORY_PART } from "./status-part.tsx";
import { FactoryView, partRoute } from "./view-route.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	thingPage(self, FactoryKind, {
		title: messages.message("kindTitle"),
		icon: PublishedWithChangesIcon,
		views: [
			{
				id: FactoryView,
				title: messages.message("view"),
				area: "main",
				component: FactoryScreen,
				route: partRoute,
				read: VIEW_READ,
			},
		],
		settings: { component: FactorySettings, read: SETTINGS_READ },
		make: { component: FactoryMake },
	});
	workspacePage(self, FactoryPlace, {
		title: messages.message("kindTitle"),
		icon: PublishedWithChangesIcon,
		make: { component: FactoryMake },
	});
	appView(self, {
		id: FactoryApp,
		title: messages.message("kindTitle"),
		icon: PublishedWithChangesIcon,
		component: FactoryAppView,
		route: factoryRoute,
		settingsPiece: FACTORY_SETTINGS,
	});
	self.contribute(CodingRailRows, [FACTORY_ROWS]);
	factoryCommands(self);
	self.contribute(StatusParts, FACTORY_PART);
	requestForm(self, FactoryQuestion, QuestionCard, { icon: HowToVoteIcon, description: QuestionLine });
	mentionFactory(self);
	requestForm(self, CodeQuestion, CodeQuestionCard, { icon: HowToVoteIcon, description: CodeQuestionLine });
});
