#!/usr/bin/env node
/**
 * 링크 공유용 대표 이미지 — public/blugene/brand/share-blugene-denim.jpg (1200×630)
 * =========================================================================
 * 메신저 · 문자 · 이메일에 사이트 주소를 보내면 이 그림이 뜬다(site.ts 의 SHARE_IMAGE).
 * Blugene 로고와, Blugene 으로 염색해 만든 청바지 여섯 벌(garments 폴더의 앞면 사진)을 담는다.
 *
 * - 앱마다 1.91:1 · 2:1 · 정사각형으로 잘라 쓴다. 가운데 630×630 안에 로고 전체와
 *   청바지가 들어오게 배치했으므로, 구도를 바꿀 때도 이 조건을 지킨다.
 * - 문구는 넣지 않는다. 제목과 설명은 앱이 언어별 메타 태그로 따로 보여 준다.
 * - 청바지 사진에는 색 보정이나 필터를 쓰지 않는다(다른 원단 사진과 같은 규칙).
 * - 그림을 바꾸면 **파일 이름도 바꾼다.** 앱들이 같은 주소의 그림을 오래 저장해 둔다.
 *
 * 사용: node scripts/build-share-image.mjs   (로컬 Chrome 과 인터넷 연결 필요 — Geist 서체를 받는다)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'blugene', 'brand', 'share-blugene-denim.jpg');
const WIDTH = 1200;
const HEIGHT = 630;
const SCALE = 2;

const JEANS = ['japan-blue-01', 'japan-blue-02', 'japan-blue-03', 'calik-denim-01', 'calik-denim-02', 'calik-denim-03'];

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('Chrome 실행 파일을 찾지 못했습니다.');

const asset = (p) => pathToFileURL(path.join(ROOT, 'public', p)).href;
const mark = `data:image/png;base64,${fs.readFileSync(path.join(ROOT, 'public/brand/blugene-mark.png')).toString('base64')}`;

// 색과 로고 비율은 globals.css · Wordmark.tsx 와 같다
const html = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@700&display=block">
<style>
  * { margin: 0; box-sizing: border-box }
  .card { position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #f6f3ec }
  .logo { position: absolute; inset: 40px 0 auto; display: flex; justify-content: center; align-items: center; gap: .16em;
          font: 700 100px/1 Geist; letter-spacing: -.035em; color: #101d46 }
  .mark { width: 1.35em; height: 1.35em; background: #000080; -webkit-mask: url(${mark}) center / contain no-repeat }
  .rail { position: absolute; left: 0; right: 0; top: 211px; height: 2px; background: #365a83 }
  .row { position: absolute; inset: 203px 0 auto; display: flex; justify-content: center; gap: 16px }
  .row img { height: 392px; display: block }
</style>
<div class="card">
  <div class="logo"><span class="mark"></span><span>Blugene</span></div>
  <div class="rail"></div>
  <div class="row">${JEANS.map((n) => `<img src="${asset(`blugene/garments/${n}-front.webp`)}">`).join('')}</div>
</div>`;

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'share-image-'));
const page = path.join(work, 'card.html');
const shot = path.join(work, 'card.png');
fs.writeFileSync(page, html);
execFileSync(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--user-data-dir=${path.join(work, 'profile')}`,
  `--force-device-scale-factor=${SCALE}`,
  `--window-size=${WIDTH + 100},${HEIGHT + 200}`,
  '--virtual-time-budget=8000',
  `--screenshot=${shot}`,
  pathToFileURL(page).href,
], { stdio: 'ignore', timeout: 60_000 });

await sharp(shot)
  .extract({ left: 0, top: 0, width: WIDTH * SCALE, height: HEIGHT * SCALE })
  .resize(WIDTH, HEIGHT, { kernel: 'lanczos3' })
  .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(OUT);
console.log(`${path.relative(ROOT, OUT)}  ${WIDTH}x${HEIGHT}  ${Math.round(fs.statSync(OUT).size / 1024)} KB`);
