// When a loop ran last and when it runs next, in words.

import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { inWords, useNow } from "./when.ts";

export function RunTimes({
	running,
	lastRunAt,
	nextRunAt,
	atWork,
	off,
}: {
	readonly running: boolean;
	readonly lastRunAt: EpochMs | null;
	readonly nextRunAt: EpochMs | null;
	/** What it says while it runs. */
	readonly atWork: string;
	/** What it says without a next run. */
	readonly off: string;
}) {
	const { t, locale } = useMessages(messages);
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
