// The Board while it has no line: it still looks, or what will show up here and how to begin.

import { EmptyState, Text } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Loop } from "./contract.ts";
import { messages } from "./messages.ts";

/** Before the first look at GitHub is done. */
export function Looking() {
	const { t } = useMessages(messages);
	return (
		<EmptyState.Root data-factory-looking="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{t("emptyLookingTitle")}</EmptyState.Title>
					<Text role="status">{t("emptyLooking")}</Text>
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}

/** Nothing on the Board: what will show up here, and how to begin. */
export function Empty({
	on,
	label,
	maySwitch,
}: {
	/** The loops that are on. */
	readonly on: readonly Loop[];
	readonly label: string;
	readonly maySwitch: boolean;
}) {
	const { t } = useMessages(messages);
	const begin = () => {
		if (on.length === 0) return t(maySwitch ? "emptyOff" : "emptyReader");
		return on.some(({ loop }) => loop === "code") ? t("emptyIssues", label) : t("emptyPulls");
	};
	return (
		<EmptyState.Root data-factory-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{t("emptyTitle")}</EmptyState.Title>
					<Text>{begin()}</Text>
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
