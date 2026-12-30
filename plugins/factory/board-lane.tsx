// A lane of the Board with its entries: single lines, and tickets with their repositories below them.

import { Button, Heading, Stack, Text } from "@earendil-works/elanor-react";
import { ConfirmPopover, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { MaySwitch } from "./access.ts";
import { type Entry, nameKey, turnOf } from "./board-lanes.ts";
import { type Answer, Row } from "./board-line.tsx";
import { type Lane, laneOf, type Ticket, type WorkItem } from "./contract.ts";
import { Fold } from "./fold.tsx";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { LANE_WORDS } from "./names.ts";
import { styles } from "./pages.ts";
import { TicketTurn } from "./ticket-turn.tsx";
import { LANE_TONES } from "./tones.ts";
import { TurnMark } from "./turn-parts.tsx";

type Shared = {
	readonly now: number;
	readonly answer: Answer | undefined;
	readonly maySwitch: MaySwitch | undefined;
};

/** A lane: its name with how many it holds, and its entries; Done opens at a press. */
export function LaneSection({
	lane,
	entries,
	...shared
}: Shared & { readonly lane: Lane; readonly entries: readonly Entry[] }) {
	const { t } = useMessages(messages);
	if (lane === "done")
		return (
			<section className={styles.doneLane} data-factory-lane={lane}>
				{entries.length === 0 ? (
					<>
						<LaneName count={0} lane={lane} />
						<Text className={styles.quiet}>{t("laneDoneEmpty")}</Text>
					</>
				) : (
					<Fold
						heading={(button) => (
							<Heading level={2} size={6}>
								{button}
							</Heading>
						)}
						title={<LaneWords count={entries.length} lane={lane} />}
					>
						<Entries entries={entries} {...shared} />
					</Fold>
				)}
			</section>
		);
	const words = LANE_WORDS[lane];
	return (
		<section data-factory-lane={lane}>
			<LaneName count={entries.length} lane={lane} />
			<Text className={styles.quiet}>{t(entries.length === 0 ? words.empty : words.line)}</Text>
			{entries.length === 0 ? null : <Entries entries={entries} {...shared} />}
		</section>
	);
}

type Counted = { readonly lane: Lane; readonly count: number };

function LaneName(lane: Counted) {
	return (
		<Heading level={2} size={6}>
			<LaneWords {...lane} />
		</Heading>
	);
}

/** A lane's name after its dot, and how many it holds. */
function LaneWords({ lane, count }: Counted) {
	const { t } = useMessages(messages);
	return (
		<span className={look.name}>
			<span aria-hidden="true" className={look.dot} data-tone={LANE_TONES[lane]} />
			{t(lane === "done" ? "laneDone" : LANE_WORDS[lane].name)}{" "}
			{count === 0 ? null : <span className={look.count}>{count}</span>}
		</span>
	);
}

function Entries({ entries, ...shared }: Shared & { readonly entries: readonly Entry[] }) {
	return (
		<ul className={styles.cards}>
			{entries.map((entry) =>
				entry.kind === "line" ? (
					<Row item={entry.item} key={nameKey(entry.item)} {...shared} />
				) : (
					<TicketGroup items={entry.items} key={entry.ticket.ticket} ticket={entry.ticket} {...shared} />
				),
			)}
		</ul>
	);
}

/** A ticket: its title, how far it is, its repositories (those finished folded), and a way to stop it. */
function TicketGroup({
	ticket,
	items,
	...shared
}: Shared & { readonly ticket: Ticket; readonly items: readonly WorkItem[] }) {
	const { t } = useMessages(messages);
	const { maySwitch } = shared;
	const open = items.filter((item) => laneOf(item) !== "done");
	const turn = turnOf(open);
	const finished = items.filter((item) => laneOf(item) === "done");
	return (
		<li className={`${look.card} ${styles.ticket}`} data-factory-ticket={ticket.ticket}>
			<Stack align="center" direction="row" gap="small" wrap="wrap">
				<div className={styles.ticketWords}>
					<Text className={styles.title}>{ticket.title}</Text>
					<Text className={styles.quiet}>
						{t("ticketDone", finished.length, items.length)}
						<TurnMark turn={turn} />
						{turn === "hold" ? ` ${t("turnHoldTicket")}` : null}
					</Text>
				</div>
				{maySwitch === undefined || open.length === 0 ? null : (
					<div className={styles.links}>
						<TicketTurn may={maySwitch} ticket={ticket} turn={turn} />
						<ConfirmPopover
							act={t("ticketStop")}
							onConfirm={async (ctx) => {
								await maySwitch.closeTicket({ ticket: ticket.ticket }, ctx);
							}}
							text={t("ticketStopWarning")}
							title={t("ticketStopQuestion")}
							trigger={
								<Button density="compact" hierarchy="tertiary">
									{t("ticketStop")}
								</Button>
							}
						/>
					</div>
				)}
			</Stack>
			{open.length === 0 ? null : <Rows items={open} turnAbove={turn !== null} {...shared} />}
			{finished.length === 0 ? null : (
				<Fold title={t("finishedLines", finished.length)}>
					<Rows items={finished} {...shared} />
				</Fold>
			)}
		</li>
	);
}

/** A ticket's lines: each its repository, the title being the ticket's. */
function Rows({
	items,
	...row
}: Shared & {
	readonly items: readonly WorkItem[];
	/** Whether the ticket says whose turn it is, for all of them. */
	readonly turnAbove?: boolean;
}) {
	return (
		<ul className={styles.lines}>
			{items.map((item) => (
				<Row inTicket item={item} key={nameKey(item)} {...row} />
			))}
		</ul>
	);
}
