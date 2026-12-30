// The sets of skills in the settings: each with the commit that was taken, the way to what it says there and to what is
// newer, and the press that takes that. A person looks before they take it, since a set steers the agents.

import { Button, Link, Stack } from "@earendil-works/elanor-react";
import {
	ConfirmPopover,
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { SavedField } from "../shared/saved-field.tsx";
import type { MayConfigure } from "./access.ts";
import { Fold } from "./fold.tsx";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { repositoryName } from "./repository-name.ts";
import type { SkillSet } from "./skill-sync.ts";

const SHORT = 7;

type Reader = { readonly may: MayConfigure | undefined };

export function SkillSets({ sets, may }: Reader & { readonly sets: readonly SkillSet[] }) {
	const { t } = useMessages(messages);
	return (
		<section aria-label={t("skills")} data-factory-skills="">
			<RowHeading>{t("skills")}</RowHeading>
			<RowNote>{t("skillsLine")}</RowNote>
			<div className={styles.sets}>
				{sets.map((set) => (
					<section className={styles.setting} key={set.repository}>
						<Fold
							note={set.commit === null ? t("skillSetNever") : t("skillSetAt", set.commit.slice(0, SHORT))}
							title={set.repository}
						>
							<OneSet may={may} set={set} />
						</Fold>
					</section>
				))}
			</div>
			{may === undefined ? null : (
				<RowList>
					<SavedField
						description={t("skillSetAddLine")}
						isWide
						label={t("skillSetAdd")}
						owner={may}
						problem={(text) =>
							text === "" || repositoryName(text) !== undefined ? undefined : t("repositoryInvalid")
						}
						save={(text, ctx) => may.addSkillSet({ repository: repositoryName(text) ?? text }, ctx)}
						value=""
					/>
				</RowList>
			)}
		</section>
	);
}

function OneSet({ set: { repository, commit }, may }: Reader & { readonly set: SkillSet }) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const link = (path: string, words: string) => (
		<Link href={`https://github.com/${repository}/${path}`} rel="noopener noreferrer" target="_blank">
			{words}
		</Link>
	);
	return (
		<Stack align="stretch" className={styles.opened} gap="small">
			{commit === null ? null : (
				<Stack direction="row" gap="medium" wrap="wrap">
					{link(`tree/${commit}`, t("skillSetSee"))}
					{link(`compare/${commit}...HEAD`, t("skillSetCompare"))}
				</Stack>
			)}
			{may === undefined ? null : (
				<Stack direction="row" gap="small" wrap="wrap">
					<Button
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => may.takeNewestSkills({ repository }, ctx))}
						pending={action.pending}
					>
						{t("skillSetTake")}
					</Button>
					<ConfirmPopover
						act={t("skillSetRemove")}
						onConfirm={async (ctx) => {
							await may.removeSkillSet({ repository }, ctx);
						}}
						text={t("skillSetRemoveWarning")}
						title={t("skillSetRemoveTitle", repository)}
						trigger={<Button hierarchy="tertiary">{t("skillSetRemove")}</Button>}
					/>
				</Stack>
			)}
			<ErrorLine text={action.error} />
		</Stack>
	);
}
