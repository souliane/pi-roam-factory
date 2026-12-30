// A plugin that a test writes into a folder of its own, to contribute to a server what it plays.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Writes the plugin `name`, whose server facet is `server`, below `root`; answers its folder. */
export function smallPlugin(root: string, name: string, title: string, server: string): string {
	const folder = join(root, name);
	mkdirSync(folder, { recursive: true });
	const about = { name, version: "0.0.0", title, description: `${title} in a test.` };
	writeFileSync(join(folder, "plugin.json"), JSON.stringify(about));
	const names = `import { plugin } from "@earendil-works/pi-roam/v1";\nexport const itsPlugin = plugin("${name}");\n`;
	writeFileSync(join(folder, "plugin.ts"), names);
	writeFileSync(join(folder, "server.ts"), server);
	return folder;
}
