// Where the tests' servers find the plugin and the one it can't be without: its agents ask through the Inbox.

import { fileURLToPath } from "node:url";

/** The plugin's folder. */
export const FACTORY = fileURLToPath(new URL("../", import.meta.url));

/** The Inbox plugin's folder. */
export const INBOX = fileURLToPath(new URL("../../inbox/", import.meta.url));
