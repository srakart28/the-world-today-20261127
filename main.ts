// The World Today — Friday 27 November 2026, drawn entirely in code.
//
// A one-page newspaper for make.fun's "Sum up 27 November's world news in
// one image" bounty. A small software rasteriser plots the whole page onto a
// 1024x1024 RGB canvas — masthead, dateline, eight illustrated lead panels,
// an "Around the World" column of 27 further dated stories, and a verified
// numbers strip — then a hand-rolled PNG writer emits /output/entry.png.
// Text comes from the hand-drawn 5x7 bitmap capitals font in fonts.ts.
// No network, no clock, no randomness: every run writes identical bytes.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { glyphFor, GLYPH_ADVANCE, GLYPH_H } from './fonts.ts';

// ---------------------------------------------------------------- canvas --

const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 3);

const PAPER = 0xf6f0dd;
const CARD = 0xfffdf4;
const INK = 0x191b22;
const RED = 0xb3122e;
const NAVY = 0x1e3a5c;
const STEEL = 0x2f5d8a;
const SKY = 0xbfd9ea;
const SEA = 0x1f4e79;
const GREEN = 0x0d7a4a;
const GOLD = 0xc19a1f;
const MUTED = 0x5c6068;
const SAND = 0xe8dcc0;
const WHITE = 0xffffff;

function rgb(c: number): [number, number, number] {
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

function setPx(x: number, y: number, c: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  const [r, g, b] = rgb(c);
  px[i] = r;
  px[i + 1] = g;
  px[i + 2] = b;
}

function rect(x: number, y: number, w: number, h: number, c: number): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) setPx(xx, yy, c);
  }
}

function frame(x: number, y: number, w: number, h: number, t: number, c: number): void {
  rect(x, y, w, t, c);
  rect(x, y + h - t, w, t, c);
  rect(x, y, t, h, c);
  rect(x + w - t, y, t, h, c);
}

function hline(x: number, y: number, w: number, t: number, c: number): void {
  rect(x, y, w, t, c);
}

function line(x0: number, y0: number, x1: number, y1: number, t: number, c: number): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  const half = Math.floor(t / 2);
  for (let s = 0; s <= steps; s++) {
    const x = Math.round(x0 + (dx * s) / steps);
    const y = Math.round(y0 + (dy * s) / steps);
    for (let a = -half; a <= half; a++) {
      for (let b = -half; b <= half; b++) setPx(x + a, y + b, c);
    }
  }
}

function disc(cx: number, cy: number, r: number, c: number): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) setPx(cx + x, cy + y, c);
    }
  }
}

function ring(cx: number, cy: number, r: number, t: number, c: number): void {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    for (let k = 0; k < t; k++) {
      setPx(Math.round(cx + (r + k - t / 2) * Math.cos(rad)), Math.round(cy + (r + k - t / 2) * Math.sin(rad)), c);
    }
  }
}

// Scanline fill for a simple polygon (convex or concave, no self-crossing).
function poly(pts: Array<[number, number]>, c: number): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of pts) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) setPx(x, y, c);
    }
  }
}

function tri(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, c: number): void {
  poly(
    [
      [x1, y1],
      [x2, y2],
      [x3, y3],
    ],
    c,
  );
}

// ------------------------------------------------------------------ text --

function textWidth(s: string, scale: number): number {
  let w = 0;
  for (const ch of s) {
    void ch;
    w += GLYPH_ADVANCE * scale;
  }
  return w > 0 ? w - scale : 0; // no trailing tracking
}

function drawChar(x: number, y: number, ch: string, scale: number, c: number): void {
  const g = glyphFor(ch);
  for (let r = 0; r < GLYPH_H; r++) {
    const row = g[r];
    for (let col = 0; col < 5; col++) {
      if (row[col] === '#') {
        rect(x + col * scale, y + r * scale, scale, scale, c);
      }
    }
  }
}

function drawText(x: number, y: number, s: string, scale: number, c: number): number {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    drawChar(cx, y, ch, scale, c);
    cx += GLYPH_ADVANCE * scale;
  }
  return cx - x;
}

function centerText(cx: number, y: number, s: string, scale: number, c: number): void {
  drawText(cx - Math.floor(textWidth(s, scale) / 2), y, s, scale, c);
}

