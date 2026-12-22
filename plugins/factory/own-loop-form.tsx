// Writing an own loop: its name, what the agent does, when, and, if one wants, where and with which model.

import { Button, Field, Input, SegmentedControl, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ActionRow, ErrorLine, PickRow, RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { LocationPicker } from "@earendil-works/pi-roam/v1/web/sessions";
import { messages } from "./messages.ts";
import { ModelRows } from "./model-rows.tsx";
import { type Draft, lacks } from "./own-loop-draft.ts";
import { WEEKDAYS } from "./own-loops.ts";
import styles from "./pages.module.css";
import { dayName, deviceZone, lengthInWords } from "./when.ts";

const MINUTES = [15, 30, 60, 120, 240, 720, 1440, 10_080];

export function OwnLoopForm({
	workspace,
	draft,
	onChange,
	isNew,
	pending,
	error,
	onSave,
}: {
	readonly workspace: WorkspaceId;
	readonly draft: Draft;
	readonly onChange: (draft: Draft) => void;
	readonly isNew: boolean;
	readonly pending: boolean;
	readonly error: string | undefined;
	readonly onSave: () => void;
}) {
	const { t } = useMessages(messages);
	const change = (part: Partial<Draft>) => onChange({ ...draft, ...part });
	const missing = lacks(draft);
	const { location } = draft;
	return (
		<Stack align="stretch" data-factory-own-form="" gap="medium">
			<Field.Root>
				<Field.Label>{t("ownName")}</Field.Label>
				<Input
					maxLength={100}
					onValueChange={(name: string) => change({ name })}
					placeholder={t("ownNameExample")}
					value={draft.name}
				/>
			</Field.Root>
			<Field.Root>
				<Field.Label>{t("ownText")}</Field.Label>
				<TextArea
					onValueChange={(instruction: string) => change({ instruction })}
					rows={10}
					value={draft.instruction}
				/>
			</Field.Root>
			<WhenFields change={change} draft={draft} />
			<RowList>
				<ValueRow
					control={
						<LocationPicker
							empty={messages.message("ownPlaceNone")}
							look="row"
							onChange={(next) => change({ location: next })}
							value={location}
							workspace={workspace}
						/>
					}
					label={t("ownPlace")}
				/>
				{location === null ? null : (
					<ActionRow label={t("ownPlaceBack")} onChoose={() => change({ location: null })} />
				)}
				<ModelRows onChange={(model) => change({ model })} value={draft.model} workspace={workspace} />
			</RowList>
			{isNew ? <Text className={styles.quiet}>{t("ownStartsOff")}</Text> : null}
			<ErrorLine text={error} />
			<div className={styles.foot}>
				<Text className={styles.quiet} role="status">
					{missing === undefined ? null : t(missing)}
				</Text>
				<Button disabled={missing !== undefined} onClick={onSave} pending={pending}>
					{t("save")}
				</Button>
			</div>
		</Stack>
	);
}

function WhenFields({ draft, change }: { readonly draft: Draft; readonly change: (part: Partial<Draft>) => void }) {
	const { t, locale } = useMessages(messages);
	const { kind, days, at, zone, minutes } = draft;
	const zones = [...new Set([zone, deviceZone()])].filter((each) => each !== "");
	const lengths = [...new Set([...MINUTES, minutes])].sort((a, b) => a - b);
	return (
		<Stack align="stretch" gap="small">
			<SegmentedControl.Root
				aria-label={t("ownWhen")}
				className={styles.presets}
				onValueChange={([next]) => {
					if (next !== undefined) change({ kind: next });
				}}
				value={[kind]}
			>
				<SegmentedControl.Item value="days">{t("ownWhenDays")}</SegmentedControl.Item>
				<SegmentedControl.Item value="every">{t("ownWhenEvery")}</SegmentedControl.Item>
			</SegmentedControl.Root>
			{kind === "every" ? (
				<RowList>
					<PickRow
						data={{ "data-factory-own-every": "" }}
						label={t("howOften")}
						onPick={(next) => change({ minutes: Number(next) })}
						options={lengths.map((each) => ({
							value: String(each),
							label: t("every", lengthInWords(each, locale)),
						}))}
						value={String(minutes)}
					/>
				</RowList>
			) : (
				<>
					{/* biome-ignore lint/a11y/useSemanticElements: a row of toggles, not a form's fieldset */}
					<div aria-label={t("ownDays")} className={styles.days} data-factory-days="" role="group">
						{WEEKDAYS.map((day, index) => {
							const on = days.includes(day);
							return (
								<Button
									aria-label={dayName(index, "long", locale)}
									aria-pressed={on}
									hierarchy={on ? "primary" : "secondary"}
									key={day}
									onClick={() => change({ days: on ? days.filter((each) => each !== day) : [...days, day] })}
								>
									{dayName(index, "short", locale)}
								</Button>
							);
						})}
					</div>
					<RowList>
						<ValueRow
							control={
								<input
									aria-label={t("ownAt")}
									className={styles.time}
									onChange={(event) => change({ at: event.currentTarget.value.slice(0, 5) })}
									type="time"
									value={at}
								/>
							}
							label={t("ownAt")}
						/>
						<PickRow
							data={{ "data-factory-own-zone": "" }}
							label={t("ownZone")}
							onPick={(next) => change({ zone: next })}
							options={[
								{ value: "", label: t("ownZoneServer") },
								...zones.map((each) => ({ value: each, label: each })),
							]}
							value={zone}
						/>
					</RowList>
				</>
			)}
		</Stack>
	);
}
