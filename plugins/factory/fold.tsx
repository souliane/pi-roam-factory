// Something folded behind its title, opened by a press.

import { Collapsible } from "@earendil-works/elanor-react";
import { ExpandMoreIcon } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import styles from "./pages.module.css";

export function Fold({
	title,
	note,
	children,
	heading = (button) => button,
}: {
	readonly title: ReactNode;
	/** What it holds, in a few words below the title. */
	readonly note?: string;
	readonly children: ReactNode;
	readonly heading?: (button: ReactNode) => ReactNode;
}) {
	return (
		<Collapsible.Root>
			{heading(
				<Collapsible.Trigger className={styles.fold}>
					{note === undefined ? (
						title
					) : (
						<span className={styles.stepWords}>
							<span className={styles.title}>{title}</span>
							<span className={styles.quiet}>{note}</span>
						</span>
					)}
					<ExpandMoreIcon />
				</Collapsible.Trigger>,
			)}
			<Collapsible.Panel>{children}</Collapsible.Panel>
		</Collapsible.Root>
	);
}
