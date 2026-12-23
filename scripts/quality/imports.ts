// Which files a file names: its imports, types and pictures too.

import { posix } from "node:path";

export function namedIn(file: string, text: string): readonly string[] {
	if (!/\.(tsx?|css)$/.test(file)) return [];
	const isStyle = file.endsWith(".css");
	const pattern = isStyle
		? /url\(\s*["']?(\.{0,2}[^"':)]+)["']?\s*\)/g
		: /(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g;
	return [...text.matchAll(pattern)].map(([, named = ""]) => posix.join(posix.dirname(file), named));
}