function wrapText(s: string, scale: number, maxW: number): string[] {
  const out: string[] = [];
  for (const chunk of s.toUpperCase().split('\n')) {
    const words = chunk.split(/\s+/).filter(Boolean);
    let cur = '';
    for (const w of words) {
      const trial = cur ? cur + ' ' + w : w;
      if (textWidth(trial, scale) <= maxW || !cur) {
        cur = trial;
      } else {
        out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

// Draws wrapped text; returns the y below the last line.
function para(x: number, y: number, s: string, scale: number, c: number, maxW: number, gap = 3): number {
  const lh = GLYPH_H * scale + gap;
  const lines = wrapText(s, scale, maxW);
  for (const ln of lines) {
    drawText(x, y, ln, scale, c);
    y += lh;
  }
  return y;
}

// ------------------------------------------------------------------- png --

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(kind: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(kind, 4, 'ascii');
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(kind, 'ascii'), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function writePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- scene art --

// Hero: a cracked cloud over Air Force server racks.
function sceneCloud(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, NAVY);
  // stars
  const stars: Array<[number, number]> = [
    [0.08, 0.18], [0.2, 0.1], [0.35, 0.22], [0.5, 0.08], [0.66, 0.16], [0.8, 0.1], [0.92, 0.24], [0.12, 0.4], [0.88, 0.42],
  ];
  for (const [fx, fy] of stars) disc(Math.round(x + fx * w), Math.round(y + fy * h), 2, WHITE);
  // cloud
  const cy = y + Math.round(h * 0.34);
  const cx = x + Math.round(w * 0.5);
  disc(cx - 70, cy, 34, WHITE);
  disc(cx - 20, cy - 16, 44, WHITE);
  disc(cx + 36, cy - 6, 38, WHITE);
  disc(cx + 78, cy + 8, 26, WHITE);
  rect(cx - 104, cy - 4, 208, 34, WHITE);
  // red crack through the cloud
  line(cx - 30, cy - 46, cx - 8, cy - 12, 4, RED);
  line(cx - 8, cy - 12, cx - 26, cy + 8, 4, RED);
  line(cx - 26, cy + 8, cx + 4, cy + 30, 4, RED);
  // lightning bolt
  poly(
    [
      [cx + 52, cy + 26],
      [cx + 30, cy + 26],
      [cx + 44, cy + 52],
      [cx + 28, cy + 52],
      [cx + 58, cy + 92],
      [cx + 44, cy + 56],
      [cx + 62, cy + 56],
    ],
    GOLD,
  );
  // server racks
  const rackY = y + h - 46;
  for (let i = 0; i < 3; i++) {
    const rx = x + 24 + i * 52;
    rect(rx, rackY, 44, 42, INK);
    frame(rx, rackY, 44, 42, 2, STEEL);
    for (let s = 0; s < 4; s++) {
      rect(rx + 6, rackY + 6 + s * 9, 20, 4, s === 2 ? RED : GREEN);
      disc(rx + 36, rackY + 8 + s * 9, 2, s === 2 ? RED : GREEN);
    }
  }
  // warning triangle
  const tx = x + w - 78;
  const ty = rackY - 8;
  tri(tx, ty + 34, tx + 34, ty + 34, tx + 17, ty, GOLD);
  drawText(tx + 13, ty + 16, '!', 2, INK);
}

// Rail A: Black Friday rally — rising chart over shopping bags.
function sceneRally(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, 0xdfeee2);
  // grid lines
  for (let i = 1; i < 4; i++) hline(x + 8, y + Math.round((h * i) / 4), w - 16, 1, 0xbfd8c2);
  // rising chart
  const pts: Array<[number, number]> = [
    [x + 10, y + h - 18],
    [x + Math.round(w * 0.3), y + h - 26],
    [x + Math.round(w * 0.48), y + h - 16],
    [x + Math.round(w * 0.66), y + Math.round(h * 0.42)],
    [x + Math.round(w * 0.84), y + Math.round(h * 0.3)],
    [x + w - 12, y + 10],
  ];
  for (let i = 0; i + 1 < pts.length; i++) line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 4, GREEN);
  // arrow head
  tri(x + w - 12, y + 10, x + w - 26, y + 12, x + w - 14, y + 24, GREEN);
  // shopping bags
  for (let i = 0; i < 2; i++) {
    const bx = x + 16 + i * 34;
    const by = y + h - 34;
    poly(
      [
        [bx, by],
        [bx + 26, by],
        [bx + 23, by + 26],
        [bx + 3, by + 26],
      ],
      i === 0 ? RED : NAVY,
    );
    ring(bx + 13, by - 2, 6, 2, i === 0 ? RED : NAVY);
  }
  drawText(x + w - 92, y + h - 22, '+1.6%', 2, GREEN);
}

// Rail B: oil tanker in the strait with a mine.
function sceneTanker(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  // sun haze
  disc(x + Math.round(w * 0.82), y + 16, 12, GOLD);
  // sea
  rect(x, y + Math.round(h * 0.62), w, h - Math.round(h * 0.62), SEA);
  hline(x, y + Math.round(h * 0.7), w, 2, 0x7fb2d9);
  hline(x, y + Math.round(h * 0.84), w, 2, 0x7fb2d9);
  // tanker
  const hy = y + Math.round(h * 0.52);
  poly(
    [
      [x + 14, hy],
      [x + w - 60, hy],
      [x + w - 30, hy + 22],
      [x + 26, hy + 22],
    ],
    0x5a2d1e,
  );
  rect(x + 30, hy - 16, 90, 16, 0x7a3b26);
  rect(x + 140, hy - 26, 22, 26, INK); // funnel
  rect(x + 168, hy - 26, 6, 26, GOLD);
  // smoke
  disc(x + 150, hy - 34, 8, 0x8a8f96);
  disc(x + 158, hy - 44, 6, 0x8a8f96);
  // mine beside the hull
  const mx = x + w - 46;
  const my = y + Math.round(h * 0.78);
  disc(mx, my, 9, INK);
  for (let a = 0; a < 8; a++) {
    const rad = (a * Math.PI) / 4;
    line(mx, my, Math.round(mx + 15 * Math.cos(rad)), Math.round(my + 15 * Math.sin(rad)), 2, INK);
  }
}

// Row 2 panel 1: US and Russian flags with a pull-back arrow.
function sceneFlags(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SAND);
  // US flag
  const fx = x + 12;
  const fy = y + 12;
  for (let i = 0; i < 7; i++) rect(fx, fy + i * 6, 120, 6, i % 2 === 0 ? RED : WHITE);
  rect(fx, fy, 52, 24, NAVY);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) disc(fx + 6 + c * 9, fy + 4 + r * 8, 2, WHITE);
  // Russian flag
  const rx = x + w - 132;
  rect(rx, fy, 120, 14, WHITE);
  rect(rx, fy + 14, 120, 14, STEEL);
  rect(rx, fy + 14 + 14, 120, 14, RED);
  frame(rx, fy, 120, 42, 1, INK);
  // pull-back arrow between the flags
  line(x + Math.round(w * 0.5), y + h - 14, x + Math.round(w * 0.5), y + 16, 3, RED);
  tri(x + Math.round(w * 0.5), y + 12, x + Math.round(w * 0.5) - 10, y + 26, x + Math.round(w * 0.5) + 10, y + 26, RED);
  drawText(x + Math.round(w * 0.5) - 24, y + h - 26, 'PULL', 1, RED);
}

