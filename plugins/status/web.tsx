// The plugin on the page: the line itself on every page, the registry other plugins bring their parts to, and its settings.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { InfoIcon, pageHold, thingPage } from "@earendil-works/pi-roam/v1/web";
import { StatusKind } from "./contract.ts";
import { StatusParts } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { OWN_PART, STATUS_READ } from "./own-part.tsx";
import { statusPlugin } from "./plugin.ts";
import { StatusLineHold } from "./status-line.tsx";
import { SETTINGS_READ, StatusScreen, StatusSettings } from "./status-view.tsx";

/** The one view of the status line. */
export const StatusView = statusPlugin.view("line");

export default defineFacet((host, self) => {
	host.serve(StatusParts, {
		compose: (brought) => brought.map(({ value }) => value).toSorted((a, b) => a.order - b.order),
	});
	self.contribute(Translations, messages.translations);
	self.contribute(StatusParts, OWN_PART);
	thingPage(self, StatusKind, {
		title: messages.message("kindTitle"),
		icon: InfoIcon,
		views: [
			{
				id: StatusView,
				title: messages.message("kindTitle"),
				area: "main",
				component: StatusScreen,
				read: STATUS_READ,
			},
		],
		settings: { component: StatusSettings, read: SETTINGS_READ },
	});
	pageHold(self, StatusLineHold);
});
