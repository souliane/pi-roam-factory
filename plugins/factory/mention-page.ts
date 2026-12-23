// `@Factory` in every composer.

import type { defineFacet } from "@earendil-works/pi-roam/v1";
import { PublishedWithChangesIcon } from "@earendil-works/pi-roam/v1/web";
import { thingMention } from "@earendil-works/pi-roam/v1/web/mentions";
import { FactoryKind } from "./contract.ts";
import { messages } from "./messages.ts";

type Self = Parameters<Parameters<typeof defineFacet>[0]>[1];

export function mentionFactory(self: Self): void {
	thingMention(self, FactoryKind, { title: messages.message("kindTitle"), icon: PublishedWithChangesIcon });
}
