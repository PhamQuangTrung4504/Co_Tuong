import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_DIR = resolve(ROOT, 'art-source', 'masks');
const FONT_PATH = resolve(ROOT, 'src', 'assets', 'fonts', 'noto-serif-sc-xiangqi-700.woff2');

mkdirSync(OUT_DIR, { recursive: true });

const fontB64 = readFileSync(FONT_PATH).toString('base64');

const GLYPHS = [
  { name: 'red-k', char: '帥', size: 768, extent: 432 },
  { name: 'red-a', char: '仕', size: 768, extent: 432 },
  { name: 'red-b', char: '相', size: 768, extent: 432 },
  { name: 'red-n', char: '傌', size: 768, extent: 432 },
  { name: 'red-r', char: '俥', size: 768, extent: 432 },
  { name: 'red-c', char: '炮', size: 768, extent: 432 },
  { name: 'red-p', char: '兵', size: 768, extent: 432 },
  { name: 'black-k', char: '將', size: 768, extent: 432 },
  { name: 'black-a', char: '士', size: 768, extent: 432 },
  { name: 'black-b', char: '象', size: 768, extent: 432 },
  { name: 'black-n', char: '馬', size: 768, extent: 432 },
  { name: 'black-r', char: '車', size: 768, extent: 432 },
  { name: 'black-c', char: '砲', size: 768, extent: 432 },
  { name: 'black-p', char: '卒', size: 768, extent: 432 },
  { name: 'back-yin', char: '隱', size: 768, extent: 345 },
];

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  await page.setContent(`
    <!doctype html>
    <html>
      <head>
        <style>
          @font-face {
            font-family: 'Noto Serif SC Xiangqi';
            src: url('data:font/woff2;base64,${fontB64}') format('woff2');
            font-weight: 700;
            font-style: normal;
          }
          body { margin: 0; background: transparent; }
        </style>
      </head>
      <body><canvas id="c"></canvas></body>
    </html>
  `);
  await page.evaluate(() => document.fonts.ready);

  for (const item of GLYPHS) {
    const dataUrl = await page.evaluate(({ char, size, extent }) => {
      const canvas = document.getElementById('c');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, size, size);

      const probeSize = 460;
      ctx.font = `700 ${probeSize}px "Noto Serif SC Xiangqi", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';

      const probe = ctx.measureText(char);
      const w = Math.max(1, probe.actualBoundingBoxLeft + probe.actualBoundingBoxRight);
      const h = Math.max(1, probe.actualBoundingBoxAscent + probe.actualBoundingBoxDescent);
      const finalSize = Math.round(probeSize * (extent / Math.max(w, h)));

      ctx.font = `700 ${finalSize}px "Noto Serif SC Xiangqi", serif`;
      const m = ctx.measureText(char);
      const cx = size / 2;
      const cy = size / 2;
      const drawX = cx + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
      const drawY = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;

      ctx.fillStyle = '#ffffff';
      ctx.fillText(char, drawX, drawY);
      return canvas.toDataURL('image/png');
    }, item);

    const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    writeFileSync(resolve(OUT_DIR, `${item.name}.png`), Buffer.from(b64, 'base64'));
  }

  // Render crisp river calligraphy strip ("楚 河" and "漢 界")
  for (const river of [
    { name: 'river-chu-he', text: '楚 河' },
    { name: 'river-han-jie', text: '漢 界' },
  ]) {
    const dataUrl = await page.evaluate(({ text }) => {
      const canvas = document.getElementById('c');
      canvas.width = 512;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, 512, 180);
      ctx.font = '700 108px "Noto Serif SC Xiangqi", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, 256, 92);
      return canvas.toDataURL('image/png');
    }, river);
    const b64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    writeFileSync(resolve(OUT_DIR, `${river.name}.png`), Buffer.from(b64, 'base64'));
  }

  console.log(`Generated ${GLYPHS.length + 2} calligraphy masks in ${OUT_DIR}`);
} finally {
  await browser.close();
}
