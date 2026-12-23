// Starting programs on the factory's machine: the one way the engine reaches anything outside. Which ones it starts is
// listed in `engine/run.ts`: gh, git and gitleaks, docker and dropdb for what a session left running, and small ones for
// files and processes.

import type { Context } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { startOn } from "../shared/programs.ts";
import { QUIET, type RunProgram } from "./engine/run.ts";

/** On top of what the engine asks for: no pager and no colours. */
const ENVIRONMENT = { ...QUIET, GIT_PAGER: "cat", GH_PAGER: "cat", NO_COLOR: "1", CLICOLOR_FORCE: "0" };

/** The run function for `host`'s programs, for as long as `context` lasts and the host is reached. */
export function programsOn(host: Pick<MachineHost, "env" | "platform">, context: Context): Promise<RunProgram> {
	return startOn(host, ENVIRONMENT, context);
}
