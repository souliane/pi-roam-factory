// The borders between the plugins, for types too: whoever leans on another plugin's types knows it as well. The rules in
// `.dependency-cruiser.mjs` are about what runs, and leave types out.

import whatRuns from "./.dependency-cruiser.mjs";

/** Shows both side by side in a real browser, so it has to make a factory. */
const SHOWS_BOTH = "^plugins/status/test/pictures[.]test[.]ts$";

export default {
	forbidden: [
		{
			name: "nobody-knows-factory",
			comment:
				"What is useful without Factory works with it switched off: Factory knows the others, they don't know it.",
			severity: "error",
			from: { path: "^plugins/", pathNot: ["^plugins/factory/", SHOWS_BOTH] },
			to: { path: "^plugins/factory/" },
		},
		{
			name: "comes-alone",
			comment:
				"The Inbox and the to-do list can be installed from their own folder alone, so all they need is in it.",
			severity: "error",
			from: { path: "^plugins/(inbox|todo)/", pathNot: "^plugins/[^/]+/test/" },
			to: { path: "^plugins/", pathNot: "^plugins/$1/" },
		},
		{
			name: "by-the-contract",
			comment:
				"A plugin uses another by its contract*.ts alone; the rest may change any day. Tests may look inside.",
			severity: "error",
			from: { path: "^plugins/([^/]+)/", pathNot: "^plugins/[^/]+/test/" },
			to: {
				path: "^plugins/",
				pathNot: ["^plugins/$1/", "^plugins/shared/", "^plugins/[^/]+/contract[.][a-z.]*ts$"],
			},
		},
	],
	options: { ...whatRuns.options, tsPreCompilationDeps: true },
};
