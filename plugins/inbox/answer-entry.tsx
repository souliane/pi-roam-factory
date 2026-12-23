// A settled question in the asking conversation's transcript (`InboxAnswer`), the body of its message: the transcript
// draws whose it is (the person who answered on the card, else the Inbox), this what they answered and a link to the
// card that asked. The question itself shows only when its card can't be linked to.

import { Link, Stack, Text } from "@earendil-works/elanor-react";
import { checkValue, type RequestView } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { useComponent, useMessages, useRequest } from "@earendil-works/pi-roam/v1/web";
import {
	type EntryRendererProps,
	TranscriptEntryLink,
	type TranscriptEntryLinkProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import type { InboxAnswerData } from "./contract.ts";
import { messages } from "./messages.ts";

export function InboxAnswerBody({ entry }: Pick<EntryRendererProps<InboxAnswerData>, "entry">) {
	const { t } = useMessages(messages);
	const { request, status, text = "", question } = entry.data;
	const { shown } = useRequest(request);
	const linked = useComponent(TranscriptEntryLink) !== undefined;
	const card = linked ? cardOf(shown) : undefined;
	return (
		<Stack align="stretch" gap="xSmall">
			<Text>
				<Outcome status={status} text={text} />
			</Text>
			<Text render={<small />}>
				{card === undefined ? (
					question
				) : (
					<TranscriptEntryLink {...card}>
						{(href) => (
							<Link href={href} title={question} variant="inherit">
								{t("toCard")}
							</Link>
						)}
					</TranscriptEntryLink>
				)}
			</Text>
		</Stack>
	);
}

/** What became of the question, in words. */
function Outcome({ status, text }: { readonly status: InboxAnswerData["status"]; readonly text: string }) {
	const { t } = useMessages(messages);
	if (status === "answered") return text;
	if (status === "withdrawn") return t("takenBack", text);
	return status === "settled" ? t("settled", text) : t(status);
}

/** Where a question's card stands in its conversation; `undefined` until it is read, and for one that stands nowhere. */
function cardOf(view: RequestView | undefined): Omit<TranscriptEntryLinkProps, "children"> | undefined {
	if (!view?.available || !view.conversation) return undefined;
	const { session, key, entry } = view.conversation;
	const id = Number(entry);
	if (checkValue(ConversationKey, key) !== undefined || !Number.isSafeInteger(id) || id < 1) return undefined;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: both were checked above; a request keeps them as plain texts
	const at = { conversation: key, entry: id } as Pick<TranscriptEntryLinkProps, "conversation" | "entry">;
	return { session, ...at };
}
