// A choice of a few, each with a sentence that says what it means.

import { Fieldset, Radio, SelectionControlAndLabel, Stack, Text } from "@earendil-works/elanor-react";
import styles from "./pages.module.css";

export function Choices<V extends string>({
	label,
	options,
	value,
	onChoose,
}: {
	readonly label: string;
	readonly options: readonly { readonly value: V; readonly name: string; readonly line: string }[];
	/** The chosen one's value; another text: none is chosen. */
	readonly value: V | "";
	readonly onChoose: (value: V) => void;
}) {
	return (
		<Fieldset.Root
			className={styles.radios}
			render={
				<Radio.Group
					aria-label={label}
					onValueChange={(next: V | "") => next !== "" && onChoose(next)}
					value={value}
				/>
			}
		>
			<Stack align="stretch" gap="small">
				{options.map(({ value: each, name, line }) => (
					<SelectionControlAndLabel
						control={
							<Radio.Root value={each}>
								<Radio.Indicator />
							</Radio.Root>
						}
						key={each}
					>
						<span className={styles.radio}>
							<span>{name}</span>
							<Text className={styles.quiet} render={<span />}>
								{line}
							</Text>
						</span>
					</SelectionControlAndLabel>
				))}
			</Stack>
		</Fieldset.Root>
	);
}
