// What a loop has for a person, in the Inbox: a link to what it handed in, one to the session that wrote it, to talk
// about it or to see why it failed, and a button that puts it away.

import { Button, ButtonLink, Stack } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useLinks, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useTakesPresses } from "../inbox/contract.web.ts";
import { IN_CODING } from "./coding-link.ts";
import type { LoopNews } from "./contract.ts";
import styles from "./loops.module.css";
import { messages } from "./messages.ts";

type Props = RequestFormProps<Static<typeof LoopNews.input>, Static<typeof LoopNews.answer>>;

export function NewsCard(props: Props) {
	const { workspace, input } = props;
	const { t } = useMessages(messages);
	const links = useLinks();
	const { document, session } = input;
	// A session goes some days after its run: the link shows only while there is one to open.
	const there = useWorkspace(session ?? undefined, INFO).kind === "ready" && session !== null;
	return (
		<Stack className={styles.choices} data-loop-news="" direction="row" gap="small" wrap="wrap">
			{document === null ? null : (
				<ButtonLink href={links.href({ kind: "thing", workspace, thing: document })}>{t("newsOpen")}</ButtonLink>
			)}
			{there ? (
				<ButtonLink
					hierarchy={document === null ? "primary" : "secondary"}
					href={links.href({ kind: "workspace", workspace: session }, IN_CODING)}
				>
					{t(document === null ? "newsSession" : "newsTalk")}
				</ButtonLink>
			) : null}
			<Seen {...props} />
		</Stack>
	);
}

/** Puts the card away. */
function Seen({ request, canAnswer, refreshing, pending, answer }: Props) {
	const { t } = useMessages(messages);
	const takesPresses = useTakesPresses(request);
	if (!(canAnswer || refreshing)) return null;
	const isOff = !(canAnswer && takesPresses);
	return (
		<Button disabled={isOff} hierarchy="secondary" onClick={() => void answer({})} pending={pending}>
			{t("newsSeen")}
		</Button>
	);
}

/** Read for whether the session is there at all. */
const INFO = [] as const;
