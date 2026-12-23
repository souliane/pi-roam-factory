// A person can do nothing with an id: what the server, git or GitHub says is shown without the ones of Pi Roam.

const ID = /\s*["'“(]?\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b["'”)]?/gi;

/** `text` without Pi Roam's ids, each with the quotes or brackets around it. */
export function withoutIds(text: string): string {
	return text.replace(ID, "").trim();
}
