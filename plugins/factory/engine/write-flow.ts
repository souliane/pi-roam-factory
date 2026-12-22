// Writes the table of flow.ts into README.md, docs/blueprint.md and flow.generated.ts (`npm run flow`).

import { readFileSync, writeFileSync } from "node:fs";
import { flowAsData, flowAsMarkdown, flowInShort } from "./flow-text.ts";

/** Puts `text` between the two marks of a document. */
function putInto(document: URL, text: string): void {
	const [before, , after] = readFileSync(document, "utf8").split(/(?<=<!-- flow -->)|(?=<!-- \/flow -->)/);
	writeFileSync(document, `${before}\n\n${text}\n${after}`);
}

putInto(new URL("./README.md", import.meta.url), flowAsMarkdown());
putInto(new URL("../../../docs/blueprint.md", import.meta.url), `${flowInShort()}\n`);
writeFileSync(new URL("./flow.generated.ts", import.meta.url), flowAsData());
