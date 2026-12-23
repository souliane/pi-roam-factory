// The line's own part: the machine Pi runs on, and what is left of the AI allowance.

import { Text } from "@earendil-works/elanor-react";
import { idOf, PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import { useMessages, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { inWords } from "../shared/when.ts";
import { type Allowance, type AllowanceProblem, type Login, type Room, type StatusId, StatusKind } from "./contract.ts";
import type { Said, StatusPart } from "./contract.web.ts";
import { leftTone, roomTones, whyUnknown } from "./figures.ts";
import { messages } from "./messages.ts";
import { Part, Row } from "./row.tsx";
import styles from "./status.module.css";
import { allowanceFigures, leftInWords, loadInWords, roomFigures, type Say, shareInWords, shortTime } from "./words.ts";

type Props = { readonly now: number; readonly children: (said: Said) => ReactNode };

const NOTHING: Said = { figures: [] };
const LINE = { kind: StatusKind } as const;
/** What the line and its view read. */
export const STATUS_READ = ["room", "allowance"] as const;

function MachineAndAllowance({ now, children }: Props) {
	const lines = useThings(PI_WORKSPACE, LINE);
	const [line] = lines.kind === "ready" ? lines.rows.flatMap((row) => idOf(StatusKind, row) ?? []) : [];
	if (line === undefined) return children(NOTHING);
	return (
		<Held line={line} now={now}>
			{children}
		</Held>
	);
}

function Held({ line, now, children }: Props & { readonly line: StatusId }) {
	const { t, locale } = useMessages(messages);
	const hold = useThing(StatusKind, PI_WORKSPACE, line, STATUS_READ);
	if (hold.kind !== "ready") return children(NOTHING);
	const { room, allowance } = hold.held.data;
	const say = { t, locale, now };
	return children({
		figures: [...roomFigures(room, say), ...allowanceFigures(allowance, say)],
		details: () => <MachineAndAllowanceDetails allowance={allowance} now={now} room={room} />,
	});
}

/** Every figure of the machine and the allowance, each with what it means now. */
export function MachineAndAllowanceDetails({
	room,
	allowance,
	now,
}: {
	readonly room: Room | null;
	readonly allowance: Allowance | null;
	readonly now: number;
}) {
	return (
		<>
			{room === null ? null : <Machine now={now} room={room} />}
			{allowance === null ? null : <Left allowance={allowance} now={now} />}
		</>
	);
}

/** The machine and the allowance: what the plugin says itself. */
export const OWN_PART: StatusPart = { name: "souliane.status.machine", order: 0, component: MachineAndAllowance };

function useSay(now: number): Say {
	const { t, locale } = useMessages(messages);
	return { t, locale, now };
}

function Machine({ room, now }: { readonly room: Room; readonly now: number }) {
	const { t, locale } = useSay(now);
	const { at, away, load, processors, memory, disk } = room;
	const tones = roomTones(room);
	const told = (share: number | null) => (share === null ? t("notTold") : shareInWords(share, locale));
	if (at === null)
		return (
			<Part name={t("machine")}>
				<Text className={styles.note}>{t("neverRead")}</Text>
			</Part>
		);
	return (
		<Part name={t("machine")}>
			<Row
				label={t("loadLabel")}
				share={load === null || processors === null ? null : Math.min(1, load / processors)}
				tone={tones.load}
				value={loadWords(room, { t, locale, now })}
			/>
			<Row label={t("memoryLabel")} share={memory} tone={tones.memory} value={told(memory)} />
			<Row label={t("diskLabel")} share={disk} tone={tones.disk} value={told(disk)} />
			<Text className={away ? styles.wrong : styles.note}>
				{t(away ? "awaySince" : "readAt", inWords(at, now, locale))}
			</Text>
		</Part>
	);
}

function loadWords({ load, processors }: Room, { t, locale }: Say): string {
	if (load === null) return t("notTold");
	const words = loadInWords(load, locale);
	return processors === null ? words : t("loadOf", words, processors);
}

const PROBLEMS = {
	away: "allowanceAway",
	missing: "allowanceMissing",
	form: "allowanceForm",
	old: "allowanceOld",
} as const satisfies Record<AllowanceProblem | "old", string>;

function Left({ allowance, now }: { readonly allowance: Allowance; readonly now: number }) {
	const { t } = useSay(now);
	const problem = whyUnknown(allowance, now);
	const note = (text: string) => <Text className={styles.note}>{text}</Text>;
	if (problem !== null) return <Part name={t("allowance")}>{note(t(PROBLEMS[problem]))}</Part>;
	return (
		<Part name={t("allowance")}>
			{allowance.logins.length === 0 ? note(t("allowanceNone")) : null}
			{allowance.logins.map((login) => (
				<LoginRow key={login.name} login={login} now={now} />
			))}
		</Part>
	);
}

/** A sign-in seen longer ago than this says since when. */
const SEEN_OLD_MS = 60 * 60_000;

function LoginRow({ login: { name, left, backAt, seenAt }, now }: { readonly login: Login; readonly now: number }) {
	const { t, locale } = useSay(now);
	if (left === null) return <Row label={name} note={t("leftUnknown")} share={null} tone="calm" value="" />;
	const notes = [
		...(backAt === null || left === 1 ? [] : [t("back", shortTime(backAt, now, locale))]),
		...(now - seenAt > SEEN_OLD_MS ? [t("seen", inWords(seenAt, now, locale))] : []),
	];
	return (
		<Row
			label={name}
			note={notes.length === 0 ? undefined : notes.join(" · ")}
			share={left}
			tone={leftTone(left)}
			value={leftInWords(left, locale)}
		/>
	);
}
