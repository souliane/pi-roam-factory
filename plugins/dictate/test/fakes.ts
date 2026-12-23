// The browser's microphone, audio graph and socket as far as the page uses them, for its tests.

import { Socket } from "./fake-socket.ts";
import { Sound } from "./fake-sound.ts";

export class Audio {
	/** The sounds lined up on any context and not over yet; those stopped stay, `stopped`. */
	static sounds: Sound[] = [];
	/** Whether a context stays silent, as before a press. */
	static locked = false;
	/** What is to be heard now. */
	static get playing(): Sound[] {
		return Audio.sounds.filter(({ stopped }) => !stopped);
	}
	destination = {};
	currentTime = 0;
	state = "suspended";
	onstatechange: (() => void) | null = null;
	async resume() {
		if (Audio.locked) throw new Error("NotAllowedError");
		this.state = "running";
		this.onstatechange?.();
	}
	async close() {
		this.state = "closed";
	}
	createBuffer(_channels: number, length: number, rate: number) {
		const data = new Float32Array(length);
		return { duration: length / rate, data, getChannelData: () => data };
	}
	createBufferSource() {
		return new Sound(Audio.sounds);
	}
	async decodeAudioData(file: ArrayBuffer) {
		return { duration: 1, data: new Float32Array(file.byteLength) };
	}
	createMediaStreamSource() {
		return { connect() {} };
	}
	createScriptProcessor() {
		return { onaudioprocess: null, connect() {}, disconnect() {} };
	}
}

export const microphone = { refused: false, released: 0 };

const real = { WebSocket: globalThis.WebSocket, AudioContext: globalThis.AudioContext };

/** Puts the fakes in the page's globals; call once the page is there. */
export function installFakes(): void {
	Object.assign(globalThis, { WebSocket: Socket, AudioContext: Audio });
	Object.defineProperty(navigator, "mediaDevices", {
		configurable: true,
		value: {
			getUserMedia: async () => {
				if (microphone.refused) throw new Error("NotAllowedError");
				return { getTracks: () => [{ stop: () => microphone.released++ }] };
			},
		},
	});
}

export function removeFakes(): void {
	Object.assign(globalThis, real);
	Socket.opened = [];
	Audio.sounds = [];
	Audio.locked = false;
	microphone.refused = false;
	microphone.released = 0;
}
