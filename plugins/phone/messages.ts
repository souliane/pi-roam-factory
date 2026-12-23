// The plugin's texts people read, and the one a phone shows.

import { phonePlugin } from "./plugin.ts";

export const messages = phonePlugin.messages({
	en: {
		// An admin's settings of the server.
		kindTitle: "Phone messages",
		tickConfigure: "See and change the server that sends to phones",
		help: "Pi can tell people's phones how many things wait in their Inbox, through an ntfy server, yours or a public one. Each person then writes a topic in their own settings, under Phone. The message links to the Inbox if Pi has a public address.",
		address: "ntfy server",
		addressLine: "Such as https://ntfy.example.com. Another address forgets the access token.",
		noAddress:
			"Write an https address such as https://ntfy.example.com, and nothing after it. Without https, others could read the token and the topics on the way; only a server on this machine itself may do without.",
		token: "Access token",
		tokenLine: "If the server asks for one. It only needs to write to the topics people choose here.",
		tokenKept:
			"One is kept, and nobody sees it again. Another one takes its place; to take it away, empty the address and write it again.",
		noToken: "This is no access token: it has no spaces and at most 500 characters.",

		// A person's own settings.
		mineTitle: "Phone",
		mineHelp:
			"Your phone says when something waits for you in the Inbox: how many things and a link, never what they are. Once for each thing, at most every ten minutes, no reminders.",
		noServer: "An admin of Pi has to choose an ntfy server first, in Pi's Settings under Phone messages.",
		topic: "Topic",
		topicLine:
			"The one you follow in the ntfy app on your phone; without one nothing is sent. Treat it like a password: where the server lets anybody in, whoever knows it reads your messages and can send you some.",
		topicWrong: "A topic has at most 64 letters, digits, _ and -, no spaces.",
		notReady: "It needs a server and a topic first.",
		test: "Send a test",
		testSent: "Sent. It should be on your phone now.",

		// What went wrong.
		refused:
			"The ntfy server refuses it. An admin of Pi has to give it an access token that may write to this topic.",
		answered: (status: number) => `The ntfy server answers with the error ${status}.`,
		unreachable: "The ntfy server can't be reached.",
		broken: "Something went wrong here; Pi's log says what.",

		// On the phone.
		waiting: (count: number) => (count === 1 ? "1 thing waits for you" : `${count} things wait for you`),
		testing: "This is a test. Your phone hears from Pi.",
	},
});
