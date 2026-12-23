// This plugin's stored shapes (`shared/test/shapes.ts`); `npm run shapes` records new ones.

import { record, recordedIn, shapesOf } from "../../shared/test/shapes.ts";
import * as contract from "../contract.ts";
import * as jobs from "../jobs.ts";
import * as tables from "../tables.ts";

export { changed } from "../../shared/test/shapes.ts";

const FILE = new URL("./stored-shapes.json", import.meta.url);

export const shapes = () => shapesOf([contract, jobs, tables]);
export const recorded = () => recordedIn(FILE);

if (import.meta.main) record(FILE, shapes());
