// The head of a factory's view: its tree, what it does now in one sentence, and the switch.

import { Heading, Stack, Text } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { MaySwitch } from "./access.ts";
import type { FactorySummary } from "./contract.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { PresetSwitch } from "./preset-switch.tsx";

export function FactoryHead({
	figures: { working, waiting },
	preset,
	may,
	settingsHref,
}: {
	readonly figures: FactorySummary;
	readonly preset: string | null;
	readonly may: MaySwitch | undefined;
	/** Where the settings are, for a reader who may change them. */
	readonly settingsHref: string | undefined;
}) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" gap="medium">
			<header>
				<Stack align="center" direction="row">
					<span aria-hidden="true" className={look.mark} />
					<div>
						<Heading level={1} size={4}>
							{t("kindTitle")}
						</Heading>
						<Text data-factory-now="">{t("nowLine", working, waiting)}</Text>
					</div>
				</Stack>
			</header>
			<PresetSwitch may={may} preset={preset} settingsHref={settingsHref} />
		</Stack>
	);
}
