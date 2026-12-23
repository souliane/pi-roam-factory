const COST = 490;
const FREE_FROM = 5000;

/** What shipping costs for goods worth `goods` cents. */
export function shippingFor(goods) {
  return goods > FREE_FROM ? 0 : COST;
}
