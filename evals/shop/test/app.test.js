import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, it } from "node:test";
import { shop } from "../src/app.js";

const server = shop();
let address;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  address = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

it("lists the products on the first page", async () => {
  const text = await (await fetch(address)).text();
  for (const name of ["Mug", "Green tea", "Postcard"]) assert.match(text, new RegExp(name));
});

it("puts a product into the cart and shows the total with shipping", async () => {
  const added = await fetch(`${address}/cart`, {
    method: "POST",
    body: new URLSearchParams({ id: "mug" }),
    redirect: "manual",
  });
  assert.equal(added.status, 303);
  const cookie = added.headers.get("set-cookie").split(";")[0];
  const text = await (await fetch(`${address}/cart`, { headers: { cookie } })).text();
  assert.match(text, /1 × Mug/);
  assert.match(text, /Total: €17\.40/);
});

it("says so when a page doesn't exist", async () => {
  assert.equal((await fetch(`${address}/checkout`)).status, 404);
});
