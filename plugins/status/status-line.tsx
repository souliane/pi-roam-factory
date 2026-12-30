// The status line: one short line in Pi's title bar on every page, made of the parts plugins bring. Only what isn't calm
// takes a colour; a press opens the details. On a narrow screen it says the two things that matter most now.

import { Button, Stack } from "@earendil-works/elanor-react";
import { Popover, useMessages, useNarrowViewport, usePopup, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { Fragment, type ReactNode } from "react";
import { useNow } from "../shared/now.ts";
import { type Said, type StatusPart, StatusParts } from "./contract.web.ts";
import { mostUrgent } from "./figures.ts";
import { messages } from "./messages.ts";
import styles from "./status.module.css";

const NO_PARTS: readonly StatusPart[] = [];

type FromPart = Said & { readonly part: string };

/** The page's hold of the line: it draws nothing while no part has anything to say. */
export function StatusLineHold() {
	const parts = useRegistry(StatusParts) ?? NO_PARTS;
	const now = useNow();
	return (
		<Collected now={now} parts={parts} said={[]}>
			{(said) =>
				said.length === 0 ? null : (
					// biome-ignore lint/correctness/useUniqueElementIds: the item's name in Pi's title bar, and there is one line.
					<TitleBarItem id="souliane.status">
						<StatusLine said={said} />
					</TitleBarItem>
				)
			}
		</Collected>
	);
}

/** Asks each part in turn: every one is a component of its own, so it may hold what it reads. */
function Collected({
	parts: [part, ...others],
	said,
	now,
	children,
}: {
	readonly parts: readonly StatusPart[];
	readonly said: readonly FromPart[];
	readonly now: number;
	readonly children: (said: readonly FromPart[]) => ReactNode;
}) {
	if (part === undefined) return children(said);
	const { name, component: Reads } = part;
	return (
		<Reads now={now}>
			{(more) => (
				<Collected
					key={name}
					now={now}
					parts={others}
					said={more.figures.length === 0 ? said : [...said, { ...more, part: name }]}
				>
					{children}
				</Collected>
			)}
		</Reads>
	);
}

function StatusLine({ said }: { readonly said: readonly FromPart[] }) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const isNarrow = useNarrowViewport();
	const figures = said.flatMap(({ part, figures: own }) =>
		own.map((figure) => ({ ...figure, key: `${part} ${figure.key}` })),
	);
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<Button
						aria-label={t("line", figures.map(({ words }) => words).join(", "))}
						className={styles.line}
						data-status-line=""
						density="compact"
						hierarchy="tertiary"
						semantic="neutral"
					/>
				}
			>
				{(isNarrow ? mostUrgent(figures) : figures).map(({ key, tone, words }) => (
					<span className={styles.figure} data-tone={tone} key={key}>
						{words}
					</span>
				))}
			</Popover.Trigger>
			<Popover.Portal>
				<Popover.Positioner align="end" sideOffset={4}>
					<Popover.Popup aria-label={t("details")} className={styles.popup} data-status-details="">
						<Stack align="stretch" gap="large">
							{said.map(({ part, details }) => (
								<Fragment key={part}>{details?.(() => popup.onOpenChange(false))}</Fragment>
							))}
						</Stack>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
