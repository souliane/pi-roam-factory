// The status line as a thing: its view, with every figure.

import type { ThingViewProps } from "@earendil-works/pi-roam/v1/web";
import { useNow } from "../shared/now.ts";
import type { StatusKind } from "./contract.ts";
import { MachineAndAllowanceDetails, type STATUS_READ } from "./own-part.tsx";
import styles from "./status.module.css";

export function StatusScreen({ held }: ThingViewProps<typeof StatusKind, typeof STATUS_READ, undefined>) {
	const now = useNow();
	return (
		<div className={styles.page}>
			<div className={styles.details}>
				<MachineAndAllowanceDetails {...held.data} now={now} />
			</div>
		</div>
	);
}
