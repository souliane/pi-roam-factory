// One message to an ntfy server.

import { messages } from "./messages.ts";

const LONGEST_MS = 10_000;

/** The texts as the server writes them: it doesn't know its reader's language. */
export const say = messages.in(undefined);

/** Sends `message` to `topic`, `click` opens at a press on it; answers why it didn't go out, `""`: it did. */
export async function send(
	{ server, token }: { readonly server: string; readonly token: string },
	note: { readonly topic: string; readonly message: string; readonly click?: string },
): Promise<string> {
	// biome-ignore lint/plugin: what is wrong on the way there is one thing to its reader, and is said
	try {
		const { status, body } = await fetch(server, {
			method: "POST",
			headers: token === "" ? {} : { authorization: `Bearer ${token}` },
			body: JSON.stringify(note),
			// Followed, a redirect would take the topic to a server nobody chose.
			redirect: "manual",
			signal: AbortSignal.timeout(LONGEST_MS),
		});
		await body?.cancel();
		if (status >= 200 && status < 300) return "";
		return status === 401 || status === 403 ? say("refused") : say("answered", status);
	} catch {
		return say("unreachable");
	}
}
