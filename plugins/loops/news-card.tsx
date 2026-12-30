// What a loop has for a person, in the Inbox: a link to what it handed in; what they may want next, each a tap, or their
// own words, both of which go to the session that wrote it; the way there; and a button that puts it away. A card from
// before it took an answer has the links and that button alone.

import { Button, ButtonLink, Field, Link, Notice, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { SessionId, Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useLinks, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { listedAs } from "../inbox/contract.ts";
import { useTakesPresses } from "../inbox/contract.web.ts";
import shared from "../shared/page.module.css";
import { IN_CODING } from "./coding-link.ts";
import type { LoopNews } from "./contract.ts";
import styles from "./loops.module.css";
import { messages } from "./messages.ts";

type Props = RequestFormProps<Static<typeof LoopNews.input>, Static<typeof LoopNews.answer>>;

export function NewsCard(props: Props) {
	const { input, status, mine } = props;
	const { t } = useMessages(messages);
	const { said, link, suggestions } = input;
	const answered = [mine?.suggestion, mine?.words].filter(Boolean).join(" — ");
	return (
		<Stack align="stretch" data-loop-news="" gap="medium">
			{said === undefined ? null : <Text className={shared.said}>{said}</Text>}
			<TheResult {...props} />
			{link === undefined ? null : <WhatCame url={link} />}
			{status === "resolved" && answered !== "" ? (
				<Text className={shared.said}>{t("newsAnswered", answered)}</Text>
			) : null}
			{suggestions === undefined ? null : <Answer {...props} suggestions={suggestions} />}
		</Stack>
	);
}

/** The way to its document; on a card that takes no answer all else it has stands beside that. */
function TheResult(props: Props) {
	const { workspace, input } = props;
	const { t } = useMessages(messages);
	const links = useLinks();
	const { document, suggestions } = input;
	if (document === null && suggestions !== undefined) return null;
	return (
		<Stack className={shared.choices} direction="row" gap="small" wrap="wrap">
			{document === null ? null : (
				<ButtonLink href={links.href({ kind: "thing", workspace, thing: document })}>{t("newsOpen")}</ButtonLink>
			)}
			{suggestions === undefined ? <TheSession {...props} /> : null}
			{suggestions === undefined ? <Seen {...props} isHeld={false} /> : null}
		</Stack>
	);
}

/** An issue or a pull request, as an agent named it: shown with its host. */
function WhatCame({ url }: { readonly url: string }) {
	const listed = listedAs({ label: url, url });
	return listed === undefined ? null : (
		<Link className={shared.said} href={listed.url} rel="noopener noreferrer" target="_blank">
			{listed.label.replace("https://", "")}
		</Link>
	);
}

/** The way to the session. It goes some days after its run: the link shows only while there is one to open. */
function TheSession({ input: { document, said, session, suggestions } }: Pick<Props, "input">) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const there: SessionId | null = useWorkspace(session ?? undefined, INFO).kind === "ready" ? session : null;
	if (there === null) return null;
	const hasFailed = document === null && said === undefined;
	return (
		<ButtonLink
			hierarchy={hasFailed && suggestions === undefined ? "primary" : "secondary"}
			href={links.href({ kind: "workspace", workspace: there }, IN_CODING)}
		>
			{t(hasFailed ? "newsSession" : "newsTalk")}
		</ButtonLink>
	);
}

/** What a person may answer: a suggestion, their own words, or both in one. */
function Answer(props: Props & { readonly suggestions: readonly string[] }) {
	const { request, suggestions, refreshing, pending, failed, answer, draft, setDraft } = props;
	const { t } = useMessages(messages);
	const takesPresses = useTakesPresses(request);
	const [words, setWords] = useState(() => draft?.words ?? "");
	if (!(props.canAnswer || refreshing)) return <TheSession {...props} />;
	const isOff = !(props.canAnswer && takesPresses) || pending;
	const own = words.trim();
	const send = (suggestion?: string) =>
		void answer({ ...(suggestion === undefined ? {} : { suggestion }), ...(own === "" ? {} : { words: own }) });
	return (
		<Stack align="stretch" gap="medium">
			{suggestions.map((each) => (
				<Button
					className={styles.suggestion}
					disabled={isOff}
					hierarchy="secondary"
					key={each}
					onClick={() => send(each)}
				>
					{each}
				</Button>
			))}
			<form
				onSubmit={(event) => {
					event.preventDefault();
					if (!isOff && own !== "") send();
				}}
			>
				<Stack align="start" gap="small">
					<Field.Root className={styles.field}>
						<Field.Label>{t("newsOwn")}</Field.Label>
						<TextArea
							disabled={pending}
							maxLength={4000}
							onValueChange={(next: string) => {
								setWords(next);
								setDraft({ words: next });
							}}
							rows={2}
							value={words}
						/>
						<Field.Description>{t("newsAlong")}</Field.Description>
					</Field.Root>
					<Stack className={shared.choices} direction="row">
						<Button disabled={isOff || own === ""} pending={pending} type="submit">
							{t("newsSend")}
						</Button>
					</Stack>
				</Stack>
			</form>
			{failed ? (
				<Notice.Root live={false} semantic="negative">
					<Notice.Icon />
					<Notice.Title role="alert">{t("newsFailed")}</Notice.Title>
				</Notice.Root>
			) : null}
			<Stack className={shared.choices} direction="row" gap="small" wrap="wrap">
				<TheSession {...props} />
				<Seen {...props} isHeld={own !== ""} />
			</Stack>
			{own === "" ? null : <Text role="status">{t("newsUnread")}</Text>}
		</Stack>
	);
}

/** Puts the card away; `isHeld`: there are words that nobody would read then. */
function Seen({ request, canAnswer, refreshing, pending, answer, isHeld }: Props & { readonly isHeld: boolean }) {
	const { t } = useMessages(messages);
	const takesPresses = useTakesPresses(request);
	if (!(canAnswer || refreshing)) return null;
	const isOff = !(canAnswer && takesPresses) || isHeld;
	return (
		<Button disabled={isOff} hierarchy="secondary" onClick={() => void answer({})} pending={pending && !isHeld}>
			{t("newsSeen")}
		</Button>
	);
}

/** Read for whether the session is there at all. */
const INFO = [] as const;
