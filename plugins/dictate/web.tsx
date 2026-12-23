// The plugin on the page: its two buttons beside Send in every composer once a speech server answers, its rows in the person's settings, and its
// texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { DictateButton } from "./dictate-button.tsx";
import { messages } from "./messages.ts";
import { dictatePlugin } from "./plugin.ts";
import { ReadingLanguage, ReadingSpeed, ReadingVoice, ShowReading } from "./preferences.ts";
import { ReadButton } from "./read-button.tsx";
import { LanguageRow, ShowReadingRow, SpeedRow, VoiceRow } from "./settings.tsx";
import { useVoices } from "./speech-server.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "controls", part: dictatePlugin.id("dictate"), component: SpeechButtons });
	const group = messages.message("readingGroup");
	preferenceView(self, {
		preference: ShowReading,
		title: messages.message("showReading"),
		group,
		description: messages.message("showReadingHint"),
		component: ShowReadingRow,
	});
	preferenceView(self, { preference: ReadingVoice, title: messages.message("voice"), group, component: VoiceRow });
	preferenceView(self, {
		preference: ReadingLanguage,
		title: messages.message("language"),
		group,
		component: LanguageRow,
	});
	preferenceView(self, { preference: ReadingSpeed, title: messages.message("speed"), group, component: SpeedRow });
});

/** One part of the composer: on a phone, which shows two parts and hides the rest in More, neither button is lost. */
function SpeechButtons(props: ComposerButtonProps) {
	const voices = useVoices();
	if (!voices) return null;
	return (
		<>
			<DictateButton {...props} />
			<ReadButton focus={props.focus} where={props.where} />
		</>
	);
}
