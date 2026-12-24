// A line's links: the two that matter in its state in sight, with its pictures; the others behind "More", with whose
// turn it is.

import { ButtonLink, Link, Menu } from "@earendil-works/elanor-react";
import { ErrorLine, SheetFrame, useLinks, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import type { MaySwitch } from "./access.ts";
import { IN_CODING, ITS_CHANGE } from "./app-links.ts";
import { isInReview, laneOf, type WorkItem } from "./contract.ts";
import { useFactoryAt } from "./factory-at.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { Pictures } from "./pictures.tsx";
import { useSessionWay } from "./session-way.tsx";
import { LineSteps } from "./steps-sheet.tsx";
import { TextButton } from "./text-button.tsx";
import { GoOn, MoreMenu, TurnItems, useTurn } from "./turn-parts.tsx";
import { webAddress } from "./web-address.ts";

type Named = {
	readonly item: WorkItem;
	/** The line's name, for a screen reader. */
	readonly name: string;
};

const IN_SIGHT = 2;

export function LineLinks({
	item,
	name,
	turnAbove,
	maySwitch,
}: Named & {
	/** Whether its ticket shows whose turn it is, for all its lines. */
	readonly turnAbove: boolean;
	readonly maySwitch: MaySwitch | undefined;
}) {
	const { t } = useMessages(messages);
	const { links, sessionError } = useLineLinks({ item, name });
	const sheets = useSheet();
	const at = useFactoryAt();
	const { repository, key, turn } = item;
	const { say, error } = useTurn(laneOf(item) === "done" ? undefined : maySwitch, (may, next, ctx) =>
		may.setTurn({ repository, key, turn: next }, ctx),
	);
	return (
		<>
			{links.slice(0, IN_SIGHT).map((link) => (
				<InSight key={link.label} {...link} />
			))}
			{item.seen.length === 0 ? null : (
				<TextButton onPress={() => sheets.open(PICTURES)} says={t("picturesOf", name)}>
					{t("picturesCount", item.seen.length)}
				</TextButton>
			)}
			{turnAbove ? null : <GoOn name={name} say={say} turn={turn} />}
			<MoreMenu name={name}>
				<TurnItems name={name} say={say} turn={turn} />
				<Menu.Group>
					{links.slice(IN_SIGHT).map((link) => (
						<InMore key={link.label} {...link} />
					))}
					<Menu.Item aria-label={t("howLinkOf", name)} onClick={() => sheets.open(STEPS)}>
						{t("howLink")}
					</Menu.Item>
				</Menu.Group>
			</MoreMenu>
			<ErrorLine text={error ?? sessionError} />
			{sheets.isOpen(PICTURES) ? (
				<SheetFrame onClose={sheets.close} title={name}>
					<Pictures at={at} seen={item.seen} />
				</SheetFrame>
			) : null}
			{sheets.isOpen(STEPS) ? (
				<SheetFrame onClose={sheets.close} title={name}>
					<div className={look.look}>
						<LineSteps item={item} />
					</div>
				</SheetFrame>
			) : null}
		</>
	);
}

const PICTURES = "pictures";
const STEPS = "steps";
const OUTSIDE = { rel: "noopener noreferrer", target: "_blank" } as const;

type LineLink = {
	readonly label: string;
	readonly says: string;
	readonly href: string;
	readonly isOutside?: true;
	/** Instead of the link, for a session that left the lists. */
	readonly onPress?: (() => void) | undefined;
};

function InSight({ label, says, href, isOutside, onPress }: LineLink) {
	return onPress === undefined ? (
		<Link aria-label={says} href={href} {...(isOutside ? OUTSIDE : {})}>
			{label}
		</Link>
	) : (
		<TextButton onPress={onPress} says={says}>
			{label}
		</TextButton>
	);
}

function InMore({ label, says, href, isOutside, onPress }: LineLink) {
	return onPress === undefined ? (
		<Menu.LinkItem aria-label={says} closeOnClick href={href} {...(isOutside ? OUTSIDE : {})}>
			{label}
		</Menu.LinkItem>
	) : (
		<Menu.Item aria-label={says} onClick={onPress}>
			{label}
		</Menu.Item>
	);
}

/** Every link a line has, those that matter now first: the session at work, else the change; then its page. */
function useLineLinks({ item: { url, building, review, state }, name }: Named) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const built = useSessionWay(building);
	const reviewed = useSessionWay(review);
	const page = webAddress(url ?? undefined);
	const into = (session: NonNullable<WorkItem["building"]>, { restore }: typeof built, to: typeof IN_CODING) => ({
		href: links.href({ kind: "workspace", workspace: session }, to),
		onPress: restore && (() => restore(to)),
	});
	const all = {
		page:
			page === undefined
				? undefined
				: ({ label: t("onGitHub"), says: t("onGitHubOf", name), href: page, isOutside: true } as const),
		change:
			building === null
				? undefined
				: { label: t("change"), says: t("changeOf", name), ...into(building, built, ITS_CHANGE) },
		built:
			building === null
				? undefined
				: { label: t("built"), says: t("builtOf", name), ...into(building, built, IN_CODING) },
		review:
			review === null
				? undefined
				: { label: t("review"), says: t("reviewOf", name), ...into(review, reviewed, IN_CODING) },
	};
	const ordered: LineLink[] = orderIn(state).flatMap((each) => all[each] ?? []);
	return { links: ordered, sessionError: built.error ?? reviewed.error };
}

function orderIn(state: WorkItem["state"]) {
	if (isInReview(state)) return ["review", "page", "change", "built"] as const;
	if (state === "building" || state === "fixing") return ["built", "page", "change", "review"] as const;
	return ["change", "page", "review", "built"] as const;
}

/** The way into the session whose agent asks something; nothing while none does. */
export function AskingLink({ item: { waits, state, building, review }, name }: Named) {
	const { t } = useMessages(messages);
	const links = useLinks();
	// A review's session while it is reviewed, else the one that builds or repairs.
	const asking = isInReview(state) ? review : building;
	if (waits !== "answer" || asking === null) return null;
	return (
		<ButtonLink
			aria-label={t("answerInSessionOf", name)}
			href={links.href({ kind: "workspace", workspace: asking }, IN_CODING)}
		>
			{t("answerInSession")}
		</ButtonLink>
	);
}
