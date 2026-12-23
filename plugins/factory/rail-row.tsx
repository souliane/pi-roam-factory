// A place of the factory's own in the coding app's rail: how much waits there for a person, without opening it.

import { Text } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailRow, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { isFigures } from "./figures.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { FactoryPlace } from "./place.ts";

/** The place's row. */
export const FACTORY_ROWS: CodingRailRow = { kind: FactoryPlace.name, line: Waiting };

function Waiting({ row }: { readonly row: RailRow }) {
	const { t } = useMessages(messages);
	if (row.kind !== "workspace" || row.presence.kind !== "present") return null;
	const { summary } = row.presence;
	if (!isFigures(summary) || summary.waiting === 0) return null;
	return <Text className={styles.quiet}>{t("railWaiting", summary.waiting)}</Text>;
}
