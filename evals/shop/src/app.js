import { createServer } from "node:http";
import { add, readCart, writeCart } from "./cart.js";
import { cartPage, cataloguePage } from "./page.js";

const LONGEST_BODY = 1000;

function cartOf(request) {
  const cookies = (request.headers.cookie ?? "").split("; ");
  return readCart(cookies.find((cookie) => cookie.startsWith("cart="))?.slice("cart=".length));
}

async function formOf(request) {
  let text = "";
  for await (const chunk of request) {
    text += chunk;
    if (text.length > LONGEST_BODY) return new URLSearchParams();
  }
  return new URLSearchParams(text);
}

async function answer(request, response) {
  const { pathname } = new URL(request.url, "http://shop");
  const html = { "content-type": "text/html; charset=utf-8" };
  if (request.method === "GET" && pathname === "/") {
    response.writeHead(200, html).end(cataloguePage());
  } else if (request.method === "GET" && pathname === "/cart") {
    response.writeHead(200, html).end(cartPage(cartOf(request)));
  } else if (request.method === "POST" && pathname === "/cart") {
    const cart = add(cartOf(request), (await formOf(request)).get("id"));
    const cookie = `cart=${writeCart(cart)}; Path=/; HttpOnly; SameSite=Lax`;
    response.writeHead(303, { location: "/cart", "set-cookie": cookie }).end();
  } else {
    response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  }
}

/** The shop as a server that isn't listening yet. */
export function shop() {
  return createServer((request, response) => {
    answer(request, response).catch(() => response.writeHead(400).end());
  });
}
