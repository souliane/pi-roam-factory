// The way into one of the factory's sessions. Once its agent is done a session has left the lists, and Pi shows nothing of
// it until it is restored: so the way there restores it first, as a press on it in Pi's archive does.

import { Link } from "@earendil-works/elanor-react";
import { ArchivedPlace, type SessionId } from "@earendil-works/pi-roam/v1";
import {
	type Destination,
	ErrorLine,
	useAction,
	useHeld,
	useLinks,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { TextButton } from "./text-button.tsx";

/** Read for whether it is there at all. */
const NOTHING = [] as const;
const PARENT = ["parent"] as const;

export type SessionWay = {
	/** Whether it stands in the lists, so that a plain link gets there. */
	readonly isListed: boolean;
	/** Restores one that left them and goes to it; left out: it didn't, it is deleted, or the reader may not. */
	readonly restore: ((to: Destination) => void) | undefined;
	readonly error: string | undefined;
};

/** How the reader gets into `session`; `null`: there is none. */
export function useSessionWay(session: SessionId | null | undefined): SessionWay {
	const id = session ?? undefined;
	const there = useWorkspace(id, NOTHING);
	const left = id !== undefined && there.kind === "unavailable" ? { workspace: id } : undefined;
	const away = useHeld(ArchivedPlace, left, PARENT);
	const place = useWorkspace(away.kind === "ready" ? away.held.data.parent : undefined, NOTHING);
	const held = place.kind === "ready" ? place.held : undefined;
	const move = held?.can.move;
	const action = useAction(held);
	const links = useLinks();
	const restore =
		id === undefined || move === undefined
			? undefined
			: (to: Destination) =>
					action.run(async (ctx) => {
						await move.archiveWorkspace({ workspace: id, archived: false }, ctx);
						links.open({ kind: "workspace", workspace: id }, to);
					});
	return { isListed: there.kind === "ready", restore, error: action.error };
}

/** A link to `session`, shown as `to` shows it. */
export function SessionLink({
	session,
	to,
	onlyIfThere = false,
	children,
}: {
	readonly session: SessionId | undefined;
	readonly to: Destination;
	/** Whether there is nothing while the reader can't get there. */
	readonly onlyIfThere?: boolean;
	readonly children: string;
}) {
	const links = useLinks();
	const { isListed, restore, error } = useSessionWay(session);
	if (session === undefined || (onlyIfThere && !(isListed || restore))) return null;
	return (
		<>
			{restore === undefined ? (
				<Link href={links.href({ kind: "workspace", workspace: session }, to)}>{children}</Link>
			) : (
				<TextButton onPress={() => restore(to)} says={children}>
					{children}
				</TextButton>
			)}
			<ErrorLine text={error} />
		</>
	);
}
