// A press among links, looking like one of them.

import type { ReactNode } from "react";
import styles from "./pages.module.css";

export function TextButton({
	says,
	onPress,
	children,
}: {
	/** What it does and to what, for a screen reader. */
	readonly says: string;
	readonly onPress: () => void;
	readonly children: ReactNode;
}) {
	return (
		<button aria-label={says} className={styles.textButton} onClick={onPress} type="button">
			{children}
		</button>
	);
}
