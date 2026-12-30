#!/usr/bin/env node
/**
 * 사이트 아이콘 — src/app/favicon.ico(16 · 32 · 48 · 256) 와 src/app/apple-icon.png(180)
 * =========================================================================
 * 브라우저 탭, 휴대폰 홈 화면, 링크 옆에 작은 아이콘을 보여 주는 메신저 · 이메일이 쓴다.
 * 로고 마크(public/brand/blugene-mark.png)를 아이보리 바탕에 얹는다. 투명 바탕으로 두면
 * 어두운 탭에서 네이비 마크가 보이지 않는다. 아이폰은 모서리를 직접 둥글게 깎으므로 180px 는 각지게 둔다.
 *
 * 사용: node scripts/build-site-icons.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARK = path.join(ROOT, 'public/brand/blugene-mark.png');
const APP = path.join(ROOT, 'src/app');

// globals.css 의 --color-ivory, .blugene-mark 의 --mark-navy 와 같다
const IVORY = '#f6f3ec';
const NAVY = '#000080';

async function icon(size, { fill, rounded }) {
  const inner = Math.round(size * fill);
  const shape = await sharp(MARK).resize(inner, inner).png().toBuffer();
  const mark = await sharp({ create: { width: inner, height: inner, channels: 4, background: NAVY } })
    .composite([{ input: shape, blend: 'dest-in' }])
    .png()
    .toBuffer();
  const plate = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${rounded ? size * 0.2 : 0}" fill="${IVORY}"/></svg>`,
  );
  return sharp(plate).composite([{ input: mark, gravity: 'centre' }]).png({ compressionLevel: 9 }).toBuffer();
}

/** PNG 여러 장을 한 .ico 로 묶는다 */
function toIco(entries) {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head[at] = head[at + 1] = size % 256; // 256 은 0 으로 적는다
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...entries.map((e) => e.png)]);
}

const favicon = await Promise.all(
  [16, 32, 48, 256].map(async (size) => ({ size, png: await icon(size, { fill: 0.92, rounded: true }) })),
);
fs.writeFileSync(path.join(APP, 'favicon.ico'), toIco(favicon));
fs.writeFileSync(path.join(APP, 'apple-icon.png'), await icon(180, { fill: 0.74, rounded: false }));
console.log('src/app/favicon.ico, src/app/apple-icon.png 생성');
