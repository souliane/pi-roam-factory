// A session that may be gone: the factory deletes the sessions of finished work after some days.

import type { SessionId } from "@earendil-works/pi-roam/v1";
import { useWorkspace } from "@earendil-works/pi-roam/v1/web";

/** Read for whether it is there at all. */
const NOTHING = [] as const;

/** `session` while the reader can open it. */
export function useOpenSession(session: SessionId | undefined): SessionId | undefined {
	return useWorkspace(session, NOTHING).kind === "ready" ? session : undefined;
}
