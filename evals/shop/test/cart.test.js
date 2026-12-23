import assert from "node:assert/strict";
import { it } from "node:test";
import { add, goodsTotal, readCart, writeCart } from "../src/cart.js";

it("counts the same product twice when it is added twice", () => {
  assert.deepEqual(add(add({}, "mug"), "mug"), { mug: 2 });
});

it("doesn't put into the cart what the shop doesn't sell", () => {
  assert.deepEqual(add({}, "piano"), {});
});

it("adds up the goods in cents", () => {
  assert.equal(goodsTotal({ mug: 2, card: 1 }), 2695);
});

it("finds the same cart again in the cookie", () => {
  const cart = { mug: 2, tea: 1 };
  assert.deepEqual(readCart(writeCart(cart)), cart);
});

it("ignores a cookie somebody made up", () => {
  assert.deepEqual(readCart("mug:-1,piano:2,tea:1e9,constructor:1,card"), {});
});
