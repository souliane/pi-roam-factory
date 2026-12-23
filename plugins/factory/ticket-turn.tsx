// "More" of a whole ticket: what a person says about its turn, in all its repositories at once.

import { ErrorLine } from "@earendil-works/pi-roam/v1/web";
import type { MaySwitch } from "./access.ts";
import type { Ticket } from "./contract.ts";
import type { Turn } from "./turn.ts";
import { GoOn, MoreMenu, TurnItems, useTurn } from "./turn-parts.tsx";

export function TicketTurn({
	ticket: { ticket, title },
	turn,
	may,
}: {
	readonly ticket: Ticket;
	/** What holds for all its open lines. */
	readonly turn: Turn;
	readonly may: MaySwitch;
}) {
	const { say, error } = useTurn(may, (held, next, ctx) => held.setTicketTurn({ ticket, turn: next }, ctx));
	return (
		<>
			<GoOn name={title} say={say} turn={turn} />
			<MoreMenu name={title}>
				<TurnItems name={title} say={say} turn={turn} />
			</MoreMenu>
			<ErrorLine text={error} />
		</>
	);
}
