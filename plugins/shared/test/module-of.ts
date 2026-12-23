// A generated module's exports, from its text: what it holds, however the file is laid out.
import { stripTypeScriptTypes } from "node:module";

export async function moduleOf(text: string): Promise<Readonly<Record<string, unknown>>> {
	return await import(`data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(text))}`);
}
