// When a loop ran last and when it runs next, in words.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { useNow } from "./now.ts";
import styles from "./shared.module.css";
import type { RunTimeWords } from "./texts.ts";
import { inWords } from "./when.ts";

export function RunTimes({
	running,
	lastRunAt,
	nextRunAt,
	atWork,
	off,
	t,
	locale,
}: {
	readonly running: boolean;
	readonly lastRunAt: EpochMs | null;
	readonly nextRunAt: EpochMs | null;
	/** What it says while it runs. */
	readonly atWork: string;
	/** What it says without a next run. */
	readonly off: string;
	readonly t: RunTimeWords;
	readonly locale: string | undefined;
}) {
	const now = useNow();
	const next = () => {
		if (running) return atWork;
		if (nextRunAt === null) return off;
		return nextRunAt <= now ? t("nextRunSoon") : t("nextRun", inWords(nextRunAt, now, locale));
	};
	return (
		<ul className={styles.runs}>
			<li>{lastRunAt === null ? t("neverRan") : t("lastRun", inWords(lastRunAt, now, locale))}</li>
			<li>{next()}</li>
		</ul>
	);
}
