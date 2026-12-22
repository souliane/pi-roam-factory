// The row above the app: a new chat, the sessions, the Inbox and the other factories, one press each.

import { ButtonLink } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ChatBubbleIcon,
	EditSquareIcon,
	homePath,
	InboxIcon,
	useLinkHref,
	useLinks,
	useMessages,
	ViewAgendaIcon,
} from "@earendil-works/pi-roam/v1/web";
import { IN_CODING, INBOX, newChat } from "./app-links.ts";
import { FactoryApp } from "./factories.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";

export function Areas({ place, several }: { readonly place: WorkspaceId | undefined; readonly several: boolean }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const href = useLinkHref();
	if (place === undefined) return null;
	const at = { kind: "workspace", workspace: place } as const;
	return (
		<nav aria-label={t("appAreas")} className={styles.areas}>
			<ButtonLink hierarchy="tertiary" href={links.href(at, newChat(place))} iconStart={<EditSquareIcon />}>
				{t("newChat")}
			</ButtonLink>
			<ButtonLink hierarchy="tertiary" href={links.href(at, IN_CODING)} iconStart={<ChatBubbleIcon />}>
				{t("sessions")}
			</ButtonLink>
			<ButtonLink hierarchy="tertiary" href={links.href(at, INBOX)} iconStart={<InboxIcon />}>
				{t("inbox")}
			</ButtonLink>
			{several ? (
				<ButtonLink hierarchy="tertiary" href={href(homePath(["~all"], FactoryApp))} iconStart={<ViewAgendaIcon />}>
					{t("allFactories")}
				</ButtonLink>
			) : null}
		</nav>
	);
}
