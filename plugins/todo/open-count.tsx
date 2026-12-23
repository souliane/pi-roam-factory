// The button below a session's message field: what waits for the person, else how much is to do. It opens the list beside
// the chat. Nothing where the session has no list.

import { Button } from "@earendil-works/elanor-react";
import { idOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { TaskAltIcon, useMessages, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { type TodoId, TodoKind } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./todo.module.css";

const READ = ["items"] as const;

export function OpenCount({ where }: ComposerButtonProps) {
	return where.session === undefined ? null : <InSession session={where.session} />;
}

function InSession({ session }: { readonly session: WorkspaceId }) {
	const listed = useThings(session, { kind: TodoKind });
	// The nearest one, as the agents take it.
	const row = listed.kind === "ready" ? listed.rows.at(-1) : undefined;
	const list = row === undefined ? undefined : idOf(TodoKind, row);
	return list === undefined ? null : <Count list={list} session={session} />;
}

function Count({ session, list }: { readonly session: WorkspaceId; readonly list: TodoId }) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	const held = useThing(TodoKind, session, list, READ);
	if (held.kind !== "ready" || side === undefined) return null;
	const open = held.held.data.items.filter(({ state }) => state !== "done").length;
	const asking = held.held.data.items.filter(({ state }) => state === "asks").length;
	return (
		<Button
			aria-label={t("openList", open, asking)}
			className={styles.count}
			data-todo-open=""
			hierarchy="tertiary"
			onClick={() => side.open(list)}
		>
			<TaskAltIcon />
			{asking === 0 ? t("open", open) : t("forYou", asking)}
		</Button>
	);
}
