// Several files as one, for a browser that saves and picks one at a time: a ZIP archive, written without compression,
// read with or without. Only what texts of a few kilobytes need.

import type { CodeFile } from "./code-files.ts";

const LOCAL = 0x04_03_4b_50;
const CENTRAL = 0x02_01_4b_50;
const END = 0x06_05_4b_50;
/** Names in UTF-8. */
const UTF8 = 0x08_00;
/** 1 January 1980: the same files give the same archive. */
const DATE = 0x00_21;

/** More than any factory's code. */
const FILES_MOST = 1000;
const BYTES_MOST = 10_000_000;

/** The archive of `files`. */
export function zipped(files: readonly CodeFile[]): Uint8Array<ArrayBuffer> {
	const entries: Uint8Array[] = [];
	const list: Uint8Array[] = [];
	let offset = 0;
	for (const { path, text } of files) {
		const [name, bytes] = [encode(path), encode(text)];
		const about = [20, UTF8, 0, 0, DATE] as const;
		const sizes = [checksum(bytes), bytes.length, bytes.length] as const;
		const entry = joined([numbers([LOCAL], about, sizes, [name.length, 0]), name, bytes]);
		list.push(joined([numbers([CENTRAL], [20, ...about], sizes, [name.length, 0, 0, 0, 0], [0, offset]), name]));
		entries.push(entry);
		offset += entry.length;
	}
	const central = joined(list);
	const count = files.length;
	return joined([...entries, central, numbers([END], [0, 0, count, count], [central.length, offset], [0])]);
}

/** The files of an archive; `undefined`: it is none, or not one this can read. */
export async function unzipped(archive: Uint8Array<ArrayBuffer>): Promise<CodeFile[] | undefined> {
	// biome-ignore lint/plugin: cut off or damaged, however it shows, it is no archive: that is the answer
	try {
		return await readAll(archive);
	} catch {
		return undefined;
	}
}

async function readAll(archive: Uint8Array<ArrayBuffer>): Promise<CodeFile[] | undefined> {
	const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
	let end = archive.length - 22;
	while (end >= 0 && view.getUint32(end, true) !== END) end -= 1;
	if (end < 0 || view.getUint16(end + 10, true) > FILES_MOST) return undefined;
	const files: CodeFile[] = [];
	let at = view.getUint32(end + 16, true);
	for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
		if (view.getUint32(at, true) !== CENTRAL) return undefined;
		const nameLength = view.getUint16(at + 28, true);
		const path = decode(archive.subarray(at + 46, at + 46 + nameLength));
		if (!path.endsWith("/")) files.push({ path, text: await textAt(archive, view, at) });
		at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
	}
	return files;
}

/** The text of the entry whose place in the list is `at`. */
async function textAt(archive: Uint8Array<ArrayBuffer>, view: DataView, at: number): Promise<string> {
	const [method, size, start] = [
		view.getUint16(at + 10, true),
		view.getUint32(at + 20, true),
		view.getUint32(at + 42, true),
	];
	const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
	const bytes = archive.subarray(from, from + size);
	if (view.getUint32(at + 24, true) > BYTES_MOST || (method !== 0 && method !== 8)) throw new Error("not for this");
	return decode(method === 0 ? bytes : await inflated(bytes));
}

/** `bytes` unpacked, given up on once it is more than any text: a small archive can hold a huge file. */
async function inflated(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
	const parts: Uint8Array[] = [];
	let size = 0;
	const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
	for (const reader = stream.getReader(); ; ) {
		const { done, value } = await reader.read();
		if (done) return joined(parts);
		size += value.length;
		if (size > BYTES_MOST) {
			await reader.cancel();
			throw new Error("too large");
		}
		parts.push(value);
	}
}

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(bytes);

/** Numbers as an archive writes them, the lowest byte first: groups of four and of two bytes in turn, as `size` says. */
function numbers(...groups: readonly (readonly number[])[]): Uint8Array {
	return joined(groups.flatMap((group, index) => group.map((value) => little(value, index % 2 === 0 ? 4 : 2))));
}

function little(value: number, size: 2 | 4): Uint8Array {
	const bytes = new Uint8Array(size);
	const view = new DataView(bytes.buffer);
	if (size === 4) view.setUint32(0, value, true);
	else view.setUint16(0, value, true);
	return bytes;
}

function joined(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
	const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
	let at = 0;
	for (const part of parts) {
		all.set(part, at);
		at += part.length;
	}
	return all;
}

/** The CRC-32 of `bytes`. */
// biome-ignore-start lint/suspicious/noBitwiseOperators: the sum is made of bits
function checksum(bytes: Uint8Array): number {
	let crc = 0xff_ff_ff_ff;
	for (const byte of bytes) {
		crc ^= byte;
		for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xed_b8_83_20 : 0);
	}
	return ~crc >>> 0;
}
// biome-ignore-end lint/suspicious/noBitwiseOperators: the sum is made of bits
