// A page of the invented web shop, as the ticket finds it and as it leaves it: what the pictures in a card show.

const GOODS = [
	["Tea bowl, blue glaze", "24.00", "28.56"],
	["Bamboo whisk", "18.00", "21.42"],
	["Green tea, 100 g", "12.00", "12.84"],
] as const;

const STYLE = `
	body { margin: 0; background: #f7f5f0; color: #26231d; font: 17px/1.5 system-ui, sans-serif; }
	header { padding: 20px 24px; background: #2f5d50; color: #fff; font-size: 22px; font-weight: 600; }
	main { max-width: 620px; margin: 0 auto; padding: 24px; }
	li { display: flex; justify-content: space-between; padding: 14px 0; border-bottom: 1px solid #ddd6c8; }
	ul { margin: 0; padding: 0; list-style: none; }
	.sum { display: flex; justify-content: space-between; padding: 18px 0 4px; font-size: 22px; font-weight: 600; }
	small { color: #6b6455; }
	b { display: block; margin-top: 22px; padding: 14px; border-radius: 8px; background: #2f5d50; color: #fff; text-align: center; }
`;

/** The basket with its prices before or after the change, as a document. */
export function basket(when: "before" | "after"): string {
	const isAfter = when === "after";
	const goods = GOODS.map(
		([name, net, gross]) => `<li><span>${name}</span><span>€ ${isAfter ? gross : net}</span></li>`,
	);
	return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width"><style>${STYLE}</style></head><body><header>acme shop</header><main>
		<h1>Your basket</h1><ul>${goods.join("")}</ul>
		<div class="sum"><span>Sum</span><span>€ ${isAfter ? "62.82" : "54.00"}</span></div>
		${isAfter ? "<small>Prices include the tax of your country.</small>" : ""}<b>To the checkout</b></main></body></html>`;
}
