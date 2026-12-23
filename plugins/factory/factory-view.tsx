// The view of a factory: what runs and what stands in the way at the top, then the Board or the Loops.

import { ButtonLink, Stack, Tabs } from "@earendil-works/elanor-react";
import { SettingsIcon, type ThingViewProps, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useMemo } from "react";
import { LoopsAt, useHasLoops } from "../loops/contract.web.ts";
import { Board } from "./board.tsx";
import type { FactoryKind } from "./contract.ts";
import { FactoryAt } from "./factory-at.ts";
import { FactoryHead } from "./factory-head.tsx";
import { BeforeNotice } from "./from-before.tsx";
import { HowPage } from "./how-it-works.tsx";
import { useRemembered } from "./last-factory.ts";
import look from "./look.module.css";
import { Loops } from "./loops.tsx";
import { messages } from "./messages.ts";
import { NewTicket, ticketFor } from "./new-ticket.tsx";
import styles from "./pages.module.css";
import { ScorePage } from "./score-page.tsx";
import { PauseNotice, SetupNotices } from "./setup-notices.tsx";
import { SkillNotice } from "./skill-sets.tsx";
import { type Part, TABS } from "./view-route.ts";

/** What the view reads. */
export const VIEW_READ = [
	"settings",
	"loops",
	"preset",
	"pause",
	"repositories",
	"runs",
	"tickets",
	"board",
	"figures",
] as const;

type Props = ThingViewProps<typeof FactoryKind, typeof VIEW_READ, Part>;

type Shown = Props & { readonly data: Props["held"]["data"] };

export function FactoryScreen(props: Props) {
	const { workspace, thing, held, route } = props;
	useRemembered(thing);
	// Read whatever page shows, so that the way back to the Board waits for nothing.
	const data = { ...held.data };
	const back = () => route.go("board");
	if (route.value === "how") return <Page part="how">{<HowPage onBack={back} />}</Page>;
	if (route.value === "score")
		return (
			<Page part="score">
				<ScorePage onBack={back} thing={thing} workspace={workspace} />
			</Page>
		);
	return <Factory {...props} data={data} />;
}

/** One of the pages beside the Board. */
function Page({ part, children }: { readonly part: Part; readonly children: ReactNode }) {
	return (
		<div className={`${look.look} ${styles.page}`} data-factory-view={part}>
			{children}
		</div>
	);
}

function Factory(props: Shown) {
	const { workspace, thing, held, route } = props;
	const { t } = useMessages(messages);
	const links = useLinks();
	const ticket = ticketFor(held);
	const hasLoops = useHasLoops(workspace);
	const settingsHref = links.href({ kind: "thing", workspace, thing }, { kind: "settings" });
	return (
		<Stack
			align="stretch"
			className={`${look.look} ${styles.page} ${route.value === "board" ? styles.wide : ""}`}
			data-factory-view={route.value}
			gap="large"
		>
			<Top data={props.data} hasLoops={hasLoops} held={held} part={route.value} settingsHref={settingsHref} />
			<div className={styles.head}>
				{ticket === undefined ? null : <NewTicket ticket={ticket} />}
				<ButtonLink hierarchy="tertiary" href={settingsHref} iconStart={<SettingsIcon />}>
					{t("settings")}
				</ButtonLink>
			</div>
			<Parts {...props} />
		</Stack>
	);
}

/** What it does now, and what stands in its way. */
function Top({
	data,
	hasLoops,
	held,
	part,
	settingsHref,
}: Pick<Shown, "data" | "held"> & {
	/** Whether somebody made a loop in this place. */
	readonly hasLoops: boolean;
	readonly part: Part;
	readonly settingsHref: string;
}) {
	const { settings, preset, pause, repositories, runs, figures, board } = data;
	const { switch: maySwitch, configure } = held.can;
	return (
		<Stack align="stretch" gap="small">
			<FactoryHead
				figures={figures}
				may={maySwitch}
				preset={preset}
				settingsHref={configure === undefined ? undefined : settingsHref}
			/>
			{pause === null ? null : <PauseNotice pause={pause} />}
			<SkillNotice board={board.rows} settingsHref={configure === undefined ? undefined : settingsHref} />
			{configure === undefined ? null : <BeforeNotice may={configure} settingsHref={settingsHref} />}
			{/* A factory of own loops alone needs no repository, so nothing is missing. */}
			{repositories.length === 0 && hasLoops ? null : (
				<SetupNotices
					located={settings.location !== null}
					may={maySwitch}
					repositories={repositories}
					runs={part === "board" ? runs : NO_RUNS}
					settingsHref={configure === undefined ? undefined : settingsHref}
				/>
			)}
		</Stack>
	);
}

/** The Loops tell their failures themselves. */
const NO_RUNS = [] as const;

/** The Board and the Loops, one at a time. */
function Parts({ workspace, thing, data, held, route }: Shown) {
	const { t } = useMessages(messages);
	const { settings, loops, runs, tickets, board } = data;
	const { switch: maySwitch, configure } = held.can;
	const at = useMemo(() => ({ workspace, thing }), [workspace, thing]);
	const located = settings.location !== null;
	return (
		<Tabs.Root
			onValueChange={(next) => {
				const part = TABS.find((each) => each === next);
				if (part !== undefined) route.go(part);
			}}
			value={route.value}
		>
			<Tabs.List aria-label={t("parts")}>
				{TABS.map((part) => (
					<Tabs.Tab key={part} value={part}>
						{t(part)}
					</Tabs.Tab>
				))}
				<Tabs.Indicator />
			</Tabs.List>
			<Tabs.Panel className={styles.panel} value="board">
				<FactoryAt.Provider value={at}>
					<Board
						items={board.rows}
						label={settings.label}
						loops={loops}
						mayAnswer={configure !== undefined}
						maySwitch={maySwitch}
						runs={runs}
						tickets={tickets.rows}
					/>
				</FactoryAt.Provider>
			</Tabs.Panel>
			<Tabs.Panel className={styles.panel} value="loops">
				<Loops label={settings.label} located={located} loops={loops} may={maySwitch} runs={runs} />
				<LoopsAt workspace={workspace} />
			</Tabs.Panel>
		</Tabs.Root>
	);
}
