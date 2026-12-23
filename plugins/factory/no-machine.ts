// The refusal of what needs a machine before one is chosen.

import { invalid } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { NO_PLACE } from "./texts.ts";

export function noMachine() {
	return invalid("args", `souliane.factory: ${NO_PLACE}`, {
		message: messages.message("noMachine"),
	});
}