// Row 2 panel 2: EU summit table with the circle of stars.
function sceneSummit(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, 0xe9e2cf);
  // EU circle of stars
  const cx = x + Math.round(w * 0.5);
  const cy = y + Math.round(h * 0.42);
  disc(cx, cy, 30, NAVY);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 - Math.PI / 2;
    disc(Math.round(cx + 21 * Math.cos(a)), Math.round(cy + 21 * Math.sin(a)), 2, GOLD);
  }
  // summit table
  rect(x + 10, y + h - 18, w - 20, 12, 0x6b4a2f);
  // empty chairs
  for (let i = 0; i < 9; i++) {
    const chx = x + 16 + i * Math.round((w - 32) / 9);
    rect(chx, y + h - 32, 12, 14, INK);
  }
  // NO DEAL stamp
  frame(x + w - 92, y + 8, 84, 20, 2, RED);
  drawText(x + w - 86, y + 12, 'NO DEAL', 1, RED);
}

// Row 2 panel 3: migrant boat at dawn with a rescue ship.
function sceneBoat(x: number, y: number, w: number, h: number): void {
  // dawn sky bands
  rect(x, y, w, Math.round(h * 0.3), 0xe8a34c);
  rect(x, y + Math.round(h * 0.3), w, Math.round(h * 0.25), 0xd97b4f);
  rect(x, y + Math.round(h * 0.55), w, h - Math.round(h * 0.55), 0x16324a);
  disc(x + Math.round(w * 0.72), y + Math.round(h * 0.3), 14, 0xf5d98a);
  // small boat
  const by = y + Math.round(h * 0.62);
  poly(
    [
      [x + 18, by],
      [x + 120, by],
      [x + 108, by + 16],
      [x + 30, by + 16],
    ],
    0x3a2a1c,
  );
  rect(x + 66, by - 22, 3, 22, INK);
  tri(x + 69, by - 22, x + 69, by - 4, x + 88, by - 4, 0xd8cdb4);
  // people dots
  for (let i = 0; i < 7; i++) disc(x + 34 + i * 11, by - 6, 3, i % 2 ? WHITE : GOLD);
  // rescue ship silhouette
  const sx = x + w - 110;
  rect(sx, by - 6, 96, 20, INK);
  rect(sx + 20, by - 22, 30, 16, INK);
  line(sx + 34, by - 34, sx + 34, by - 22, 2, INK);
  // waves
  for (let i = 0; i < 4; i++) hline(x + 8 + i * 8, y + h - 10 - i * 4, 60, 2, 0x7fb2d9);
}

