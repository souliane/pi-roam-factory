// A loop's switch in a list: it turns at the press, and turns back with the reason when that was refused.

import type { Context } from "@earendil-works/pi-roam/v1";
import { SwitchRow, useAction } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, startTransition, useOptimistic } from "react";
import type { MayConfigure, MaySwitch } from "./access.ts";
import { RowError } from "./row-error.tsx";

export function OnSwitch({
	name,
	line,
	on,
	may,
	turn,
}: {
	readonly name: string;
	/** What it does, or when. */
	readonly line: ReactNode;
	readonly on: boolean;
	readonly may: MaySwitch | MayConfigure;
	readonly turn: (on: boolean, ctx: Context) => Promise<unknown>;
}) {
	const action = useAction(may);
	const [shown, show] = useOptimistic(on);
	const press = (next: boolean) =>
		startTransition(async () => {
			show(next);
			await action.overlap((ctx) => turn(next, ctx));
		});
	return (
		<>
			<SwitchRow checked={shown} description={line} label={name} onChange={press} />
			<RowError text={action.error} />
		</>
	);
}
