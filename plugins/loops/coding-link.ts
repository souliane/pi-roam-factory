// Where a page sends a person to a session: the coding app.

import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import type { Destination } from "@earendil-works/pi-roam/v1/web";

/** A session, in the coding app. */
export const IN_CODING: Destination = { kind: "app", app: CodingApp };
