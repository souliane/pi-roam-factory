// The links of a question's card. Each says which host it leads to: on a phone nobody can hover to see its address.

import { Link, Stack } from "@earendil-works/elanor-react";
import type { QuestionLink } from "./contract.ts";
import styles from "./link-list.module.css";

export function LinkList({ links }: { readonly links: readonly QuestionLink[] }) {
	return (
		<Stack direction="row" gap="small" wrap="wrap">
			{links.map(({ label, url }) => (
				<Link className={styles.link} href={url} key={url} rel="noopener noreferrer" target="_blank" title={url}>
					<Words label={label} url={url} />
				</Link>
			))}
		</Stack>
	);
}

/** A link's words and the host `url` leads to, as the browser reads it, unless the words already begin with it. */
function Words({ label, url }: QuestionLink) {
	const { host } = new URL(url);
	// Then the host has to be read first: a right-to-left letter further on would turn the whole address around.
	if (label === host || label.startsWith(`${host}/`)) return <bdi dir="ltr">{label}</bdi>;
	return (
		<>
			<bdi>{label}</bdi> <bdi className={styles.host}>{`(${host})`}</bdi>
		</>
	);
}
