// The phone's part of the status line, the plugin Status: only while a message couldn't go out, since then nobody hears of
// what waits.

import { Stack, Text } from "@earendil-works/elanor-react";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Said, StatusPart } from "../status/contract.web.ts";
import { MyPhone } from "./contract.ts";
import { messages } from "./messages.ts";

const NOTHING: Said = { figures: [] };
const MINE = ["mine"] as const;
const NO_PARAMS = {};

const PhoneInStatus: StatusPart["component"] = ({ children }) => {
	const { t } = useMessages(messages);
	const hold = useHeld(MyPhone, NO_PARAMS, MINE);
	const failure = hold.kind === "ready" ? hold.held.data.mine.failure : "";
	if (failure === "") return children(NOTHING);
	return children({
		figures: [{ key: "phone", tone: "wrong", words: t("statusSilent") }],
		details: () => (
			<Stack align="stretch" data-phone-in-status="" gap="xxSmall">
				<Text>{t("statusSilent")}</Text>
				<Text>{failure}</Text>
				<Text>{t("statusWhere")}</Text>
			</Stack>
		),
	});
};

export const PHONE_PART: StatusPart = { name: "souliane.phone.failure", order: 60, component: PhoneInStatus };
