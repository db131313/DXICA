import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

mkdirSync("public/sample", { recursive: true });

const scenes = [
  ["#d7c4a3", "#8c4a32", "#f4efe6", "Studio wall"],
  ["#1e3a34", "#c9844a", "#e7efe8", "Workshop"],
  ["#243056", "#d9a441", "#eef1f8", "Night desk"],
  ["#5c2e3a", "#e7c7b8", "#f7f1ee", "Portrait room"],
  ["#2c3328", "#b7c49a", "#f3efe4", "Garden table"],
  ["#3a2a22", "#c46b4a", "#f6efe8", "Clay forms"],
];

function scene([bg, accent, paper], index) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
    <rect width="1200" height="800" fill="${bg}"/>
    <rect x="0" y="520" width="1200" height="280" fill="${paper}" opacity="0.35"/>
    <circle cx="${180 + index * 40}" cy="180" r="120" fill="${accent}" opacity="0.85"/>
    <rect x="420" y="140" width="520" height="360" rx="8" fill="${paper}"/>
    <rect x="460" y="190" width="280" height="18" fill="${bg}"/>
    <rect x="460" y="230" width="400" height="12" fill="${accent}" opacity="0.7"/>
    <rect x="460" y="262" width="340" height="12" fill="${bg}" opacity="0.45"/>
    <rect x="460" y="320" width="160" height="120" fill="${accent}"/>
    <rect x="640" y="320" width="240" height="120" fill="${bg}" opacity="0.35"/>
    <circle cx="980" cy="620" r="70" fill="${accent}" opacity="0.55"/>
  </svg>`;
}

async function write(name, svg, w, h) {
  const buf = await sharp(Buffer.from(svg)).resize(w, h).webp({ quality: 78 }).toBuffer();
  writeFileSync(`public/sample/${name}`, buf);
}

const avatar = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <rect width="400" height="400" fill="#d9c7a3"/>
  <circle cx="200" cy="168" r="78" fill="#6b4a38"/>
  <ellipse cx="200" cy="340" rx="120" ry="90" fill="#3f342c"/>
  <circle cx="176" cy="160" r="8" fill="#f4efe6"/>
  <circle cx="224" cy="160" r="8" fill="#f4efe6"/>
</svg>`;

await write("avatar.webp", avatar, 400, 400);
for (let i = 0; i < scenes.length; i += 1) {
  await write(`${i + 1}.webp`, scene(scenes[i], i), 1200, 800);
}
