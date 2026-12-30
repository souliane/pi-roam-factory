// What a ready-made text's files still lack, said so that whoever changed it can do just that.

const unmarked = (file: string) => file.replace(/^<!--.*-->\n+/, "");

/** The first lines that text `number` may begin with. */
function marksOf(number: number): readonly string[] {
	if (number === 1) return ["<!-- Text 1 -->"];
	return ["yes", "no"].map((is) => `<!-- Text ${number}. Does more by itself than text ${number - 1}: ${is} -->`);
}

/**
 * `file`: templates/<name>.md. `former`: its files in templates/former/, the oldest first. `main`: the file where this
 * branch left `main`; `undefined`: it wasn't there.
 */
export function lacking(name: string, file: string, former: readonly string[], main: string | undefined) {
	const path = `templates/${name}.md`;
	const number = former.length + 1;
	const isKept = unmarked(former.at(-1) ?? "") === unmarked(main ?? "");
	if (main !== undefined && unmarked(main) !== unmarked(file) && !isKept) {
		const kept = `templates/former/${name}.${number}.md`;
		const copy = `git show origin/main:plugins/loops/${path} > plugins/loops/${kept}`;
		const marks = marksOf(number + 1).join(" or with ");
		return `${path} changed. Keep what main has (${copy}), begin ${path} with ${marks}, and run npm run templates.`;
	}
	for (const [at, each] of [...former, file].entries()) {
		const marks = marksOf(at + 1);
		if (!marks.some((mark) => each.startsWith(`${mark}\n`))) {
			const which = at < former.length ? `templates/former/${name}.${at + 1}.md` : path;
			return `${which} has to begin with ${marks.join(" or with ")}.`;
		}
	}
	return undefined;
}
