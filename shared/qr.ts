// Pure TypeScript ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1-4).
// Generates real, scannable QR code boolean matrices and inline SVG strings with zero external packages.

interface VersionSpec {
 version: number;
 size: number;
 dataCodewords: number;
 ecCodewords: number;
 alignment: number[];
}

const SPECS: VersionSpec[] = [
 { version: 1, size: 21, dataCodewords: 19, ecCodewords: 7, alignment: [] },
 { version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, alignment: [6, 18] },
 { version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, alignment: [6, 22] },
 { version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, alignment: [6, 26] }
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
 let x = 1;
 for (let i = 0; i < 255; i++) {
  GF_EXP[i] = x;
  GF_LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
 }
 for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
 if (a === 0 || b === 0) return 0;
 return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): Uint8Array {
 let poly = new Uint8Array([1]);
 for (let i = 0; i < degree; i++) {
  const next = new Uint8Array(poly.length + 1);
  const factor = GF_EXP[i];
  for (let j = 0; j < poly.length; j++) {
   next[j] ^= poly[j];
   next[j + 1] ^= gfMul(poly[j], factor);
  }
  poly = next;
 }
 return poly;
}

function rsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
 const gen = rsGenerator(ecCount);
 const result = new Uint8Array(ecCount);
 for (let i = 0; i < data.length; i++) {
  const factor = data[i] ^ result[0];
  result.copyWithin(0, 1);
  result[ecCount - 1] = 0;
  if (factor !== 0) {
   for (let j = 0; j < ecCount; j++) {
    result[j] ^= gfMul(gen[j + 1], factor);
   }
  }
 }
 return result;
}

function bchFormatBits(ecLevelBits: number, mask: number): number {
 const data = (ecLevelBits << 3) | mask;
 let rem = data << 10;
 const poly = 0x537;
 for (let i = 14; i >= 10; i--) {
  if ((rem >> i) & 1) rem ^= poly << (i - 10);
 }
 return ((data << 10) | rem) ^ 0x5412;
}

function encodeData(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
 const bits: number[] = [];
 const push = (val: number, len: number) => {
  for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
 };
 // Byte mode indicator = 0100, character count = 8 bits for versions 1-9
 push(0b0100, 4);
 push(bytes.length, 8);
 for (const b of bytes) push(b, 8);
 const maxBits = spec.dataCodewords * 8;
 const term = Math.min(4, maxBits - bits.length);
 for (let i = 0; i < term; i++) bits.push(0);
 while (bits.length % 8 !== 0) bits.push(0);
 const out = new Uint8Array(spec.dataCodewords);
 for (let i = 0; i < bits.length / 8; i++) {
  let byte = 0;
  for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i * 8 + j];
  out[i] = byte;
 }
 const pads = [0xec, 0x11];
 let padIdx = 0;
 for (let i = bits.length / 8; i < spec.dataCodewords; i++) {
  out[i] = pads[padIdx++ & 1];
 }
 return out;
}

function placeFinder(grid: number[][], isFunc: boolean[][], r: number, c: number) {
 const size = grid.length;
 for (let dr = -1; dr <= 7; dr++) {
  for (let dc = -1; dc <= 7; dc++) {
   const rr = r + dr, cc = c + dc;
   if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
   const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
   const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
   const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
   grid[rr][cc] = inBox && (border || center) ? 1 : 0;
   isFunc[rr][cc] = true;
  }
 }
}

function placeAlignment(grid: number[][], isFunc: boolean[][], r: number, c: number) {
 for (let dr = -2; dr <= 2; dr++) {
  for (let dc = -2; dc <= 2; dc++) {
   const dist = Math.max(Math.abs(dr), Math.abs(dc));
   grid[r + dr][c + dc] = dist !== 1 ? 1 : 0;
   isFunc[r + dr][c + dc] = true;
  }
 }
}

function drawFormat(grid: number[][], mask: number) {
 // ECC Level L indicator bits = 01
 const bits = bchFormatBits(0b01, mask);
 const n = grid.length;
 for (let i = 0; i <= 5; i++) grid[8][i] = (bits >> i) & 1;
 grid[8][7] = (bits >> 6) & 1;
 grid[8][8] = (bits >> 7) & 1;
 grid[7][8] = (bits >> 8) & 1;
 for (let i = 9; i <= 14; i++) grid[14 - i][8] = (bits >> i) & 1;
 for (let i = 0; i <= 7; i++) grid[n - 1 - i][8] = (bits >> i) & 1;
 for (let i = 8; i <= 14; i++) grid[8][n - 15 + i] = (bits >> i) & 1;
 grid[n - 8][8] = 1; // dark module
}

