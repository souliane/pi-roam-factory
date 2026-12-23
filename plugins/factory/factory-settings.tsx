// The settings of a factory: each row saves its own change at once. A reader who may not change them sees the values.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowList,
	type ThingSettingsProps,
	useAction,
	useLinks,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { LocationPicker } from "@earendil-works/pi-roam/v1/web/sessions";
import type { LoopsHere } from "../loops/contract.ts";
import { useLoopsAt } from "../loops/contract.web.ts";
import { ModelRows } from "../shared/model-rows.tsx";
import type { MayConfigure } from "./access.ts";
import { HOW, SCORE } from "./app-links.ts";
import { Differences, useOriginNote } from "./code-differences.tsx";
import { AsFiles } from "./code-rows.tsx";
import { AsCode } from "./code-source.tsx";
import type { FactoryKind, Settings } from "./contract.ts";
import { FromBefore } from "./from-before.tsx";
import { GeneralRows } from "./general-rows.tsx";
import look from "./look.module.css";
import { LoopTimes } from "./loop-settings.tsx";
import { MergeRule } from "./merge-rule.tsx";
import { messages } from "./messages.ts";
import { Repositories } from "./repositories.tsx";
import { SkillSets } from "./skill-sets.tsx";
import { StartAppLine } from "./start-app.tsx";
import { StepList } from "./step-settings.tsx";

/** What the settings read. */
export const SETTINGS_READ = [
	"settings",
	"loops",
	"repositories",
	"catalog",
	"steps",
	"code",
	"copy",
	"skillSets",
	"skillFits",
] as const;

/** While they load. */
const NO_LOOPS: LoopsHere = { loops: [] };

export function FactorySettings({
	workspace,
	thing,
	held,
	readOnly,
}: ThingSettingsProps<typeof FactoryKind, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { settings, loops, repositories, catalog, steps, skillSets } = held.data;
	const loaded = useLoopsAt(workspace);
	const own = loaded ?? NO_LOOPS;
	const now = { ...held.data, ownLoops: own.loops };
	const note = useOriginNote(now, held.data.code);
	const may = readOnly ? undefined : held.can.configure;
	return (
		<div className={look.look} data-factory-settings="">
			<Differences may={may} now={now} own={own} />
			{may === undefined || loaded === undefined ? null : (
				<FromBefore may={may} now={now} own={own} workspace={workspace} />
			)}
			<PlaceRow location={settings.location} may={may} workspace={workspace} />
			<ModelRow may={may} model={settings.model} workspace={workspace} />
			<Repositories catalog={catalog} located={settings.location !== null} may={may} repositories={repositories} />
			<StepList
				checks={settings.check}
				loops={loops}
				may={may}
				note={note}
				sets={skillSets}
				steps={steps}
				workspace={workspace}
			/>
			<SkillSets may={may} sets={skillSets} />
			<LoopTimes loops={loops} may={may} shipped={note} />
			<MergeRule may={may} repositories={repositories} rule={settings.merge} shipped={note("settings.merge", "")} />
			<GeneralRows may={may} settings={settings} shipped={note} workspace={workspace} />
			{loaded === undefined ? null : <AsCode may={may} now={now} source={held.data.code} />}
			{may === undefined || loaded === undefined ? null : (
				<AsFiles copy={held.data.copy} may={may} now={now} own={own} workspace={workspace} />
			)}
			<RowList>
				<ValueRow href={links.href({ kind: "thing", workspace, thing }, HOW)} label={t("how")} />
				<ValueRow href={links.href({ kind: "thing", workspace, thing }, SCORE)} label={t("score")} />
			</RowList>
			<StartAppLine />
		</div>
	);
}

/** What every step's agents think with, unless the step says otherwise. */
function ModelRow({
	model,
	workspace,
	may,
}: {
	readonly model: Settings["model"];
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	return (
		<section data-factory-model="">
			<RowList>
				<ModelRows
					none={t("noModel")}
					onChange={may && ((next) => action.overlap((ctx) => may.changeSettings({ model: next }, ctx)))}
					value={model}
					workspace={workspace}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</section>
	);
}

/** The machine and the folder with the clones. */
function PlaceRow({
	location,
	workspace,
	may,
}: {
	readonly location: Settings["location"];
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	return (
		<>
			<RowList>
				<ValueRow
					control={
						<LocationPicker
							empty={messages.message("choosePlace")}
							look="row"
							onChange={
								may === undefined
									? undefined
									: (next) => void action.overlap((ctx) => may.changeSettings({ location: next }, ctx))
							}
							value={location}
							workspace={workspace}
						/>
					}
					description={t("placeLine")}
					label={t("place")}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}
