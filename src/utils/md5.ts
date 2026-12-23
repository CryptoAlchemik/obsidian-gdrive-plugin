/**
 * MD5 of binary content as lowercase hex.
 *
 * Web Crypto has no MD5, but Google Drive reports `md5Checksum` for every binary file.
 * Computing the same digest locally lets sync compare a local file with its remote
 * counterpart without downloading it. Not used for anything security related.
 */

const SHIFTS = [
	7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
	5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
	4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
	6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const CONSTANTS = new Int32Array(64).map((_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 4294967296) | 0);

function toHexLittleEndian(value: number): string {
	let hex = '';
	for (let shift = 0; shift < 32; shift += 8) {
		hex += ((value >>> shift) & 0xff).toString(16).padStart(2, '0');
	}
	return hex;
}

export function md5Hex(content: ArrayBuffer): string {
	const source = new Uint8Array(content);
	const length = source.length;
	const paddedLength = (((length + 8) >>> 6) + 1) << 6;
	const padded = new Uint8Array(paddedLength);
	padded.set(source);
	padded[length] = 0x80;

	const view = new DataView(padded.buffer);
	view.setUint32(paddedLength - 8, (length << 3) >>> 0, true);
	view.setUint32(paddedLength - 4, Math.floor(length / 0x20000000), true);

	let a0 = 0x67452301 | 0;
	let b0 = 0xefcdab89 | 0;
	let c0 = 0x98badcfe | 0;
	let d0 = 0x10325476 | 0;
	const words = new Int32Array(16);

	for (let offset = 0; offset < paddedLength; offset += 64) {
		for (let i = 0; i < 16; i += 1) {
			words[i] = view.getInt32(offset + i * 4, true);
		}

		let a = a0;
		let b = b0;
		let c = c0;
		let d = d0;

		for (let i = 0; i < 64; i += 1) {
			let f: number;
			let g: number;
			if (i < 16) {
				f = (b & c) | (~b & d);
				g = i;
			} else if (i < 32) {
				f = (d & b) | (~d & c);
				g = (5 * i + 1) & 15;
			} else if (i < 48) {
				f = b ^ c ^ d;
				g = (3 * i + 5) & 15;
			} else {
				f = c ^ (b | ~d);
				g = (7 * i) & 15;
			}

			const rotated = (a + f + CONSTANTS[i]! + words[g]!) | 0;
			const shift = SHIFTS[i]!;
			a = d;
			d = c;
			c = b;
			b = (b + ((rotated << shift) | (rotated >>> (32 - shift)))) | 0;
		}

		a0 = (a0 + a) | 0;
		b0 = (b0 + b) | 0;
		c0 = (c0 + c) | 0;
		d0 = (d0 + d) | 0;
	}

	return toHexLittleEndian(a0) + toHexLittleEndian(b0) + toHexLittleEndian(c0) + toHexLittleEndian(d0);
}