function penaltyScore(grid: number[][]): number {
 const n = grid.length;
 let score = 0;
 for (let r = 0; r < n; r++) {
  let run = 1;
  for (let c = 1; c < n; c++) {
   if (grid[r][c] === grid[r][c - 1]) run++;
   else { if (run >= 5) score += 3 + (run - 5); run = 1; }
  }
  if (run >= 5) score += 3 + (run - 5);
 }
 for (let c = 0; c < n; c++) {
  let run = 1;
  for (let r = 1; r < n; r++) {
   if (grid[r][c] === grid[r - 1][c]) run++;
   else { if (run >= 5) score += 3 + (run - 5); run = 1; }
  }
  if (run >= 5) score += 3 + (run - 5);
 }
 for (let r = 0; r < n - 1; r++) {
  for (let c = 0; c < n - 1; c++) {
   const v = grid[r][c];
   if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
  }
 }
 return score;
}

export function encodeQrMatrix(text: string): boolean[][] {
 const bytes = new TextEncoder().encode(text);
 const spec = SPECS.find(s => bytes.length + 2 <= s.dataCodewords);
 if (!spec) throw new Error(`QR payload too long (${bytes.length} bytes; max ${SPECS[SPECS.length - 1].dataCodewords - 2}).`);

 const data = encodeData(bytes, spec);
 const ec = rsRemainder(data, spec.ecCodewords);
 const stream = new Uint8Array(data.length + ec.length);
 stream.set(data, 0);
 stream.set(ec, data.length);

 const n = spec.size;
 const base: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
 const isFunc: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

 placeFinder(base, isFunc, 0, 0);
 placeFinder(base, isFunc, 0, n - 7);
 placeFinder(base, isFunc, n - 7, 0);

 for (let i = 8; i < n - 8; i++) {
  base[6][i] = i % 2 === 0 ? 1 : 0;
  isFunc[6][i] = true;
  base[i][6] = i % 2 === 0 ? 1 : 0;
  isFunc[i][6] = true;
 }

 if (spec.alignment.length) {
  for (const r of spec.alignment) {
   for (const c of spec.alignment) {
    if (isFunc[r][c]) continue;
    placeAlignment(base, isFunc, r, c);
   }
  }
 }

 // Reserve format info areas
 for (let i = 0; i <= 8; i++) {
  if (i < n) { isFunc[8][i] = true; isFunc[i][8] = true; }
 }
 for (let i = 0; i < 8; i++) {
  isFunc[8][n - 1 - i] = true;
  isFunc[n - 1 - i][8] = true;
 }
 isFunc[n - 8][8] = true;

 // Place data bits in zigzag
 let bitIdx = 0;
 const totalBits = stream.length * 8;
 let up = true;
 for (let right = n - 1; right >= 1; right -= 2) {
  if (right === 6) right = 5;
  for (let step = 0; step < n; step++) {
   const r = up ? n - 1 - step : step;
   for (let j = 0; j < 2; j++) {
    const c = right - j;
    if (isFunc[r][c]) continue;
    let bit = 0;
    if (bitIdx < totalBits) {
     bit = (stream[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
     bitIdx++;
    }
    base[r][c] = bit;
   }
  }
  up = !up;
 }

 // Choose best mask (0-3)
 let bestGrid: number[][] | null = null;
 let bestScore = Infinity;
 for (let mask = 0; mask < 4; mask++) {
  const g = base.map(row => row.slice());
  for (let r = 0; r < n; r++) {
   for (let c = 0; c < n; c++) {
    if (isFunc[r][c]) continue;
    const inv = mask === 0 ? (r + c) % 2 === 0
     : mask === 1 ? r % 2 === 0
     : mask === 2 ? c % 3 === 0
     : (r + c) % 3 === 0;
    if (inv) g[r][c] ^= 1;
   }
  }
  drawFormat(g, mask);
  const s = penaltyScore(g);
  if (s < bestScore) { bestScore = s; bestGrid = g; }
 }

 return bestGrid!.map(row => row.map(v => v === 1));
}

export function qrToSvgMarkup(text: string, moduleSize = 5, quietZone = 3): string {
 const matrix = encodeQrMatrix(text);
 const n = matrix.length;
 const total = (n + quietZone * 2) * moduleSize;
 const rects: string[] = [];
 for (let r = 0; r < n; r++) {
  for (let c = 0; c < n; c++) {
   if (matrix[r][c]) {
    rects.push(`<rect x="${(c + quietZone) * moduleSize}" y="${(r + quietZone) * moduleSize}" width="${moduleSize}" height="${moduleSize}"/>`);
   }
  }
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="#ffffff"/><g fill="#10251f">${rects.join('')}</g></svg>`;
}
