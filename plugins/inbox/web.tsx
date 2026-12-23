// The plugin on the page: the question card (`ChoiceForm`, for the transcript, the Inbox and the sheet), a settled
// question in the transcript (`InboxAnswerBody`), the tools kind's Settings (`switchesPage`: its one switch) and the
// texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, ForumIcon, HowToVoteIcon, requestForm } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { InboxAnswerBody } from "./answer-entry.tsx";
import { ChoiceForm } from "./choice-form.tsx";
import { ASK_SWITCHES, ChoiceQuestion, InboxAnswer, QuestionsKind } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	// The typed box stays mounted while the card refreshes: what the person is writing is not lost.
	requestForm(self, ChoiceQuestion, ChoiceForm, { icon: HowToVoteIcon, keepDraft: true });
	entryRenderer(self, InboxAnswer, InboxAnswerBody);
	switchesPage(self, QuestionsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: ForumIcon,
		switches: ASK_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: { ask: { label: messages.message("toolAsk") } },
	});
});
