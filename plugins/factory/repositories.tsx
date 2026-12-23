// The list of repositories in the settings: each with the answer of its check, a way to check it again or to take it
// out, and a sheet to add more (`add-repositories.tsx`).

import { Button } from "@earendil-works/elanor-react";
import {
	ActionRow,
	AddIcon,
	ConfirmPopover,
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	SheetFrame,
	useAction,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useNow } from "../shared/now.ts";
import { inWords } from "../shared/when.ts";
import type { MayConfigure } from "./access.ts";
import { AddRepositories } from "./add-repositories.tsx";
import type { Catalog, Failure, Repository } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { PictureSwitches } from "./picture-switches.tsx";
import { About, Told, Warnings, WhatNext } from "./setup-notices.tsx";

const ADD = "add";

type Props = {
	readonly repositories: readonly Repository[];
	readonly catalog: Catalog;
	/** Whether the machine is chosen: without it nothing can be read or added. */
	readonly located: boolean;
	readonly may: MayConfigure | undefined;
};

export function Repositories({ repositories, catalog, located, may }: Props) {
	const { t } = useMessages(messages);
	return (
		<section aria-label={t("repositories")}>
			<RowHeading>{t("repositories")}</RowHeading>
			{repositories.length === 0 ? <RowNote>{t(located ? "noRepositories" : "noFolder")}</RowNote> : null}
			<RowList>
				{repositories.map((repository) => (
					<RepositoryRow key={repository.repository} may={may} repository={repository} />
				))}
				{may === undefined ? null : (
					<AddRow catalog={catalog} located={located} may={may} repositories={repositories} />
				)}
			</RowList>
			{repositories.length === 0 ? null : <PictureSwitches may={may} repositories={repositories} />}
		</section>
	);
}

/** Opens the sheet; the first time it reads from GitHub which repositories there are. */
function AddRow({ repositories, catalog, located, may }: Props & { readonly may: MayConfigure }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const finding = useAction(may);
	const find = () => void finding.overlap((ctx) => may.findRepositories(ctx));
	return (
		<>
			<ActionRow
				disabled={!located}
				Icon={AddIcon}
				label={t("addRepositories")}
				onChoose={() => {
					if (catalog.readAt === null) find();
					sheet.open(ADD);
				}}
			/>
			{sheet.isOpen(ADD) ? (
				<SheetFrame onClose={sheet.close} title={t("addRepositories")}>
					<AddRepositories
						catalog={catalog}
						error={finding.error}
						find={find}
						listed={repositories}
						may={may}
						onAdded={() => {
							if (sheet.isOpen(ADD)) sheet.close();
						}}
					/>
				</SheetFrame>
			) : null}
		</>
	);
}

type RowProps = { readonly repository: Repository; readonly may: MayConfigure | undefined };

/** One repository: its name, and its check's answer in words. */
function RepositoryRow({ repository, may }: RowProps) {
	const { repository: name, checking, failure, warnings } = repository;
	const state = useCheckWords(repository);
	return (
		<>
			<ValueRow
				control={may === undefined ? null : <RemoveButton may={may} name={name} />}
				data={{ "data-factory-repository": name }}
				description={state}
				label={name}
			/>
			{failure === null || checking ? null : <CheckFailed failure={failure} may={may} name={name} />}
			{warnings.length === 0 ? null : (
				<li className={styles.trouble}>
					<Warnings repository={repository} />
				</li>
			)}
		</>
	);
}

/** How its check went; a failure has a line of its own. */
function useCheckWords({ checking, failure, checkedAt, warnings }: Repository): string | undefined {
	const { t, locale } = useMessages(messages);
	const now = useNow();
	if (checking) return t("checking");
	if (failure !== null) return undefined;
	if (checkedAt === null) return t("neverChecked");
	return t(warnings.length === 0 ? "checkedWell" : "checkedWarned", inWords(checkedAt, now, locale));
}

function RemoveButton({ name, may }: { readonly name: string; readonly may: MayConfigure }) {
	const { t } = useMessages(messages);
	return (
		<ConfirmPopover
			act={t("remove")}
			onConfirm={async (ctx) => {
				await may.removeRepository({ repository: name }, ctx);
			}}
			text={t("removeWarning")}
			title={t("removeQuestion", name)}
			trigger={
				<Button aria-label={t("of", t("remove"), name)} density="compact" hierarchy="tertiary">
					{t("remove")}
				</Button>
			}
		/>
	);
}

function CheckFailed({
	name,
	failure,
	may,
}: {
	readonly name: string;
	readonly failure: Failure;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	return (
		<li className={styles.trouble}>
			<Told semantic="negative">
				<About repository={name} text={failure.text} />{" "}
				<WhatNext failure={failure} fix={may === undefined ? undefined : t("fixThenCheck")} />
			</Told>
			{may === undefined ? null : (
				<Button
					aria-label={t("of", t("checkAgain"), name)}
					density="compact"
					hierarchy="secondary"
					onClick={() => void action.run((ctx) => may.checkRepository({ repository: name }, ctx))}
					pending={action.pending}
				>
					{t("checkAgain")}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</li>
	);
}