// Row 3 panel 1: stadium scoreboard.
function sceneStadium(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, 0x1d6b3c);
  // yard lines
  for (let i = 1; i < 6; i++) hline(x, y + Math.round((h * i) / 6), w, 1, 0xffffff);
  // floodlights
  for (const [fx, fy] of [
    [0.08, 0.16],
    [0.92, 0.16],
  ] as Array<[number, number]>) {
    disc(Math.round(x + fx * w), Math.round(y + fy * h), 5, WHITE);
    disc(Math.round(x + fx * w), Math.round(y + fy * h), 9, 0xffffff);
  }
  // scoreboard
  const bx = x + Math.round(w * 0.5) - 110;
  const by = y + 8;
  rect(bx, by, 220, 30, INK);
  frame(bx, by, 220, 30, 2, GOLD);
  drawText(bx + 10, by + 8, 'PIT 27 - DEN 5', 2, GOLD);
  // ball
  disc(x + Math.round(w * 0.2), y + h - 12, 8, 0x6b4a2f);
  line(x + Math.round(w * 0.2) - 6, y + h - 12, x + Math.round(w * 0.2) + 6, y + h - 12, 2, WHITE);
}

// Row 3 panel 2: call-centre monitors and freed passports.
function sceneCentre(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, 0x22303f);
  // monitors
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      const mx = x + 14 + c * 44;
      const my = y + 8 + r * 22;
      rect(mx, my, 36, 16, 0x0f1c2b);
      frame(mx, my, 36, 16, 1, STEEL);
      line(mx + 4, my + 11, mx + 20 + ((r * 7 + c * 5) % 12), my + 5, 1, GREEN);
    }
  }
  // passports fanned out
  for (let i = 0; i < 3; i++) {
    const px0 = x + w - 96 + i * 26;
    rect(px0, y + h - 26, 22, 20, i === 1 ? NAVY : RED);
    frame(px0, y + h - 26, 22, 20, 1, GOLD);
    disc(px0 + 11, y + h - 16, 4, GOLD);
  }
  drawText(x + 14, y + h - 22, '164 FREED', 2, WHITE);
}

// -------------------------------------------------------------- panels ---

interface Panel {
  x: number;
  y: number;
  w: number;
  h: number;
}

function panelBase(p: Panel, kicker: string, kickerColor: number): number {
  rect(p.x, p.y, p.w, p.h, CARD);
  frame(p.x, p.y, p.w, p.h, 2, INK);
  let y = p.y + 8;
  drawText(p.x + 10, y, kicker, 1, kickerColor);
  return y + 12;
}

// -------------------------------------------------------------- layout ---

