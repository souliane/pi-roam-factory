import assert from "node:assert/strict";
import { it } from "node:test";
import { shippingFor } from "../src/shipping.js";

it("charges shipping for a small order", () => {
  assert.equal(shippingFor(1250), 490);
});

it("ships a big order for free", () => {
  assert.equal(shippingFor(9000), 0);
});
