// What a factory starts with, and what "Back to shipped" goes back to: the one place these values stand.

import type { Settings } from "./contract.ts";

/**
 * The shipped settings. What only a person can know has none: the machine and folder, the repositories, the private
 * words.
 */
export const SHIPPED = {
	model: null,
	agents: 2,
	tries: 2,
	merge: "ask",
	check: false,
	label: "factory",
	keepDays: 3,
	chatsHandOver: true,
} as const satisfies Omit<Settings, "location" | "privateWords">;

/** How often each loop looks, in minutes. */
export const SHIPPED_MINUTES = 5;
