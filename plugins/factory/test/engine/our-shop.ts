// acme/shop as a private repository, with the making and sending of commits played: what is built there is read here, too, but
// its pull request goes on on GitHub.

import type { TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import type { PlayedPull } from "./played-github.ts";
import { BUILT, PublicShop } from "./public-shop.ts";
import { PASS } from "./shop.ts";

export class OurShop extends PublicShop {
	constructor(test: TestContext) {
		super(test);
		this.repository.isPrivate = true;
	}

	/** An agent built #`number`, its review passed, and Shipping looked at it if it is on. The checks of what it opens run. */
	async passes(number = 7, title = BUILT.title): Promise<TickOutput> {
		this.addIssue({ number, title });
		await this.tick("code");
		await this.finish("code", number, { ...BUILT, title });
		await this.tick("review");
		const passed = await this.finish("review", number, PASS);
		if (!this.loopsOn.includes("ship")) return passed;
		const opened = this.pulls.size;
		const output = await this.tick("ship");
		if (this.pulls.size > opened) this.setChecks(this.newest, "PENDING");
		return output;
	}

	/** The pull request that was opened last. */
	get newest(): PlayedPull {
		const pull = [...this.pulls.values()].at(-1);
		if (pull === undefined) throw new Error("No pull request was opened.");
		return pull;
	}
}
