// What a loop's agent can reach on its machine. It reads what strangers write, by itself, so a person should know it before
// they switch one on: above all when it works as the very user that runs Pi.

import { Notice } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { useMessages, useThings } from "@earendil-works/pi-roam/v1/web";
import { type NearestDefaults, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { messages } from "./messages.ts";

const DEVICE = { kind: ThisDevice } as const;

/** Warns when a loop that works at `location` (`null`: where new sessions start) is the user that runs Pi. */
export function ReachNote({
	workspace,
	location,
}: {
	readonly workspace: WorkspaceId;
	readonly location: Pick<Location, "machine"> | null;
}) {
	const { t } = useMessages(messages);
	const devices = useThings(workspace, DEVICE);
	const nearest = useNearestDefaults(workspace);
	if (devices.kind !== "ready") return null;
	const pis: ReadonlySet<string> = new Set(devices.rows.map(({ thing }) => thing));
	const machine = location?.machine ?? startMachine(nearest);
	// A new session starts on Pi's own machine where nobody chose another.
	if (machine === undefined || (machine !== null && !pis.has(machine))) return null;
	return (
		<Notice.Root live={false} semantic="warning">
			<Notice.Icon />
			<Notice.Title>{t("asPi")}</Notice.Title>
		</Notice.Root>
	);
}

/** The machine new sessions start on; `null`: nobody chose one, `undefined`: not known. */
function startMachine(nearest: NearestDefaults): MachineId | null | undefined {
	if (nearest.kind !== "ready") return undefined;
	const location = nearest.defaults?.location ?? null;
	if (location === null) return null;
	return location.kind === "folder" ? location.location.machine : location.machine;
}
