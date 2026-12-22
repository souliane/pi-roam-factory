// Which files of a change people may see: pages, styles, words and pictures. A review has to look at those.

import type { ChangedFile } from "./weakened.ts";
import { isTestFile } from "./weakened.ts";

const MOST = 30;

/** Files that are pages, styles or words by their kind. */
const BY_KIND =
	/\.(html?|jinja2?|j2|hbs|ejs|erb|haml|pug|twig|liquid|vue|svelte|astro|tsx|jsx|css|s[ac]ss|less|po|ftl)$/i;
/** Words for people, and pictures, by where they lie. */
const BY_PLACE =
	/(^|\/)(locales?|i18n|translations?|messages)\/.*\.(json|ya?ml|ts|js)$|(^|\/)(static|public|assets|images?|icons)\/.*\.(svg|png|jpe?g|webp|gif|ico|js|ts)$/i;
/** Code that writes a page, by its name. */
const BY_NAME = /(^|\/)(templates?|pages?|views?|components?|layouts?)(\/.*|[._-][^/]*)?\.(js|ts|mjs|php|rb)$/i;

export function whatPeopleSee(files: readonly ChangedFile[]): readonly string[] {
	const isVisible = ({ name }: ChangedFile) =>
		!isTestFile(name) && (BY_KIND.test(name) || BY_PLACE.test(name) || BY_NAME.test(name));
	return files
		.filter(isVisible)
		.map(({ name }) => name)
		.slice(0, MOST);
}
