// Writing a loop: its name, what the agent does, when, and, if one wants, where and with which model.

import { Button, Field, Input, SegmentedControl, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ActionRow, ErrorLine, PickRow, RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { LocationPicker } from "@earendil-works/pi-roam/v1/web/sessions";
import { ModelRows } from "../shared/model-rows.tsx";
import shared from "../shared/page.module.css";
import { dayName, deviceZone, lengthInWords } from "../shared/when.ts";
import { WEEKDAYS } from "./contract.ts";
import { type Draft, lacks } from "./draft.ts";
import styles from "./loops.module.css";
import { messages } from "./messages.ts";
import { newerOf } from "./newer.ts";
import { ReachNote } from "./reach-note.tsx";

const MINUTES = [15, 30, 60, 120, 240, 720, 1440, 10_080];

export function LoopForm({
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
		<Stack align="stretch" data-loop-form="" gap="medium">
			<Words change={change} draft={draft} />
			<WhenFields change={change} draft={draft} />
			<RowList>
				<ValueRow
					control={
						<LocationPicker
							empty={messages.message("placeNone")}
							look="row"
							onChange={(next) => change({ location: next })}
							value={location}
							workspace={workspace}
						/>
					}
					description={t("placeLine")}
					label={t("place")}
				/>
				{location === null ? null : (
					<ActionRow label={t("placeBack")} onChoose={() => change({ location: null })} />
				)}
				<ModelRows
					none={t("noModel")}
					onChange={(model) => change({ model })}
					value={draft.model}
					workspace={workspace}
				/>
			</RowList>
			<ReachNote location={location} workspace={workspace} />
			{isNew ? <Text className={shared.quiet}>{t("startsOff")}</Text> : null}
			<ErrorLine text={error} />
			<div className={shared.foot}>
				<Text className={shared.quiet} role="status">
					{missing === undefined ? null : t(missing)}
				</Text>
				<Button disabled={missing !== undefined} onClick={onSave} pending={pending}>
					{t("save")}
				</Button>
			</div>
		</Stack>
	);
}

type Part = { readonly draft: Draft; readonly change: (part: Partial<Draft>) => void };

/** The loop's name and what its agent is told. */
function Words({ draft, change }: Part) {
	const { t } = useMessages(messages);
	const newer = newerOf(draft.instruction);
	return (
		<>
			<Field.Root>
				<Field.Label>{t("name")}</Field.Label>
				<Input
					maxLength={100}
					onValueChange={(name: string) => change({ name })}
					placeholder={t("nameExample")}
					value={draft.name}
				/>
			</Field.Root>
			<Field.Root>
				<Field.Label>{t("text")}</Field.Label>
				<TextArea
					onValueChange={(instruction: string) => change({ instruction })}
					rows={10}
					value={draft.instruction}
				/>
			</Field.Root>
			{newer === undefined ? null : (
				<Button hierarchy="secondary" onClick={() => change({ instruction: newer.text })}>
					{t("putNewer")}
				</Button>
			)}
		</>
	);
}

function WhenFields({ draft, change }: Part) {
	const { t, locale } = useMessages(messages);
	const { kind, at, zone, minutes } = draft;
	const zones = [...new Set([zone, deviceZone()])].filter((each) => each !== "");
	const lengths = [...new Set([...MINUTES, minutes])].sort((a, b) => a - b);
	return (
		<Stack align="stretch" gap="small">
			<SegmentedControl.Root
				aria-label={t("when")}
				className={shared.sideBySide}
				onValueChange={([next]) => {
					if (next !== undefined) change({ kind: next });
				}}
				value={[kind]}
			>
				<SegmentedControl.Item value="days">{t("whenDays")}</SegmentedControl.Item>
				<SegmentedControl.Item value="every">{t("whenEvery")}</SegmentedControl.Item>
			</SegmentedControl.Root>
			{kind === "every" ? (
				<RowList>
					<PickRow
						data={{ "data-loop-every": "" }}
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
					<DayButtons change={change} draft={draft} />
					<RowList>
						<ValueRow
							control={
								<input
									aria-label={t("at")}
									className={styles.time}
									onChange={(event) => change({ at: event.currentTarget.value.slice(0, 5) })}
									type="time"
									value={at}
								/>
							}
							label={t("at")}
						/>
						<PickRow
							data={{ "data-loop-zone": "" }}
							label={t("zone")}
							onPick={(next) => change({ zone: next })}
							options={[
								{ value: "", label: t("zoneServer") },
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

function DayButtons({ draft: { days }, change }: Part) {
	const { t, locale } = useMessages(messages);
	return (
		// biome-ignore lint/a11y/useSemanticElements: a row of toggles, not a form's fieldset
		<div aria-label={t("days")} className={styles.days} data-loop-days="" role="group">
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
	);
}
