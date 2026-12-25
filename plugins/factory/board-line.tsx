// One line of the Board: its repository and number, its title, one sentence that says why it is where it is, and its
// links. What waits for a person has the way to answer it right there.

import { Button, Chip, Text } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { memo } from "react";
import { inWords } from "../shared/when.ts";
import { withoutIds } from "../shared/without-ids.ts";
import type { MaySwitch } from "./access.ts";
import { dollars } from "./amounts.ts";
import { nameKey } from "./board-lanes.ts";
import { laneOf, type WorkItem } from "./contract.ts";
import { AskingLink, LineLinks } from "./line-links.tsx";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { whyOf } from "./names.ts";
import styles from "./pages.module.css";
import { Told } from "./setup-notices.tsx";
import { TurnMark } from "./turn-parts.tsx";
import { WayLine } from "./way-line.tsx";

/** Opens the question about a line. */
export type Answer = (item: Pick<WorkItem, "repository" | "key" | "request">) => void;

/** What the reader can do on a line; `undefined`: may not. */
type Pressed = { readonly answer: Answer | undefined; readonly maySwitch: MaySwitch | undefined };

export function Row({
	item,
	now,
	answer,
	maySwitch,
	inTicket = false,
	turnAbove = false,
}: Pressed & {
	readonly item: WorkItem;
	readonly now: number;
	readonly inTicket?: boolean;
	readonly turnAbove?: boolean;
}) {
	const { locale } = useMessages(messages);
	return (
		<Line
			answer={answer}
			inTicket={inTicket}
			item={item}
			maySwitch={maySwitch}
			since={inWords(item.since, now, locale)}
			turnAbove={turnAbove}
		/>
	);
}

/** One line; it draws again only when its item or its age in words changes. */
const Line = memo(function Line({
	item,
	since,
	answer,
	maySwitch,
	inTicket,
	turnAbove,
}: Pressed & {
	readonly item: WorkItem;
	readonly since: string;
	/** Whether its ticket's title stands above it already. */
	readonly inTicket: boolean;
	/** Whether its ticket says whose turn it is, for all its lines. */
	readonly turnAbove: boolean;
}) {
	const { t } = useMessages(messages);
	const { repository, number, leftovers } = item;
	const name = number === null ? repository : t("numbered", repository, number);
	return (
		<li className={inTicket ? styles.line : `${look.card} ${styles.line}`} data-factory-item={nameKey(item)}>
			<div className={styles.head}>
				<Text className={inTicket ? styles.title : styles.quiet}>
					<span className={look.code}>{name}</span> {item.state === "stuck" ? <Stuck /> : null}
					{turnAbove ? null : <TurnMark turn={item.turn} />}
				</Text>
				<Text className={styles.quiet}>{since}</Text>
			</div>
			{inTicket ? null : <Text className={styles.title}>{item.title}</Text>}
			<Why item={item} turnAbove={turnAbove} />
			<WayLine item={item} />
			{leftovers === null ? null : <Told semantic="warning">{withoutIds(leftovers)}</Told>}
			<div className={styles.links}>
				{answer === undefined ? null : <Answers answer={answer} item={item} name={name} />}
				<LineLinks item={item} maySwitch={maySwitch} name={name} turnAbove={turnAbove} />
			</div>
		</li>
	);
});

function Stuck() {
	const { t } = useMessages(messages);
	return (
		<Chip.Root density="compact" semantic="negative" variant="soft">
			<Chip.Label>{t("stuck")}</Chip.Label>
		</Chip.Root>
	);
}

/** Where a card asks, or will in a moment. */
const ASKED: ReadonlySet<WorkItem["state"]> = new Set(["asked", "asked-to-merge", "stuck"]);

/** What waits for a person: the factory's question here, an agent's in its session. */
function Answers({ item, name, answer }: { readonly item: WorkItem; readonly name: string; readonly answer: Answer }) {
	const { t } = useMessages(messages);
	const { request, waits } = item;
	const isAsked = waits === null && ASKED.has(item.state);
	return (
		<>
			{/* While a session waits, a card that is still there only stayed for words: it isn't this line's question. */}
			{request === null && isAsked ? <Text className={styles.quiet}>{t("asksSoon")}</Text> : null}
			{(request === null && !isAsked) || waits !== null || laneOf(item) !== "you" ? null : (
				<Button aria-label={t("answerOf", name)} onClick={() => answer(item)}>
					{t("answer")}
				</Button>
			)}
			<AskingLink item={item} name={name} />
		</>
	);
}

/** Why a line is where it is; what is done says what it cost. */
function Why({ item, turnAbove }: { readonly item: WorkItem; readonly turnAbove: boolean }) {
	const { t, locale } = useMessages(messages);
	const { cost, turn } = item;
	const why = whyOf(item, { word: t, busy: (what) => t("waitsBusy", what) });
	return (
		<Text className={styles.quiet}>
			{why}
			{turn === "hold" && !turnAbove && why !== t("waitsHold") ? ` ${t("turnHoldLine")}` : null}
			{laneOf(item) === "done" && cost !== null ? ` ${t("cost", dollars(cost, locale))}` : null}
		</Text>
	);
}
