// Breaks the code on purpose, one place at a time, and counts where no test notices (`npm run mutation`; by itself every
// Monday). Only where a silent mistake would do the most harm.

const ENGINE = "plugins/*/engine";

export default {
	mutate: ["flow", "push-guard", "privacy", "cleanup"].map((name) => `${ENGINE}/${name}.ts`),
	testRunner: "tap",
	tap: {
		forceBail: false, // a killed run leaves no counts behind
		// The tests that are there for these files; with all of the engine's it takes hours.
		testFiles: ["flow", "code-loop", "review-loop", "ship-loop", "push-guard", "privacy", "cleanup"].map(
			(name) => `plugins/*/test/engine/${name}.test.ts`,
		),
		nodeArgs: ["--disable-warning=ExperimentalWarning", "--test-reporter=tap", "-r", "{{hookFile}}", "{{testFile}}"],
	},
	tsconfigFile: "none", // it would be rewritten with a part of TypeScript that version 7 no longer has
	coverageAnalysis: "perTest",
	ignorePatterns: ["evals", "docs/pictures", "coverage", "plugins/dictate", "plugins/inbox"],
	reporters: ["clear-text", "progress-append-only"],
	thresholds: { high: 95, low: 90, break: 85 },
	concurrency: 6,
	allowEmpty: false,
};
