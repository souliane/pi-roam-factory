// This plugin's stored shapes (`shared/test/shapes.ts`); `npm run shapes` records new ones.

import { record, recordedIn, shapesOf } from "../../shared/test/shapes.ts";
import * as advice from "../advice.ts";
import * as contract from "../contract.ts";
import * as items from "../item-tables.ts";
import * as jobs from "../jobs.ts";
import { OldCards } from "../old-cards.ts";
import * as oldQuestion from "../old-question.ts";
import { Pictures } from "../picture-store.ts";
import { FactoryPlace } from "../place.ts";
import * as question from "../question.ts";
import * as reports from "../reports.ts";
import * as scores from "../score-tables.ts";
import { SessionSkills, SkillLook, SkillSets, SkillWaits } from "../skill-tables.ts";
import { StepRows } from "../step-store.ts";
import { StrangerReviewKind } from "../stranger-review.ts";
import * as tables from "../tables.ts";

export { changed } from "../../shared/test/shapes.ts";

const FILE = new URL("./stored-shapes.json", import.meta.url);

export const shapes = () =>
	shapesOf([
		advice,
		contract,
		question,
		oldQuestion,
		jobs,
		reports,
		scores,
		tables,
		items,
		{
			OldCards,
			SkillSets,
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
