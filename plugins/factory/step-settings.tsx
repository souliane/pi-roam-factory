// The steps in the settings: how each is worked on, one line per step that says what is set for it and opens its values.
// The first line holds for all the others where they say nothing.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	RowNote,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { ModelRows } from "../shared/model-rows.tsx";
import { lengthInWords } from "../shared/when.ts";
import type { MayConfigure } from "./access.ts";
import type { Loop } from "./contract.ts";
import { Fold } from "./fold.tsx";
import { InstructionRow } from "./instruction-editor.tsx";
import { messages } from "./messages.ts";
import { SETTING_WORDS } from "./names.ts";
import styles from "./pages.module.css";
import { SESSION_MINUTES, type StepChange, type StepSettings } from "./steps.ts";

/** The lengths offered, in minutes; one set elsewhere is offered beside them. */
const MINUTES = [15, 30, 60, 120, 240, 480];
const TRIES = [1, 2, 3, 4, 5];

/** What a row picks for "as in every step": no number. */
const AS_ALL = "";

type Reader = {
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure | undefined;
	/** How often a piece of work is tried, whichever step it is at. */
	readonly tries: number;
};

export function StepList({
	steps,
	loops,
	...reader
}: Reader & {
	readonly steps: readonly StepSettings[];
	readonly loops: readonly Loop[];
}) {
	const { t } = useMessages(messages);
	const inShort = useInShort(reader.tries);
	return (
		<section aria-label={t("stepsTitle")}>
			<RowHeading>{t("stepsTitle")}</RowHeading>
			<RowNote>{t("stepsLine")}</RowNote>
			{steps.map((step) => {
				const word = SETTING_WORDS[step.step];
				return (
					<section className={styles.setting} data-factory-step-settings={step.step} key={step.step}>
						<Fold note={inShort(step)} title={t(word)}>
							<StepRows
								loop={loops.find(({ loop }) => loop === step.step)}
								name={t(word)}
								step={step}
								{...reader}
							/>
						</Fold>
					</section>
				);
			})}
		</section>
	);
}

/** What is set for a step in one line. */
function useInShort(tries: number): (step: StepSettings) => string {
	const { t, locale } = useMessages(messages);
	return (step) => {
		const { model, thinking, minutes, skills } = withShipped(step);
		const set = [
			...(model === null ? [] : [t("modelWith", model.model, thinking ?? "medium")]),
			...(minutes === null ? [] : [lengthInWords(minutes, locale)]),
			...(isDefault(step) ? [t("triesCount", tries)] : []),
			...(skills ?? []),
		];
		return set.length === 0 ? t("stepAsAll") : set.join(" · ");
	};
}

/** The first line has no other to look at: what it leaves open is as shipped. */
function withShipped(step: StepSettings): StepSettings {
	if (!isDefault(step)) return step;
	return { ...step, minutes: step.minutes ?? SESSION_MINUTES };
}

type Values = {
	readonly step: StepSettings;
	/** Changes them; left out for a reader. */
	readonly change: ((next: Omit<StepChange, "step">) => unknown) | undefined;
};

function StepRows({
	step,
	name,
	loop,
	workspace,
	may,
	tries,
}: Reader & {
	readonly name: string;
	readonly step: StepSettings;
	/** The loop whose agents do this step; its instruction is theirs. */
	readonly loop: Loop | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const isAll = isDefault(step);
	const change: Values["change"] =
		may && ((next) => action.overlap((ctx) => may.changeStep({ step: step.step, ...next }, ctx)));
	return (
		<>
			<RowList>
				<ModelRows
					none={t(isAll ? "noModel" : "stepNoModel")}
					onChange={change && ((model) => change(modelOf(model)))}
					value={step.model && { ...step.model, thinking: step.thinking ?? "medium" }}
					workspace={workspace}
				/>
				<MinutesRow change={change} line={t("minutesLine")} step={step} />
				{isAll ? (
					<TriesRow
						change={may && ((next) => action.overlap((ctx) => may.changeSettings({ tries: next }, ctx)))}
						line={t("triesLine")}
						tries={tries}
					/>
				) : null}
				{loop === undefined ? null : <InstructionRow loop={loop} may={may} name={name} />}
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}

/** How long a session may take. */
function MinutesRow({ step, change, line }: Values & { readonly line: string }) {
	const { t, locale } = useMessages(messages);
	const { minutes } = withShipped(step);
	const asAll = isDefault(step) ? [] : [{ value: AS_ALL, label: t("stepAsAll") }];
	return (
		<PickRow
			data={{ "data-factory-minutes": step.step }}
			description={line}
			label={t("minutes")}
			onPick={change && ((picked) => void change({ minutes: picked === AS_ALL ? null : Number(picked) }))}
			options={[...asAll, ...withOwn(MINUTES, minutes).map((each) => choice(each, lengthInWords(each, locale)))]}
			value={String(minutes ?? AS_ALL)}
		/>
	);
}

/** How often a piece of work is tried, whichever step it is at: only the first line has it. */
function TriesRow({
	tries,
	change,
	line,
}: {
	readonly tries: number;
	readonly change: ((next: number) => unknown) | undefined;
	readonly line: string;
}) {
	const { t } = useMessages(messages);
	return (
		<PickRow
			data={{ "data-factory-tries": "" }}
			description={line}
			label={t("tries")}
			onPick={change && ((picked) => void change(Number(picked)))}
			options={TRIES.map((each) => choice(each, String(each)))}
			value={String(tries)}
		/>
	);
}

function isDefault({ step }: StepSettings): boolean {
	return step === "default";
}

function modelOf(choice: ModelChoice | null): Pick<StepChange, "model" | "thinking"> {
	if (choice === null) return { model: null, thinking: null };
	const { thinking, ...model } = choice;
	return { model, thinking };
}

function choice(value: number, label: string) {
	return { value: String(value), label };
}

/** `offered` with `own` among them, in order. */
function withOwn(offered: readonly number[], own: number | null): readonly number[] {
	return own === null ? offered : [...new Set([...offered, own])].sort((a, b) => a - b);
}
