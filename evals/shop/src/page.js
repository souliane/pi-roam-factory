import { goodsTotal } from "./cart.js";
import { products } from "./catalogue.js";
import { euros } from "./money.js";
import { shippingFor } from "./shipping.js";

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text that is safe inside a page. */
export function escape(text) {
  return String(text).replace(/[&<>"']/g, (sign) => ENTITIES[sign]);
}

function page(title, body) {
  return `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)}</title>
<h1>${escape(title)}</h1>
${body}
`;
}

/** The first page: every product with its price and a button. */
export function cataloguePage() {
  const rows = Object.entries(products).map(
    ([id, { name, price }]) =>
      `<li>${escape(name)}, ${euros(price)} <button name="id" value="${escape(id)}">Add</button></li>`,
  );
  return page(
    "Tiny shop",
    `<form method="post" action="/cart"><ul>\n${rows.join("\n")}\n</ul></form>\n<a href="/cart">Cart</a>`,
  );
}

/** The cart: its goods, the shipping and the total. */
export function cartPage(cart) {
  const goods = goodsTotal(cart);
  const shipping = shippingFor(goods);
  const rows = Object.entries(cart).map(
    ([id, amount]) => `<li>${amount} × ${escape(products[id].name)}, ${euros(products[id].price * amount)}</li>`,
  );
  return page(
    "Cart",
    `<ul>\n${rows.join("\n")}\n</ul>\n<p>Shipping: ${euros(shipping)}</p>\n<p>Total: ${euros(goods + shipping)}</p>`,
  );
}
