// Which files of a change people may see.
import assert from "node:assert/strict";
import { it } from "node:test";
import { whatPeopleSee } from "../../engine/visible.ts";

const seen = (name: string) =>
	whatPeopleSee([{ name, status: "modified", previousName: null, changes: 1, patch: null }]).length === 1;

for (const name of [
	"shop/templates/cart.html",
	"static/site.css",
	"web/cart.tsx",
	"locale/de/LC_MESSAGES/django.po",
	"src/locales/de.json",
	"public/logo.svg",
	"static/cart.js",
	"src/page.js",
	"app/components/basket.ts",
])
	it(`people may see ${name}`, () => assert.ok(seen(name)));

for (const name of [
	"shop/cart.py",
	"src/money.js",
	"README.md",
	"package.json",
	"tests/cart.test.tsx",
	"api/pageable.go",
])
	it(`people don't see ${name}`, () => assert.ok(!seen(name)));
