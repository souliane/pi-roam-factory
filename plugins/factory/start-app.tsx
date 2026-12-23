// Where an owner chooses that Pi opens with Factory: Pi's own setting, which only an owner has.

import { Link } from "@earendil-works/elanor-react";
import { RowNote, Sentence, slot, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, meRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { useModalRouteHref } from "@earendil-works/pi-roam/v1/web/kit";
import { messages } from "./messages.ts";

const PREFERENCES = meRoute.format({ kind: "preferences" });

export function StartAppLine() {
	const { t } = useMessages(messages);
	const me = useMe();
	const href = useModalRouteHref();
	if (me?.kind !== "person" || !me.owner) return null;
	const setting = (
		<Link href={href(MeModalRoute, PREFERENCES)} key="setting">
			{t("startAppSetting")}
		</Link>
	);
	return (
		<RowNote>
			<Sentence slots={[setting]} text={t("startApp", slot(0))} />
		</RowNote>
	);
}
