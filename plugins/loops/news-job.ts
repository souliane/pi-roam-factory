// The job that tells a person about one run.

import { News } from "./jobs.ts";
import { tellPerson } from "./run.ts";
import { insisting, type Parts } from "./store-parts.ts";

export function newsJob({ self, rows, tx }: Parts) {
	return self.job(News, {
		run: async ({ run, name, text }, ctx) => {
			const row = await tx((own) => own.get(rows.runs, { run }), ctx);
			if (row !== undefined) await insisting(() => tellPerson({ run: row, name, text }, ctx), ctx);
			return {};
		},
	});
}
