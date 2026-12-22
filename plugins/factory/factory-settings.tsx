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
import type { MayConfigure } from "./access.ts";
import { HOW, SCORE } from "./app-links.ts";
import { Differences, useShippedNote } from "./code-differences.tsx";
import { AsFiles } from "./code-rows.tsx";
import type { FactoryKind, Settings } from "./contract.ts";
import { GeneralRows } from "./general-rows.tsx";
import look from "./look.module.css";
import { LoopTimes } from "./loop-settings.tsx";
import { MergeRule } from "./merge-rule.tsx";
import { messages } from "./messages.ts";
import { ModelRows } from "./model-rows.tsx";
import { Repositories } from "./repositories.tsx";
import { StartAppLine } from "./start-app.tsx";
import { StepList } from "./step-settings.tsx";

/** What the settings read. */
export const SETTINGS_READ = ["settings", "loops", "ownLoops", "repositories", "catalog", "steps"] as const;

export function FactorySettings({
	workspace,
	thing,
	held,
	readOnly,
}: ThingSettingsProps<typeof FactoryKind, typeof SETTINGS_READ>) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { settings, loops, repositories, catalog, steps } = held.data;
	const shipped = useShippedNote(held.data);
	const may = readOnly ? undefined : held.can.configure;
	return (
		<div className={look.look} data-factory-settings="">
			<Differences may={may} now={held.data} />
			<PlaceRow location={settings.location} may={may} workspace={workspace} />
			<ModelRow may={may} model={settings.model} workspace={workspace} />
			<Repositories catalog={catalog} located={settings.location !== null} may={may} repositories={repositories} />
			<StepList
				loops={loops}
				may={may}
				steps={steps}
				triesLine={shipped("settings.tries", t("triesLine"))}
				workspace={workspace}
			/>
			<LoopTimes loops={loops} may={may} shipped={shipped} />
			<MergeRule
				may={may}
				repositories={repositories}
				rule={settings.merge}
				shipped={shipped("settings.merge", "")}
			/>
			<GeneralRows may={may} settings={settings} shipped={shipped} />
			{may === undefined ? null : <AsFiles may={may} now={held.data} workspace={workspace} />}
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
	const action = useAction(may);
	return (
		<section data-factory-model="">
			<RowList>
				<ModelRows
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
