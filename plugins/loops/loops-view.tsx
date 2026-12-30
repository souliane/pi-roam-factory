// A list's own view.

import type { ThingViewProps } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "../shared/page.module.css";
import type { LoopsKind } from "./contract.ts";
import { HeldList, type LOOPS_READ } from "./loops-at.tsx";

export function LoopsScreen({ workspace, held }: ThingViewProps<typeof LoopsKind, typeof LOOPS_READ, undefined>) {
	const [said, say] = useState<string>();
	return (
		<div className={styles.page}>
			<HeldList held={held} said={said} say={say} workspace={workspace} />
		</div>
	);
}
