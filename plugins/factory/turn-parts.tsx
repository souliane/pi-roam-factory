// Whose turn it is, on the page: the word for it on a line or a ticket, its choices under "More", and "Go on" in sight
// of what is on hold.

import { Chip, Menu } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import type { MaySwitch } from "./access.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { TextButton } from "./text-button.tsx";
import type { Turn } from "./turn.ts";

/** Says it; `undefined`: the reader may not, or the work is done. */
type Say = ((turn: Turn) => void) | undefined;

/** `may`: `undefined` where nothing can be said. */
export function useTurn(
	may: MaySwitch | undefined,
	send: (may: MaySwitch, turn: Turn, ctx: Context) => Promise<unknown>,
): { readonly say: Say; readonly error: string | undefined } {
	const action = useAction(may);
	const say = may === undefined ? undefined : (turn: Turn) => void action.run((ctx) => send(may, turn, ctx));
	return { say, error: action.error };
}

/** "More" of a line or a ticket. */
export function MoreMenu({ name, children }: { readonly name: string; readonly children: ReactNode }) {
	const { t } = useMessages(messages);
	return (
		<Menu.Root>
			<Menu.Trigger aria-label={t("moreOf", name)} className={styles.textButton}>
				{t("more")}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Positioner align="start" sideOffset={4}>
					<Menu.Popup>{children}</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}

/** What was said, in a word, with a space before it: it stands behind other words. */
export function TurnMark({ turn }: { readonly turn: Turn }) {
	const { t } = useMessages(messages);
	if (turn === null) return null;
	return (
		<>
			{" "}
			<Chip.Root density="compact" semantic={turn === "hold" ? "warning" : "neutral"} variant="soft">
				<Chip.Label>{t(turn === "hold" ? "turnHold" : "turnFirstMark")}</Chip.Label>
			</Chip.Root>
		</>
	);
}

type Said = {
	readonly turn: Turn;
	readonly say: Say;
	/** Of what, for a screen reader. */
	readonly name: string;
};

export function GoOn({ turn, say, name }: Said) {
	const { t } = useMessages(messages);
	if (turn !== "hold" || say === undefined) return null;
	return (
		<TextButton onPress={() => say(null)} says={t("turnOf", t("turnGoOn"), name)}>
			{t("turnGoOn")}
		</TextButton>
	);
}

const CHOICES = [
	{ to: "first", word: "turnFirst", back: "turnNotFirst" },
	{ to: "hold", word: "turnHold", back: "turnGoOn" },
] as const;

/** Both choices; the one that holds is taken back by the same place in the menu. */
export function TurnItems({ turn, say, name }: Said) {
	const { t } = useMessages(messages);
	if (say === undefined) return null;
	return (
		<Menu.Group>
			{CHOICES.map(({ to, word, back }) => {
				const label = t(turn === to ? back : word);
				return (
					<Menu.Item aria-label={t("turnOf", label, name)} key={to} onClick={() => say(turn === to ? null : to)}>
						{label}
					</Menu.Item>
				);
			})}
		</Menu.Group>
	);
}
