// The preset as one switch, and under it what the chosen one leaves out. A reader who may not switch sees its name.

import { Link, SegmentedControl, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { startTransition, useOptimistic } from "react";
import type { MaySwitch } from "./access.ts";
import { PRESETS } from "./contract.ts";
import { messages } from "./messages.ts";
import { presetWords } from "./names.ts";
import styles from "./pages.module.css";

/** Everything runs: nothing to explain. */
const ALL = "working";

type Props = {
	readonly preset: string | null;
	/** Where the settings are, for a reader who may change them. */
	readonly settingsHref: string | undefined;
};

export function PresetSwitch({ preset, may, settingsHref }: Props & { readonly may: MaySwitch | undefined }) {
	const { t } = useMessages(messages);
	if (may !== undefined) return <Switching may={may} preset={preset} settingsHref={settingsHref} />;
	const { name, line } = presetWords(preset);
	return (
		<Stack align="stretch" gap="xxSmall">
			<Text data-factory-preset={preset ?? ""}>{t(name)}</Text>
			{preset === ALL ? null : <Text className={styles.quiet}>{t(line)}</Text>}
		</Stack>
	);
}

function Switching({ preset, may, settingsHref }: Props & { readonly may: MaySwitch }) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const [shown, show] = useOptimistic(preset);
	const choose = (next: string) =>
		startTransition(async () => {
			show(next);
			await action.overlap((ctx) => may.choosePreset({ preset: next }, ctx));
		});
	const { name, line } = presetWords(shown);
	const own = !PRESETS.some((each) => each.preset === shown);
	const lineOf = () => {
		if (own) return `${t(name)}: ${t(line)}`;
		return shown === ALL ? null : t(line);
	};
	return (
		<Stack align="stretch" gap="xSmall">
			<SegmentedControl.Root
				aria-label={t("presets")}
				className={styles.presets}
				onValueChange={([next]) => {
					if (next !== undefined) choose(next);
				}}
				value={own || shown === null ? [] : [shown]}
			>
				{PRESETS.map((each) => (
					<SegmentedControl.Item data-factory-preset={each.preset} key={each.preset} value={each.preset}>
						{t(presetWords(each.preset).name)}
					</SegmentedControl.Item>
				))}
			</SegmentedControl.Root>
			<Text className={styles.quiet} role="status">
				{lineOf()}
			</Text>
			<ErrorLine text={action.error} />
			{settingsHref !== undefined && action.error === t("modelFirst") ? (
				<Link href={settingsHref}>{t("openSettings")}</Link>
			) : null}
		</Stack>
	);
}
