import assert from "node:assert/strict";
import { it } from "node:test";
import { shippingFor } from "../src/shipping.js";

it("charges shipping up to a cent below €50.00", () => {
  assert.equal(shippingFor(0), 490);
  assert.equal(shippingFor(4999), 490);
});

it("ships for free from exactly €50.00 on", () => {
  assert.equal(shippingFor(5000), 0);
  assert.equal(shippingFor(5001), 0);
});
