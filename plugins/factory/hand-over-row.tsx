// Whether the chats of the factory's project hand their work to it, as a switch in the settings. A factory right in Pi has
// no project of its own: there chats stay as they are, and nothing is to switch.

import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, useWorkspace, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { OnSwitch } from "../shared/on-switch.tsx";
import type { MayConfigure } from "./access.ts";
import { messages } from "./messages.ts";

/** What the row reads of Pi: its id. */
const PI = ["info"] as const;

export function HandOverRow({
	on,
	line,
	workspace,
	may,
}: {
	readonly on: boolean;
	/** What it does, with what is shipped where that differs. */
	readonly line: string;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const pi = useWorkspace(PI_WORKSPACE, PI);
	if (pi.kind !== "ready" || pi.held.data.info.workspace === workspace) return null;
	if (may === undefined)
		return <ValueRow description={line} label={t("chatsHandOver")} value={t(on ? "on" : "off")} />;
	return (
		<OnSwitch
			line={line}
			may={may}
			name={t("chatsHandOver")}
			on={on}
			turn={(chatsHandOver, ctx) => may.changeSettings({ chatsHandOver }, ctx)}
		/>
	);
}
