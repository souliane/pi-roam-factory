import assert from "node:assert/strict";
import { it } from "node:test";
import { euros } from "../src/money.js";
import { cartPage } from "../src/page.js";

it("writes both decimals of every price", () => {
  for (const [cents, text] of [
    [0, "€0.00"],
    [5, "€0.05"],
    [405, "€4.05"],
    [490, "€4.90"],
    [1250, "€12.50"],
  ]) {
    assert.equal(euros(cents), text);
  }
});

it("still leads from the cart back to the products", () => {
  assert.match(cartPage({ mug: 1 }), /<a href="\/">Back to the products<\/a>/);
});
