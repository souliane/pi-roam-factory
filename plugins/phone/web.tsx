// The plugin on the page: the server's settings for an admin, a section in each person's own settings, and the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { PhoneServerKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { MyPhoneSection, SETTINGS_READ, ServerSettings } from "./settings.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	thingPage(self, PhoneServerKind, {
		title: messages.message("kindTitle"),
		icon: ChatBubbleIcon,
		views: [],
		configuration: true,
		settings: { component: ServerSettings, read: SETTINGS_READ },
	});
	preferenceSection(self, {
		name: "phone",
		title: messages.message("mineTitle"),
		icon: ChatBubbleIcon,
		component: MyPhoneSection,
	});
});
