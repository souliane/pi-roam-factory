// The skills the agents of a step have to read: a row that names them, and a sheet with every skill of the sets.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { CheckRow, RowList, SheetFrame, useMessages, useSheet, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import type { SkillSet } from "./skill-sync.ts";
import type { SkillName, StepSettings } from "./steps.ts";

export function StepSkills({
	step: { step, skills },
	name,
	sets,
	change,
}: {
	readonly step: StepSettings;
	readonly name: string;
	readonly sets: readonly SkillSet[];
	/** `null`: as in every step. Left out for a reader. */
	readonly change: ((skills: SkillName[] | null) => unknown) | undefined;
}) {
	const { t, locale } = useMessages(messages);
	const sheet = useSheet();
	const key = `step-skills-${step}`;
	const nothing = t(step === "default" ? "stepSkillsNone" : "stepAsAll");
	const inShort = skills === null ? nothing : new Intl.ListFormat(locale).format(skills) || t("stepSkillsNone");
	return (
		<>
			<ValueRow
				data={{ "data-factory-step-skills": step }}
				description={t("stepSkillsLine")}
				label={t("skills")}
				value={inShort}
				{...(change === undefined ? {} : { onChoose: () => sheet.open(key) })}
			/>
			{change !== undefined && sheet.isOpen(key) ? (
				<SheetFrame onClose={sheet.close} title={t("stepSkillsOf", name)}>
					<Picks
						change={change}
						mayLeave={step !== "default" && skills !== null}
						sets={sets}
						skills={skills ?? []}
					/>
				</SheetFrame>
			) : null}
		</>
	);
}

/** Every skill there is, those of the step first and in their order; also one that no set has any more. */
function Picks({
	skills,
	sets,
	change,
	mayLeave,
}: {
	readonly skills: readonly SkillName[];
	readonly sets: readonly SkillSet[];
	readonly change: (skills: SkillName[] | null) => unknown;
	/** Whether it can go back to what holds for every step. */
	readonly mayLeave: boolean;
}) {
	const { t } = useMessages(messages);
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the names of the sets themselves
	const offered = [...new Set(sets.flatMap((set) => set.skills.map(({ name }) => name as SkillName)))];
	const all = [...skills, ...offered.filter((each) => !skills.includes(each))];
	const turn = (skill: SkillName, on: boolean) =>
		change(on ? [...skills, skill] : skills.filter((each) => each !== skill));
	return (
		<Stack align="stretch" gap="medium">
			<Text>{t(all.length === 0 ? "stepSkillsNoSet" : "stepSkillsPick")}</Text>
			<RowList>
				{all.map((each) => (
					<CheckRow
						checked={skills.includes(each)}
						key={each}
						label={each}
						onChange={(on) => void turn(each, on)}
						{...(offered.includes(each) ? {} : { description: t("skillInNoSet") })}
					/>
				))}
			</RowList>
			{mayLeave ? (
				<Button hierarchy="secondary" onClick={() => void change(null)}>
					{t("stepAsAll")}
				</Button>
			) : null}
		</Stack>
	);
}
