// The ntfy server a test plays: it keeps what it is sent, or answers with another status.
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

type Got = { readonly token: string | undefined; readonly body: Record<string, unknown> };

export class Ntfy {
	readonly got: Got[] = [];
	status = 200;
	readonly #server: Server = createServer(async (request, response) => {
		let text = "";
		for await (const part of request) text += part;
		if (this.status === 200) this.got.push({ token: request.headers.authorization, body: JSON.parse(text) });
		response.writeHead(this.status, { location: "http://127.0.0.1:1/" }).end("{}");
	});

	async open(): Promise<this> {
		this.#server.listen(0, "127.0.0.1");
		await once(this.#server, "listening");
		return this;
	}

	get address(): string {
		return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
	}

	close(): void {
		this.#server.close();
		this.#server.closeAllConnections();
	}
}
