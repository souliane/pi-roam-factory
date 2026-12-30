// The id of a factory's loop "Look back". Factories in one place share its list of loops, and by the id the server and
// the page tell whose each one is.

import type { LoopId } from "../loops/contract.ts";
import type { FactoryId } from "./contract.ts";

/** What the id of each "Look back" begins with: one whose factory is gone is still told from a loop a person made. */
export const LOOK_BACK_ID = "look-back-";

export function lookBackOf(factory: FactoryId): LoopId {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: its factory's id, so it is known again and added only once.
	return `${LOOK_BACK_ID}${factory}` as LoopId;
}

/** Whether `loop` is a factory's "Look back", which no person made. */
export function isLookBack(loop: LoopId): boolean {
	return loop.startsWith(LOOK_BACK_ID);
}

/** Whether `loop` is the "Look back" of a factory other than `factory`, which then neither counts nor changes it. */
export function isLookBackOfAnother(loop: LoopId, factory: FactoryId): boolean {
	return isLookBack(loop) && loop !== lookBackOf(factory);
}
