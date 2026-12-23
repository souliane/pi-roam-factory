// The sets of skills in the settings: each with the commit that was taken, what a newer one changes, and its skills with
// what is wrong and where they have to be read. And the notice on top when work waits for one.

import { Button, Link, Stack, Text } from "@earendil-works/elanor-react";
import {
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
import { SavedField } from "../shared/saved-field.tsx";
import type { MayConfigure } from "./access.ts";
import type { WorkItem } from "./contract.ts";
import { Fold } from "./fold.tsx";
import { messages } from "./messages.ts";
import { repositoryName } from "./repository-name.ts";
import { Told } from "./setup-notices.tsx";
import { movedUp } from "./skill-order.ts";
import { SkillSetLink } from "./skill-set-link.tsx";
import type { SkillSet } from "./skill-sync.ts";
import type { SkillName } from "./steps.ts";

const SHORT = 7;

type Reader = { readonly may: MayConfigure | undefined };

export function SkillSets({ sets, may }: Reader & { readonly sets: readonly SkillSet[] }) {
	const { t } = useMessages(messages);
	const shortly = ({ commit, skills, failure }: SkillSet) => {
		if (commit !== null && skills.length > 0) return t("skillSetShort", skills.length, commit.slice(0, SHORT));
		return failure ?? t("skillSetFetching");
	};
	return (
		<section aria-label={t("skills")} data-factory-skills="">
			<RowHeading>{t("skills")}</RowHeading>
			<RowNote>{t("skillsLine")}</RowNote>
			{sets.length > 1 ? <RowNote>{t("skillOrderLine")}</RowNote> : null}
			{sets.map((set) => (
				<Fold key={set.repository} note={shortly(set)} title={set.repository}>
					<OneSet may={may} set={set} up={movedUp(sets, set.repository)} />
				</Fold>
			))}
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

type Placed = {
	readonly set: SkillSet;
	/** The names of all sets once this one is a place further up; `null`: it is the first. */
	readonly up: string[] | null;
};

function OneSet({ set, up, may }: Reader & Placed) {
	const { repository, commit, failure, skills } = set;
	return (
		<Stack align="stretch" gap="small">
			{failure === null ? null : <Told semantic="negative">{failure}</Told>}
			{commit === null ? null : <SkillSetLink from={null} repository={repository} to={commit} />}
			<Newer may={may} set={set} />
			<RowList>
				{skills.map((skill) => (
					<SkillRow key={`${skill.name} ${skill.problem}`} may={may} skill={skill} />
				))}
			</RowList>
			{may === undefined ? null : <Acts may={may} set={set} up={up} />}
		</Stack>
	);
}

/** What a newer one changes, before anybody takes it. */
function Newer({ set: { repository, commit, newer }, may }: Reader & { readonly set: SkillSet }) {
	const { t, locale } = useMessages(messages);
	const action = useAction(may);
	if (newer === null || commit === null) return null;
	const names = new Intl.ListFormat(locale).format(newer.changed);
	return (
		<Told semantic="information">
			<Stack align="stretch" gap="small">
				<Text>
					{newer.changed.length === 0 ? t("skillSetNewerSame") : t("skillSetNewer", names)} {t("skillSetOthers")}
				</Text>
				<SkillSetLink from={commit} repository={repository} to={newer.commit} />
				{may === undefined ? null : (
					<Button
						onClick={() =>
							void action.run((ctx) => may.takeNewerSkills({ repository, commit: newer.commit }, ctx))
						}
						pending={action.pending}
					>
						{t("skillSetTake")}
					</Button>
				)}
				<ErrorLine text={action.error} />
			</Stack>
		</Told>
	);
}

function Acts({ set: { repository, looking }, up, may }: Placed & { readonly may: MayConfigure }) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	return (
		<>
			<Stack direction="row" gap="small" wrap="wrap">
				<Button
					hierarchy="secondary"
					onClick={() => void action.run((ctx) => may.lookAtSkillSet({ repository }, ctx))}
					pending={action.pending || looking}
				>
					{t("skillSetLook")}
				</Button>
				{up === null ? null : (
					<Button
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => may.orderSkillSets({ repositories: up }, ctx))}
						pending={action.pending}
					>
						{t("skillSetUp")}
					</Button>
				)}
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
			<ErrorLine text={action.error} />
		</>
	);
}

type Skill = SkillSet["skills"][number];

function SkillRow({ skill, may }: Reader & { readonly skill: Skill }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const { name, description, problem, fits } = skill;
	const key = `skill-${name}`;
	const files = fits.join(", ");
	return (
		<>
			<ValueRow
				data={{ "data-factory-skill": name }}
				description={problem ?? (fits.length === 0 ? t("skillOffered") : t("skillFitsIn", files))}
				label={name}
				onChoose={() => sheet.open(key)}
			/>
			{sheet.isOpen(key) ? (
				<SheetFrame onClose={sheet.close} title={name}>
					<Stack align="stretch" gap="medium">
						{problem === null ? null : <Told semantic="negative">{problem}</Told>}
						<Text>{description}</Text>
						{may === undefined ? null : <FitsField files={files} may={may} name={name} />}
					</Stack>
				</SheetFrame>
			) : null}
		</>
	);
}

/** The files that make a skill one every agent has to read. */
function FitsField({
	name,
	files,
	may,
}: {
	readonly name: string;
	readonly files: string;
	readonly may: MayConfigure;
}) {
	const { t } = useMessages(messages);
	return (
		<RowList>
			<SavedField
				description={t("skillFitsLine")}
				isWide
				label={t("skillFits")}
				owner={may}
				problem={(text) => (listed(text).every(isFile) ? undefined : t("skillFitsInvalid"))}
				save={(text, ctx) =>
					// biome-ignore lint/nursery/noUnsafeTypeAssertion: a name of this very list
					may.changeSkillFits({ skill: name as SkillName, fits: listed(text) }, ctx)
				}
				value={files}
			/>
		</RowList>
	);
}

function listed(text: string): string[] {
	return text
		.split(",")
		.map((each) => each.trim())
		.filter((each) => each !== "");
}

function isFile(text: string): boolean {
	return /^[^:\s/][^:\s]{0,199}$/.test(text);
}

/** Says on top which skill work waits for, and where to put that right. */
export function SkillNotice({
	board,
	settingsHref,
}: {
	readonly board: readonly Pick<WorkItem, "waits" | "busy">[];
	readonly settingsHref: string | undefined;
}) {
	const { t } = useMessages(messages);
	const whys = new Set(board.flatMap(({ waits, busy }) => (waits === "skills" && busy !== null ? [busy] : [])));
	return whys.size === 0 ? null : (
		<Told semantic="negative">
			{t("skillMissing")} {[...whys].join(" ")}{" "}
			{settingsHref === undefined ? null : <Link href={settingsHref}>{t("openSettings")}</Link>}
		</Told>
	);
}
