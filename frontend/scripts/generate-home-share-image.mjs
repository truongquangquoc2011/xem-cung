import sharp from 'sharp';
import { shareBrandOverlay } from '../lib/shareBrand.js';
import { fileURLToPath } from 'node:url';

// Reuse the exact vector letterforms and brand mark, without the corner watermark plaque.
const mark = shareBrandOverlay.toString('utf8')
  .replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
  .replace(/<rect width="247" height="64"[^>]*\/>/, '');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><radialGradient id="bg" cx="50%" cy="48%" r="75%"><stop stop-color="#3c3d42"/><stop offset="1" stop-color="#25262b"/></radialGradient></defs>
<rect width="1200" height="630" fill="url(#bg)"/>
<g transform="translate(254.2 225.4) scale(2.8)">${mark}</g>
</svg>`;
await sharp(Buffer.from(svg)).jpeg({ quality: 92, mozjpeg: true }).toFile(fileURLToPath(new URL('../public/share-home-v1.jpg', import.meta.url)));
