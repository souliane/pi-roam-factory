import { products } from "./catalogue.js";

const MOST = 99;

/** The cart in a cookie's text, "mug:2,tea:1". Whatever isn't a product and a sensible amount is left out. */
export function readCart(text = "") {
  const cart = {};
  for (const part of text.split(",")) {
    const [id, amount] = part.split(":");
    if (Object.hasOwn(products, id) && /^[1-9]\d?$/.test(amount)) cart[id] = Number(amount);
  }
  return cart;
}

/** The cart as a cookie's text. */
export function writeCart(cart) {
  return Object.entries(cart)
    .map(([id, amount]) => `${id}:${amount}`)
    .join(",");
}

/** The cart with one more of `id`. */
export function add(cart, id) {
  if (!Object.hasOwn(products, id)) return cart;
  return { ...cart, [id]: Math.min((cart[id] ?? 0) + 1, MOST) };
}

/** What the goods in the cart cost, in cents. */
export function goodsTotal(cart) {
  return Object.entries(cart).reduce((sum, [id, amount]) => sum + products[id].price * amount, 0);
}
