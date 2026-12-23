import assert from "node:assert/strict";
import { it } from "node:test";
import { euros } from "../src/money.js";

it("shows prices with two decimals", () => {
  assert.equal(euros(1250), "€12.50");
  assert.equal(euros(405), "€4.05");
  assert.equal(euros(0), "€0.00");
});
