// The plugin's texts people read: the buttons' states, what goes wrong, and the settings.

import { dictatePlugin } from "./plugin.ts";

export const messages = dictatePlugin.messages({
	en: {
		start: "Dictate",
		starting: "Starting the microphone",
		stop: "Stop dictating",
		finishing: "Writing what you said",
		noMicrophone: "Microphone not available. Allow it for this page (it needs https or localhost).",
		noService: "The speech server isn't reachable.",
		lost: "Dictation stopped: the speech server connection closed.",
		incomplete: "The last words didn't arrive. Your text is kept.",
		notSent: "Not sent: the last words didn't arrive. Your text is kept; send again.",
		writtenNotSent: "Not sent: your text is kept; send again.",
		read: "Read answers aloud",
		readOn: "Stop reading answers aloud",
		readWaiting: "Reading aloud is on. Tap to hear it on this page.",
		reading: "Reading aloud. Tap to stop.",
		notReached: "Not read aloud: the speech server isn't reachable.",
		notRead: "Not read aloud: the speech server refused it. Check the voice and language in your settings.",
		readingGroup: "Reading aloud",
		showReading: "Reading button",
		showReadingHint: "A button in the message box that reads the agent's answers aloud. Without it nothing is read.",
		voice: "Voice",
		language: "Language",
		speed: "Speed",
		speedOf: (speed: number) => `${speed}×`,
		standard: "Default",
		noServer:
			"Dictation and reading aloud show once a speech server answers. The page of this plugin, under Plugins, says how to get one.",
		sample: (setting: string) => `Play a sample: ${setting}`,
		noSample: "No sample: the speech server isn't reachable or refused it.",
	},
});
