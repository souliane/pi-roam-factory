// The plugin on the page: a list's view and settings, the loops of a place for other pages, the card of a result, and the
// texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf, RefreshIcon, requestForm, thingPage } from "@earendil-works/pi-roam/v1/web";
import { LoopNews, LoopsKind } from "./contract.ts";
import { LoopsAt } from "./contract.web.ts";
import { LOOPS_READ, LoopsAtPlace } from "./loops-at.tsx";
import { LoopsScreen, LoopsSettings, SETTINGS_READ } from "./loops-view.tsx";
import { messages } from "./messages.ts";
import { NewsCard } from "./news-card.tsx";
import { loopsPlugin } from "./plugin.ts";

/** The one view of a list. */
export const LoopsView = loopsPlugin.view("loops");

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(LoopsAt, LoopsAtPlace)]);
	thingPage(self, LoopsKind, {
		title: messages.message("kindTitle"),
		icon: RefreshIcon,
		views: [
			{ id: LoopsView, title: messages.message("view"), area: "main", component: LoopsScreen, read: LOOPS_READ },
		],
		settings: { component: LoopsSettings, read: SETTINGS_READ },
	});
	requestForm(self, LoopNews, NewsCard, { icon: RefreshIcon });
});
