// A list's own view.

import type { ThingViewProps } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { adderOf } from "./access.ts";
import type { LoopsKind } from "./contract.ts";
import styles from "./loops.module.css";
import type { LOOPS_READ } from "./loops-at.tsx";
import { LoopsList } from "./loops-list.tsx";

export function LoopsScreen({ workspace, held }: ThingViewProps<typeof LoopsKind, typeof LOOPS_READ, undefined>) {
	const { data, can } = held;
	const [said, say] = useState<string>();
	return (
		<div className={styles.page}>
			<LoopsList
				adder={adderOf(can.configure)}
				loops={data.loops}
				may={can.switch}
				mayConfigure={can.configure}
				said={said}
				say={say}
				workspace={workspace}
			/>
		</div>
	);
}
