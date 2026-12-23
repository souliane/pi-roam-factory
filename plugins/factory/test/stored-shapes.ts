// This plugin's stored shapes (`shared/test/shapes.ts`); `npm run shapes` records new ones.

import { record, recordedIn, shapesOf } from "../../shared/test/shapes.ts";
import { CodeQuestion } from "../code-sync.ts";
import * as codeTables from "../code-tables.ts";
import * as contract from "../contract.ts";
import { SettingsCopies } from "../copy-store.ts";
import * as jobs from "../jobs.ts";
import { Pictures } from "../picture-store.ts";
import { FactoryPlace } from "../place.ts";
import * as question from "../question.ts";
import * as reports from "../reports.ts";
import * as scores from "../score-tables.ts";
import { SessionSkills, SkillFits, SkillLook, SkillSets, SkillWaits } from "../skill-tables.ts";
import { StepRows } from "../step-store.ts";
import { StrangerReviewKind } from "../stranger-review.ts";
import * as tables from "../tables.ts";

export { changed } from "../../shared/test/shapes.ts";

const FILE = new URL("./stored-shapes.json", import.meta.url);

export const shapes = () =>
	shapesOf([
		contract,
		question,
		jobs,
		reports,
		scores,
		tables,
		codeTables,
		{
			CodeQuestion,
			SettingsCopies,
			SkillSets,
			SkillFits,
			SkillLook,
			SessionSkills,
			SkillWaits,
			Pictures,
			StepRows,
			StrangerReviewKind,
			FactoryPlace,
		},
	]);
export const recorded = () => recordedIn(FILE);

if (import.meta.main) record(FILE, shapes());
