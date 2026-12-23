// Who may import whom. `npm run check` reads it; a rule's comment is what a person gets to see.

const ENGINE = "^plugins/[^/]+/engine/";
const PURE = `${ENGINE}(decide|flow|flow-text|cards|case|words|facts|shapes|things|weakened|privacy|marks|red-main)[.]ts$`;
const PAGE = "^plugins/[^/]+/[^/]+[.]tsx$";
const TESTS = "^plugins/[^/]+/test/";

export default {
	forbidden: [
		{
			name: "no-circles",
			comment: "Two files that need each other are one, or a third is missing.",
			severity: "error",
			from: {},
			to: { circular: true },
		},
		{
			name: "engine-stands-alone",
			comment: "The engine is given everything it needs: it knows nothing of Pi Roam and of the plugin around it.",
			severity: "error",
			from: { path: ENGINE },
			to: { pathNot: [ENGINE, "^node:"], dependencyTypesNot: ["core"] },
		},
		{
			name: "deciding-is-pure",
			comment: "What decides reaches no program, clock or disk, not even through another file.",
			severity: "error",
			from: { path: PURE },
			to: {
				reachable: true,
				path: `${ENGINE}(gh|run|github|worktree|cleanup|tick)[.]ts$|^(node:)?(fs|child_process|timers|os|net|http)`,
			},
		},
		{
			name: "pages-stay-in-the-browser",
			comment: "A page reaches nothing of the server, not even through another file.",
			severity: "error",
			from: { path: PAGE },
			to: { reachable: true, path: "/pi-roam/.*/v1/server|^(node:)?(fs|child_process|crypto|os|net|http)" },
		},
		{
			name: "tests-stay-outside",
			comment: "Nothing that runs needs a test.",
			severity: "error",
			from: { pathNot: TESTS },
			to: { path: TESTS },
		},
		{
			name: "found",
			comment: "An import that leads nowhere would also escape every rule above.",
			severity: "error",
			from: {},
			to: { couldNotResolve: true },
		},
	],
	options: {
		doNotFollow: { path: "node_modules" },
		exclude: { path: "[.]css$" },
		tsPreCompilationDeps: false,
		tsConfig: { fileName: "tsconfig.json" },
		enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "types", "default"] },
	},
};
