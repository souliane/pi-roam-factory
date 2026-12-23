// An admin's settings, the ntfy server and its access token, and each person's own: their topic, a test, and what went wrong.

import { Button, Notice, Stack, Text } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	RowList,
	RowNote,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { SavedField } from "../shared/saved-field.tsx";
import { isAToken, MyPhone, type PhoneServerKind, serverIn, TOPIC_FORM } from "./contract.ts";
import { messages } from "./messages.ts";

/** What an admin's settings read. */
export const SETTINGS_READ = ["sender"] as const;

export function ServerSettings({ held }: ThingSettingsProps<typeof PhoneServerKind, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const { address, hasToken } = held.data.sender;
	const may = held.can.configure;
	if (may === undefined) return null;
	return (
		<Stack align="stretch" data-phone-server="" gap="small">
			<RowNote>{t("help")}</RowNote>
			<RowList>
				<SavedField
					description={t("addressLine")}
					isWide
					label={t("address")}
					owner={may}
					problem={(text) => (serverIn(text) !== undefined ? undefined : t("noAddress"))}
					save={(text, ctx) => may.setAddress({ address: text }, ctx)}
					value={address}
				/>
				{address === "" ? null : (
					<SavedField
						description={t(hasToken ? "tokenKept" : "tokenLine")}
						isSecret
						isWide
						label={t("token")}
						owner={may}
						problem={(text) => (text === "" || isAToken(text) ? undefined : t("noToken"))}
						save={(token, ctx) => may.setToken({ token }, ctx)}
						value=""
					/>
				)}
			</RowList>
		</Stack>
	);
}

const MINE = ["mine"] as const;
const NOTHING = {};

export function MyPhoneSection() {
	const { t } = useMessages(messages);
	const hold = useHeld(MyPhone, NOTHING, MINE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const [isSent, setIsSent] = useState(false);
	if (held === undefined) return null;
	const { topic, hasServer, failure } = held.data.mine;
	const test = async () => {
		setIsSent(false);
		setIsSent((await action.run((ctx) => held.plain.test(ctx))).kind === "done");
	};
	return (
		<Stack align="stretch" data-my-phone="" gap="small">
			<RowNote>{t(hasServer ? "mineHelp" : "noServer")}</RowNote>
			<RowList>
				<SavedField
					description={t("topicLine")}
					isWide
					label={t("topic")}
					owner={held}
					problem={(text) => (new RegExp(TOPIC_FORM).test(text) ? undefined : t("topicWrong"))}
					save={(text, ctx) => held.plain.setTopic({ topic: text }, ctx)}
					value={topic}
				/>
			</RowList>
			{failure === "" ? null : (
				<Notice.Root data-phone-failure="" live={false} semantic="warning">
					<Notice.Icon />
					<Notice.Title>{failure}</Notice.Title>
				</Notice.Root>
			)}
			{topic === "" || !hasServer ? null : (
				<Stack align="start" gap="xSmall">
					<Button hierarchy="secondary" onClick={() => void test()} pending={action.pending}>
						{t("test")}
					</Button>
					{isSent ? <Text role="status">{t("testSent")}</Text> : null}
					<ErrorLine text={action.error} />
				</Stack>
			)}
		</Stack>
	);
}
