// A part of the details with its heading, and one figure in it with its bar.

import { Heading, Meter, Stack, Text } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";
import type { Tone } from "./contract.web.ts";
import styles from "./status.module.css";

const METER = { calm: "neutral", tight: "warning", wrong: "negative" } as const satisfies Record<Tone, string>;

export function Part({ name, children }: { readonly name: string; readonly children: ReactNode }) {
	return (
		<section aria-label={name} className={styles.part}>
			<Heading level={2} size={6}>
				{name}
			</Heading>
			{children}
		</section>
	);
}

export function Row({
	label,
	value,
	share,
	tone,
	note,
}: {
	readonly label: string;
	readonly value: string;
	/** `null`: no bar. */
	readonly share: number | null;
	readonly tone: Tone;
	readonly note?: string | undefined;
}) {
	const words = (
		<div className={styles.words}>
			<span className={styles.label}>{label}</span>
			<span className={styles.value} data-tone={tone}>
				{value}
			</span>
		</div>
	);
	return (
		<Stack align="stretch" gap="xxSmall">
			{share === null ? (
				words
			) : (
				<Meter.Root aria-label={label} aria-valuetext={value} semantic={METER[tone]} value={share * 100}>
					{words}
					<Meter.Track>
						<Meter.Indicator />
					</Meter.Track>
				</Meter.Root>
			)}
			{note === undefined ? null : <Text className={styles.note}>{note}</Text>}
		</Stack>
	);
}
