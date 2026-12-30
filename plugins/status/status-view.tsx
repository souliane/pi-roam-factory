// The status line as a thing: its view, with every figure.

import { Stack } from "@earendil-works/elanor-react";
import type { ThingViewProps } from "@earendil-works/pi-roam/v1/web";
import { useNow } from "../shared/now.ts";
import styles from "../shared/page.module.css";
import type { StatusKind } from "./contract.ts";
import { MachineAndAllowanceDetails, type STATUS_READ } from "./own-part.tsx";

export function StatusScreen({ held }: ThingViewProps<typeof StatusKind, typeof STATUS_READ, undefined>) {
	const now = useNow();
	return (
		<div className={styles.page}>
			<Stack align="stretch" gap="large">
				<MachineAndAllowanceDetails {...held.data} now={now} />
			</Stack>
		</div>
	);
}
