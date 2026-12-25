// The shell of the session that answers a question: it shows, and nothing else gets through.
import assert from "node:assert/strict";
import { it } from "node:test";
import { onlyShows } from "../read-only-hook.ts";

for (const command of [
	"ls -la src",
	"git grep -n 'gift card' -- src",
	"git ls-files",
	"git log --oneline -5",
	"git show HEAD:src/cart.py",
	"git diff origin/main -- src",
	`git grep -n "it's empty"`,
	"git log --oneline",
])
	it(`shows: ${command}`, () => assert.equal(onlyShows(command), true));

for (const command of [
	"rm -rf src",
	"git push origin HEAD",
	"git commit -m x",
	"git grep x; rm -rf src",
	"git log && touch x",
	"ls | sh",
	"ls > x",
	"git show $(touch x)",
	"git show `touch x`",
	"ls\ntouch x",
	"git diff --output=x",
	"git diff --outp x",
	"git log -p '--output=x'",
	"git grep -O x",
	"git grep -nOvim x",
	"git grep --open-files-in-pager=vim x",
	"git diff --ext-diff",
	"git log --textconv",
	"git -c core.pager=touch log",
	'git diff --"output"=x',
	'git log --"output"=x',
	"git grep \"-\"O'touch pwned' a",
	"git diff '--out'put=x",
	'git grep --no-index "" /srv/other/file',
	'git grep --"no-in"dex a /srv/other',
	"env ls",
])
	it(`is closed: ${command.replace("\n", "⏎")}`, () => assert.equal(onlyShows(command), false));
