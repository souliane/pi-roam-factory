// The plugin on the page: the list's view, its button below a session's message field, and the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { TaskAltIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { TodoKind, TodoView } from "./contract.ts";
import { messages } from "./messages.ts";
import { OpenCount } from "./open-count.tsx";
import { todoPlugin } from "./plugin.ts";
import { TODO_READ, TodoScreen } from "./todo-view.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "footer", part: todoPlugin.id("open"), component: OpenCount });
	thingPage(self, TodoKind, {
		title: messages.message("kindTitle"),
		icon: TaskAltIcon,
		views: [{ id: TodoView, title: messages.message("view"), area: "main", component: TodoScreen, read: TODO_READ }],
	});
});
