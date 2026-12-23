// The settings people have to understand are few (`settings.txt`, which the plugins' tests hold to what is really there).
// A longer list needs a line in the commit for each new one: `Setting: <its name in the list>: <why, and which one went>`.

/** The names of the rows on each page, and of the keys in each file. */
export type Settings = Readonly<Record<string, readonly string[]>>;

/** The list as it is written: `factory: page | Merging`, a line each. */
export function settingsIn(text: string): Settings {
	const lines = text
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => line.split(" | "));
	const parts = new Set(lines.map(([part = ""]) => part));
	const namesOf = (part: string) => lines.filter(([own]) => own === part).map(([, ...name]) => name.join(" | "));
	return Object.fromEntries([...parts].map((part) => [part, namesOf(part)]));
}

/** One sentence for each setting that is new, where there are more than before and fewer of them have a reason than that. */
export function moreSettings(before: Settings | null, after: Settings | null, messages: string): readonly string[] {
	if (before === null || after === null) return [];
	return Object.entries(after).flatMap(([part, names]) => {
		const old = before[part] ?? [];
		const fresh = names.filter((name) => !old.includes(name));
		const more = names.length - old.length;
		const missing = fresh.filter((name) => !hasReason(name, messages));
		// One that was only named anew stands among the new ones: it owes no reason.
		if (more <= fresh.length - missing.length) return [];
		return missing.map(
			(name) =>
				`A setting more in ${part} (${names.length}, ${old.length} before). Can the code decide it, or does an old one ` +
				`go? Else say in the message: Setting: ${name}: <why>`,
		);
	});
}

function hasReason(name: string, messages: string): boolean {
	const start = `Setting: ${name}: `;
	return messages.split("\n").some((line) => line.startsWith(start) && line.slice(start.length).trim().length >= 10);
}