function build(): void {
  rect(0, 0, W, H, PAPER);
  frame(8, 8, W - 16, H - 16, 3, INK);

  // Masthead
  centerText(512, 20, 'THE WORLD TODAY', 8, INK);
  hline(24, 88, 976, 3, INK);
  drawText(24, 96, 'EST. 2024', 1, MUTED);
  drawText(24, 108, 'ONE PAGE, THE WHOLE WORLD', 1, MUTED);
  centerText(512, 98, 'FRIDAY 27 NOVEMBER 2026', 3, RED);
  const rightTag = 'NO. 332';
  drawText(1000 - textWidth(rightTag, 1), 96, rightTag, 1, MUTED);
  const rightTag2 = 'PRICE: FREE';
  drawText(1000 - textWidth(rightTag2, 1), 108, rightTag2, 1, MUTED);
  hline(24, 122, 976, 2, INK);

  // ---- Hero row ----
  const hero: Panel = { x: 24, y: 130, w: 612, h: 246 };
  rect(hero.x, hero.y, hero.w, hero.h, CARD);
  frame(hero.x, hero.y, hero.w, hero.h, 2, INK);
  sceneCloud(hero.x + 2, hero.y + 2, hero.w - 4, 110);
  drawText(hero.x + 10, hero.y + 118, 'CYBER • REUTERS EXCLUSIVE', 1, RED);
  let hy = para(hero.x + 10, hero.y + 134, 'US AIR FORCE CLOUD HACKED', 4, INK, hero.w - 20);
  para(
    hero.x + 10,
    hy + 4,
    'Hackers breached the Air Force flagship Cloud One platform. Data at risk; the intrusion was found during an upgrade.',
    2,
    0x34373e,
    hero.w - 20,
  );

  // ---- Right rail ----
  const railA: Panel = { x: 644, y: 130, w: 356, h: 118 };
  rect(railA.x, railA.y, railA.w, railA.h, CARD);
  frame(railA.x, railA.y, railA.w, railA.h, 2, INK);
  sceneRally(railA.x + 2, railA.y + 2, railA.w - 4, 56);
  drawText(railA.x + 10, railA.y + 64, 'MARKETS • BLACK FRIDAY', 1, GREEN);
  const raY = para(railA.x + 10, railA.y + 80, 'WALL ST ROARS BACK', 3, INK, railA.w - 20);
  drawText(railA.x + 10, raY + 4, 'S+P 7,297 +1.6% — BEST WEEK SINCE MAY', 1, MUTED);

  const railB: Panel = { x: 644, y: 256, w: 356, h: 120 };
  rect(railB.x, railB.y, railB.w, railB.h, CARD);
  frame(railB.x, railB.y, railB.w, railB.h, 2, INK);
  sceneTanker(railB.x + 2, railB.y + 2, railB.w - 4, 58);
  drawText(railB.x + 10, railB.y + 66, 'ENERGY • HORMUZ', 1, RED);
  const rbY = para(railB.x + 10, railB.y + 82, 'BRENT $95.44', 3, INK, railB.w - 20);
  drawText(railB.x + 10, rbY + 4, 'FIRST WEEKLY GAIN IN NOV; STRAIT SHUT', 1, MUTED);

  // ---- Row 2: three panels ----
  const row2Y = 384;
  const row2H = 172;
  const row2W = 320;
  const row2Gap = 8;
  const p1: Panel = { x: 24, y: row2Y, w: row2W, h: row2H };
  const p2: Panel = { x: 24 + row2W + row2Gap, y: row2Y, w: row2W, h: row2H };
  const p3: Panel = { x: 24 + (row2W + row2Gap) * 2, y: row2Y, w: row2W, h: row2H };

  rect(p1.x, p1.y, p1.w, p1.h, CARD);
  frame(p1.x, p1.y, p1.w, p1.h, 2, INK);
  sceneFlags(p1.x + 2, p1.y + 2, p1.w - 4, 56);
  drawText(p1.x + 10, p1.y + 62, 'US • RUSSIA', 1, RED);
  let y1 = para(p1.x + 10, p1.y + 76, 'TRUMP TO PUTIN:\nPULL BACK', 3, INK, p1.w - 20);
  para(p1.x + 10, y1 + 4, 'Trump asked Putin to halt aggression in Europe.', 2, 0x34373e, p1.w - 20);

  rect(p2.x, p2.y, p2.w, p2.h, CARD);
  frame(p2.x, p2.y, p2.w, p2.h, 2, INK);
  sceneSummit(p2.x + 2, p2.y + 2, p2.w - 4, 56);
  drawText(p2.x + 10, p2.y + 62, 'EUROPE • BRUSSELS', 1, NAVY);
  let y2 = para(p2.x + 10, p2.y + 76, 'EU BUDGET:\nNO DEAL', 3, INK, p2.w - 20);
  para(p2.x + 10, y2 + 4, 'No deal in 15 hours; De Cos to lead ECB.', 2, 0x34373e, p2.w - 20);

  rect(p3.x, p3.y, p3.w, p3.h, CARD);
  frame(p3.x, p3.y, p3.w, p3.h, 2, INK);
  sceneBoat(p3.x + 2, p3.y + 2, p3.w - 4, 56);
  drawText(p3.x + 10, p3.y + 62, 'MIGRATION • CANARY ISLANDS', 1, RED);
  let y3 = para(p3.x + 10, p3.y + 76, '8 DEAD ON\nMIGRANT BOAT', 3, INK, p3.w - 20);
  para(p3.x + 10, y3 + 4, 'Boat of 100 rescued; arrivals hit a record.', 2, 0x34373e, p3.w - 20);

  // ---- Row 3: two panels ----
  const row3Y = 564;
  const row3H = 136;
  const s1: Panel = { x: 24, y: row3Y, w: 484, h: row3H };
  const s2: Panel = { x: 516, y: row3Y, w: 484, h: row3H };

  rect(s1.x, s1.y, s1.w, s1.h, CARD);
  frame(s1.x, s1.y, s1.w, s1.h, 2, INK);
  sceneStadium(s1.x + 2, s1.y + 2, s1.w - 4, 52);
  drawText(s1.x + 10, s1.y + 62, 'SPORT • BLACK FRIDAY', 1, GREEN);
  para(s1.x + 10, s1.y + 78, 'STEELERS 27, BRONCOS 5', 3, INK, s1.w - 20);
  drawText(s1.x + 10, s1.y + 108, 'FOREST STUN CHELSEA 3-2 • IOWA 31-7 NEBRASKA', 1, MUTED);
  drawText(s1.x + 10, s1.y + 120, 'OLE MISS 41-17 MISSISSIPPI STATE', 1, MUTED);

  rect(s2.x, s2.y, s2.w, s2.h, CARD);
  frame(s2.x, s2.y, s2.w, s2.h, 2, INK);
  sceneCentre(s2.x + 2, s2.y + 2, s2.w - 4, 52);
  drawText(s2.x + 10, s2.y + 62, 'ASIA • CYBER CRIME', 1, RED);
  para(s2.x + 10, s2.y + 78, '164 FREED IN CYBER RAID', 3, INK, s2.w - 20);
  drawText(s2.x + 10, s2.y + 108, 'INDIA POLICE FREE 92 INDONESIANS AND 72', 1, MUTED);
  drawText(s2.x + 10, s2.y + 120, 'MALAYSIANS HELD IN A DELHI FRAUD RING', 1, MUTED);

  // ---- Around the World ----
  const atwY = 708;
  rect(24, atwY, 976, 22, NAVY);
  drawText(34, atwY + 7, 'AROUND THE WORLD IN 27 NOVEMBER — 27 MORE STORIES', 2, WHITE);
  const colW = 320;
  const colGap = 8;
  const colX = [24, 24 + colW + colGap, 24 + (colW + colGap) * 2];
  const items: string[][] = [
    [
      'HORMUZ: US DISABLES SHIP RUNNING IRAN BLOCKADE; TEHRAN VOWS STRAIT STAYS SHUT',
      'JAZAN: SAUDI CONFIRMS REFINERY STRIKE — FIRE, 1 WORKER KILLED, OPS HALTED',
      'RAS TANURA: HOUTHIS CLAIM REFINERY STRIKE — CLAIM, UNCONFIRMED BY RIYADH',
      'KUWAIT: IRAN DENIES ROLE IN DRONE ATTACK THAT KILLED 2 ITALIANS',
      "ISRAEL CLAIMS IT KILLED IRAN'S INTELLIGENCE MINISTER — CLAIM",
      "IRAQ: TRUMP BACKS PM'S DRIVE FOR STATE CONTROL; 2 BORDER POSTS SHUT",
      'UKRAINE AID: EU DIVIDED OVER 45BN LOAN; 100BN IN BUDGET "FALLS SHORT"',
      'US TROOPS: EUROPE FORCE REVIEW DELAYED PAST 1 DEC; 80,000 TROOPS IN EUROPE',
      'CANARIES: ARRIVALS BREAK SINGLE-DAY RECORD AS RESCUE TEAMS STRETCH',
    ],
    [
      'CPTPP: BLOC TO START ACCESSION TALKS WITH UAE, INDONESIA, PHILIPPINES',
      'CHINA: INDUSTRIAL PROFITS GROW FASTEST IN FIVE MONTHS',
      'CHINA: BEIJING PLEDGES MARKET SUPPORT; SHANGHAI +3.7%, KOSPI +4.3%',
      'CHIPS: US CURBS THREATEN CHINESE AI MODEL WORK, SOURCES SAY',
      'BANGLADESH: ZARA, H&M SHIFT $254M OF ORDERS TO INDIA AMID UNREST',
      'NIGER: MILITANTS KILL 13 SOLDIERS IN SOUTHWEST ATTACK',
      'NIGERIA: GUNMEN KILL 17 VILLAGERS IN PLATEAU STATE',
      'STORM: THANKSGIVING STORM CUTS POWER TO 800,000 ON US EAST COAST',
      'FLORIDA: TRUMP SIGNS DISASTER AID AFTER FLOODS',
    ],
    [
      'SPACEX: MUSK PLANS A MILLION SATELLITES FOR DATA CENTRES IN SPACE',
      'VOICE OF AMERICA: FEDERAL JUDGE ORDERS SERVICE RESTORED',
      'BUNDESLIGA: GLADBACH 3-3 WERDER BREMEN',
      'LA LIGA: RACING SANTANDER 3-1 LEVANTE',
      'COLLEGE: IOWA 31-7 NEBRASKA; OLE MISS 41-17 MISSISSIPPI STATE',
      'NHL: MAPLE LEAFS 3-1 BRUINS',
      'NBA CUP: GROUP STAGE ENDS TONIGHT, 11 GAMES, 7 SPOTS OPEN',
      'OPEC+: MINISTERS MEET SUNDAY ON 2027 OUTPUT',
      'GOLD REBOUNDS +2.4% OFF ONE-YEAR LOWS; SILVER +9%',
    ],
  ];
  let atwEnd = atwY + 30;
  for (let c = 0; c < 3; c++) {
    let y = atwY + 30;
    for (const it of items[c]) {
      drawText(colX[c], y, '•', 1, RED);
      y = para(colX[c] + 10, y, it, 1, INK, colW - 10, 1);
      y += 2;
    }
    if (y > atwEnd) atwEnd = y;
  }

  // ---- Numbers strip ----
  const numY = Math.max(atwEnd + 4, 906);
  hline(24, numY, 976, 2, INK);
  drawText(24, numY + 6, 'THE NUMBERS — FRIDAY 27 NOVEMBER CLOSES', 2, RED);
  centerText(512, numY + 22, 'S+P 7,297 +1.6%  •  DOW 50,775 +1.2%  •  NASDAQ 24,130 +2.3%', 2, INK);
  centerText(512, numY + 38, 'FTSE 10,699 +0.8%  •  DAX 25,441 +0.9%  •  NIKKEI 58,711 +2.1%', 2, INK);
  centerText(512, numY + 54, 'SHANGHAI 3,606 +3.7%  •  BRENT $95.44 -1.2%  •  WTI $83.08 -0.7%', 2, INK);
  centerText(512, numY + 70, 'GOLD $3,652 +2.4%  •  BITCOIN $61,618 +1.7%  •  10-YR 4.94%', 2, INK);

  // ---- Footer ----
  hline(24, numY + 88, 976, 2, INK);
  centerText(
    512,
    numY + 94,
    'SOURCES: REUTERS, AP, WSJ, CNN, TBS NEWS, EU REPORTER, FINNHUB, YAHOO FINANCE. CLAIMS LABELLED CLAIM. DRAWN ENTIRELY IN CODE.',
    1,
    MUTED,
  );
}

build();

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), writePng());
