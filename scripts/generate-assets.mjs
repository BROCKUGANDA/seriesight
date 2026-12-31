/**
 * Generates commercial/PWA image assets from the Seriesight brand SVG:
 *  - public/brand/icon-192.png / icon-512.png (app icons, maskable-safe)
 *  - public/brand/apple-touch-icon.png (180x180)
 *  - public/brand/og-image.png (1200x630 social/SEO card)
 */
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PUB = join(ROOT, "public");
mkdirSync(join(PUB, "brand"), { recursive: true });

const MARKS = [
  { x: 7, y: 10, h: 12, c: "#45E6FF" },
  { x: 11.2, y: 7, h: 18, c: "#FFD166" },
  { x: 15.4, y: 8, h: 16, c: "#F4F8FF" },
  { x: 19.6, y: 7, h: 18, c: "#2F6BFF" },
  { x: 23.8, y: 10, h: 12, c: "#A77BFF" },
];

// Seriesight aperture icon on midnight tile.
function iconSvg({ size = 512, padding = 0.18 }) {
  const inner = size * (1 - padding * 2);
  const off = size * padding;
  const scale = inner / 32;
  const marks = MARKS.map(
    (r) =>
      `<rect x="${(off + r.x * scale).toFixed(1)}" y="${(off + r.y * scale).toFixed(1)}" width="${(2.4 * scale).toFixed(1)}" height="${(r.h * scale).toFixed(1)}" rx="${(1.2 * scale).toFixed(1)}" fill="${r.c}"/>`
  ).join("");
  const cr = 2.1 * scale;
  const cx = off + 16 * scale;
  const cy = off + 16 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="icon-glow" cx="50%" cy="35%" r="70%">
      <stop offset="0%" stop-color="#2F6BFF" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#040812" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${(size * 0.22).toFixed(0)}" fill="#040812"/>
  <rect width="${size}" height="${size}" rx="${(size * 0.22).toFixed(0)}" fill="url(#icon-glow)"/>
  <circle cx="${cx}" cy="${cy}" r="${(14 * scale).toFixed(1)}" stroke="#1C3357" stroke-width="${(1 * scale).toFixed(1)}" fill="none"/>
  ${marks}
  <circle cx="${cx}" cy="${cy}" r="${cr.toFixed(1)}" fill="#040812" stroke="#45E6FF" stroke-width="${(1.2 * scale).toFixed(1)}"/>
</svg>`;
}

// 1200x630 OG card: midnight arena, aperture mark, wordmark, New Year 2026 accent.
function ogSvg() {
  const W = 1200, H = 630;
  const scale = 7.5; // 32 -> 240px icon
  const off = 90;
  const marks = MARKS.map(
    (r) =>
      `<rect x="${off + r.x * scale}" y="${off + r.y * scale}" width="${2.4 * scale}" height="${r.h * scale}" rx="${1.2 * scale}" fill="${r.c}"/>`
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="g1" cx="16%" cy="0%" r="64%">
      <stop offset="0%" stop-color="#00AEEF" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#040812" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="g2" cx="88%" cy="18%" r="58%">
      <stop offset="0%" stop-color="#A77BFF" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="#040812" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="g3" cx="50%" cy="105%" r="48%">
      <stop offset="0%" stop-color="#2F6BFF" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#040812" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="sig" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#45E6FF"/><stop offset="50%" stop-color="#2F6BFF"/><stop offset="100%" stop-color="#A77BFF"/>
    </linearGradient>
    <linearGradient id="ny" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#FFD166"/><stop offset="55%" stop-color="#FF6BD6"/><stop offset="100%" stop-color="#A77BFF"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#040812"/>
  <rect width="${W}" height="${H}" fill="url(#g1)"/>
  <rect width="${W}" height="${H}" fill="url(#g2)"/>
  <rect width="${W}" height="${H}" fill="url(#g3)"/>
  <circle cx="${off + 16 * scale}" cy="${off + 16 * scale}" r="${14 * scale}" stroke="#1C3357" stroke-width="2" fill="none"/>
  ${marks}
  <circle cx="${off + 16 * scale}" cy="${off + 16 * scale}" r="${2.1 * scale}" fill="#040812" stroke="#45E6FF" stroke-width="2.4"/>
  <text x="420" y="268" font-family="DejaVu Sans Mono, monospace" font-size="50" font-weight="700" letter-spacing="10" fill="#F4F8FF">SERIESIGHT</text>
  <rect x="424" y="298" width="330" height="6" rx="3" fill="url(#sig)"/>
  <text x="420" y="358" font-family="DejaVu Sans Mono, monospace" font-size="26" fill="#B6C9E8">The series, in focus — LoL coaching &amp; Fearless Draft</text>
  <text x="420" y="410" font-family="DejaVu Sans Mono, monospace" font-size="22" fill="#8FA9CC">Scouting · Draft Room · Series Lab · Evidence</text>
  <text x="420" y="500" font-family="DejaVu Sans Mono, monospace" font-size="22" fill="#FFD166" letter-spacing="4">NEW YEAR 2026 · NEW SERIES</text>
  <text x="420" y="548" font-family="DejaVu Sans Mono, monospace" font-size="19" fill="#728EB8">Cloud9-inspired arena, built for the next draft</text>
  <text x="420" y="590" font-family="DejaVu Sans Mono, monospace" font-size="19" fill="url(#ny)">seriesight.aiazimara.com</text>
</svg>`;
}

async function main() {
  const icon = Buffer.from(iconSvg({ size: 512 }));
  await sharp(icon).resize(512, 512).png().toFile(join(PUB, "brand", "icon-512.png"));
  await sharp(icon).resize(192, 192).png().toFile(join(PUB, "brand", "icon-192.png"));
  await sharp(icon).resize(180, 180).png().toFile(join(PUB, "brand", "apple-touch-icon.png"));
  await sharp(icon).resize(32, 32).png().toFile(join(PUB, "brand", "favicon-32.png"));
  await sharp(icon).resize(16, 16).png().toFile(join(PUB, "brand", "favicon-16.png"));
  await sharp(Buffer.from(ogSvg())).png().toFile(join(PUB, "brand", "og-image.png"));
  writeFileSync(join(PUB, "brand", "favicon.svg"), iconSvg({ size: 32, padding: 0 }));
  console.log("assets written to", join(PUB, "brand"));
}

main().catch((e) => { console.error(e); process.exit(1); });
