// Generates the map marker PNGs in assets/markers/ and their require() table in
// src/views/components/mapkit/markerImages.ts.
//
// Native maps draw these as plain bitmaps (react-native-maps `image`), which on
// Android never flicker and never come out blank the way snapshotted React views
// do. The glyphs are the same Material Community Icons the rest of the app uses,
// read straight from the icon font, so no extra dependency is needed.
//
//   node scripts/generate-marker-icons.mjs
//
// Re-run it after changing the marker colours, sizes or glyphs below.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = join(root, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons');
const outDir = join(root, 'assets/markers');
const tableFile = join(root, 'src/views/components/mapkit/markerImages.ts');

// Colours from src/views/theme/tokens.ts: canvas and ink swap between schemes.
const SCHEMES = {
  light: { canvas: [255, 255, 255], ink: [0, 0, 0] },
  dark: { canvas: [0, 0, 0], ink: [255, 255, 255] },
};
const SCALES = [1, 2, 3];

// Sizes in dp, as the React views had them.
const STYLES = {
  // Camera / hazard: canvas disc, ink ring and glyph.
  bubble: { size: 32, border: 1.5, glyph: 18, fill: 'canvas', ring: 'ink', glyphColour: 'ink' },
  // The driver's position: solid ink disc with a canvas arrow.
  puck: { size: 36, border: 0, glyph: 22, fill: 'ink', ring: null, glyphColour: 'canvas' },
  // The chosen destination: solid ink disc with a canvas flag.
  pin: { size: 32, border: 0, glyph: 18, fill: 'ink', ring: null, glyphColour: 'canvas' },
};

// Every marker glyph (fixedPointIcon and hazardIcons in tokens.ts).
const MARKERS = [
  ['bubble', 'cctv'],
  ['bubble', 'police-station'],
  ['bubble', 'car-brake-alert'],
  ['bubble', 'traffic-cone'],
  ['bubble', 'car-emergency'],
  ['bubble', 'road-variant'],
  ['bubble', 'police-badge'],
  ['bubble', 'waves'],
  ['puck', 'navigation'],
  ['pin', 'flag-checkered'],
];

// ---------------------------------------------------------------------------
// Minimal TrueType reader: cmap (formats 4 and 12), loca, glyf (simple and
// composite glyphs), hhea and hmtx. Enough for an icon font.

function readFont(path) {
  const buf = readFileSync(path);
  const u16 = (o) => buf.readUInt16BE(o);
  const i16 = (o) => buf.readInt16BE(o);
  const u32 = (o) => buf.readUInt32BE(o);
  const tables = {};
  const numTables = u16(4);
  for (let i = 0; i < numTables; i += 1) {
    const rec = 12 + i * 16;
    tables[buf.toString('latin1', rec, rec + 4)] = u32(rec + 8);
  }
  const head = tables.head;
  const unitsPerEm = u16(head + 18);
  const longLoca = i16(head + 50) === 1;
  const hhea = tables.hhea;
  const ascender = i16(hhea + 4);
  const descender = i16(hhea + 6);
  const numHMetrics = u16(hhea + 34);

  function glyphIndex(codepoint) {
    const cmap = tables.cmap;
    const count = u16(cmap + 2);
    for (let i = 0; i < count; i += 1) {
      const sub = cmap + u32(cmap + 4 + i * 8 + 4);
      const format = u16(sub);
      if (format === 12) {
        const groups = u32(sub + 12);
        for (let g = 0; g < groups; g += 1) {
          const rec = sub + 16 + g * 12;
          const start = u32(rec);
          const end = u32(rec + 4);
          if (codepoint >= start && codepoint <= end) return u32(rec + 8) + (codepoint - start);
        }
      } else if (format === 4 && codepoint <= 0xffff) {
        const segX2 = u16(sub + 6);
        const ends = sub + 14;
        const starts = ends + segX2 + 2;
        const deltas = starts + segX2;
        const offsets = deltas + segX2;
        for (let s = 0; s < segX2 / 2; s += 1) {
          const end = u16(ends + s * 2);
          const start = u16(starts + s * 2);
          if (codepoint < start || codepoint > end) continue;
          const delta = i16(deltas + s * 2);
          const offset = u16(offsets + s * 2);
          if (offset === 0) return (codepoint + delta) & 0xffff;
          const at = offsets + s * 2 + offset + (codepoint - start) * 2;
          const index = u16(at);
          return index === 0 ? 0 : (index + delta) & 0xffff;
        }
      }
    }
    throw new Error(`No glyph for U+${codepoint.toString(16)}`);
  }

  function glyphOffset(index) {
    const loca = tables.loca;
    return longLoca
      ? [u32(loca + index * 4), u32(loca + index * 4 + 4)]
      : [u16(loca + index * 2) * 2, u16(loca + index * 2 + 2) * 2];
  }

  function advance(index) {
    const hmtx = tables.hmtx;
    return u16(hmtx + Math.min(index, numHMetrics - 1) * 4);
  }

  // Contours as arrays of {x, y, on} in font units.
  function contours(index) {
    const [start, end] = glyphOffset(index);
    if (end <= start) return [];
    const g = tables.glyf + start;
    const numContours = i16(g);
    if (numContours < 0) return composite(g + 10);
    const endPts = [];
    for (let i = 0; i < numContours; i += 1) endPts.push(u16(g + 10 + i * 2));
    const numPoints = endPts[endPts.length - 1] + 1;
    let p = g + 10 + numContours * 2;
    p += 2 + u16(p);
    const flags = [];
    while (flags.length < numPoints) {
      const flag = buf[p++];
      flags.push(flag);
      if (flag & 8) {
        const repeat = buf[p++];
        for (let r = 0; r < repeat; r += 1) flags.push(flag);
      }
    }
    const read = (shortBit, sameBit) => {
      const values = [];
      let value = 0;
      for (const flag of flags) {
        if (flag & shortBit) {
          const d = buf[p++];
          value += flag & sameBit ? d : -d;
        } else if (!(flag & sameBit)) {
          value += i16(p);
          p += 2;
        }
        values.push(value);
      }
      return values;
    };
    const xs = read(2, 16);
    const ys = read(4, 32);
    const result = [];
    let first = 0;
    for (const last of endPts) {
      const contour = [];
      for (let i = first; i <= last; i += 1) contour.push({ x: xs[i], y: ys[i], on: (flags[i] & 1) === 1 });
      result.push(contour);
      first = last + 1;
    }
    return result;
  }

  function composite(p) {
    const result = [];
    for (;;) {
      const flags = u16(p);
      const index = u16(p + 2);
      p += 4;
      let dx;
      let dy;
      if (flags & 1) {
        dx = i16(p);
        dy = i16(p + 2);
        p += 4;
      } else {
        dx = buf.readInt8(p);
        dy = buf.readInt8(p + 1);
        p += 2;
      }
      let a = 1;
      let b = 0;
      let c = 0;
      let d = 1;
      const f2dot14 = (o) => i16(o) / 16384;
      if (flags & 8) {
        a = d = f2dot14(p);
        p += 2;
      } else if (flags & 0x40) {
        a = f2dot14(p);
        d = f2dot14(p + 2);
        p += 4;
      } else if (flags & 0x80) {
        a = f2dot14(p);
        b = f2dot14(p + 2);
        c = f2dot14(p + 4);
        d = f2dot14(p + 6);
        p += 8;
      }
      for (const contour of contours(index)) {
        result.push(contour.map((pt) => ({ x: a * pt.x + c * pt.y + dx, y: b * pt.x + d * pt.y + dy, on: pt.on })));
      }
      if (!(flags & 0x20)) break;
    }
    return result;
  }

  return { unitsPerEm, ascender, descender, glyphIndex, contours, advance };
}

// Quadratic TrueType contours flattened to closed polygons.
function flatten(contour, steps = 12) {
  const pts = [];
  const n = contour.length;
  // Start on an on-curve point (or the midpoint of two off-curve points).
  let startIndex = contour.findIndex((pt) => pt.on);
  let start;
  if (startIndex === -1) {
    start = { x: (contour[0].x + contour[1].x) / 2, y: (contour[0].y + contour[1].y) / 2 };
    startIndex = 0;
  } else {
    start = contour[startIndex];
  }
  pts.push([start.x, start.y]);
  let current = start;
  let control = null;
  for (let k = 1; k <= n; k += 1) {
    const pt = contour[(startIndex + k) % n];
    if (pt.on) {
      if (control === null) {
        pts.push([pt.x, pt.y]);
      } else {
        quad(current, control, pt);
        control = null;
      }
      current = pt;
    } else if (control === null) {
      control = pt;
    } else {
      const mid = { x: (control.x + pt.x) / 2, y: (control.y + pt.y) / 2 };
      quad(current, control, mid);
      current = mid;
      control = pt;
    }
  }
  if (control !== null) quad(current, control, start);
  return pts;

  function quad(a, b, c) {
    for (let s = 1; s <= steps; s += 1) {
      const t = s / steps;
      const mt = 1 - t;
      pts.push([mt * mt * a.x + 2 * mt * t * b.x + t * t * c.x, mt * mt * a.y + 2 * mt * t * b.y + t * t * c.y]);
    }
  }
}

// Non-zero winding test of a point against polygons.
function inside(polygons, x, y) {
  let winding = 0;
  for (const poly of polygons) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      const [x1, y1] = poly[j];
      const [x2, y2] = poly[i];
      if (y1 <= y) {
        if (y2 > y && (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1) > 0) winding += 1;
      } else if (y2 <= y && (x2 - x1) * (y - y1) - (x - x1) * (y2 - y1) < 0) {
        winding -= 1;
      }
    }
  }
  return winding !== 0;
}

// ---------------------------------------------------------------------------

const SAMPLES = 4; // 4x4 supersampling per pixel

function render(font, glyphName, style, scheme, scale, codepoints) {
  const colours = SCHEMES[scheme];
  const px = Math.round(style.size * scale);
  const centre = px / 2;
  const radius = px / 2;
  const ringWidth = style.border * scale;

  // The glyph's em box (ascender to descender, advance wide) is fitted into
  // glyph x glyph dp, centred, as the icon font draws it at that font size.
  const index = font.glyphIndex(codepoints[glyphName]);
  const emHeight = font.ascender - font.descender;
  const glyphPx = style.glyph * scale;
  const unit = glyphPx / emHeight;
  const offsetX = centre - (font.advance(index) * unit) / 2;
  const offsetY = centre - glyphPx / 2;
  const polygons = font
    .contours(index)
    .map((contour) => flatten(contour).map(([x, y]) => [offsetX + x * unit, offsetY + (font.ascender - y) * unit]));

  const png = new PNG({ width: px, height: px });
  for (let py = 0; py < px; py += 1) {
    for (let pxl = 0; pxl < px; pxl += 1) {
      let fillCover = 0;
      let ringCover = 0;
      let glyphCover = 0;
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const x = pxl + (sx + 0.5) / SAMPLES;
          const y = py + (sy + 0.5) / SAMPLES;
          const r = Math.hypot(x - centre, y - centre);
          if (r > radius) continue;
          if (style.ring !== null && r > radius - ringWidth) {
            ringCover += 1;
          } else if (inside(polygons, x, y)) {
            glyphCover += 1;
          } else {
            fillCover += 1;
          }
        }
      }
      const total = SAMPLES * SAMPLES;
      const parts = [
        [fillCover, colours[style.fill]],
        [ringCover, style.ring === null ? null : colours[style.ring]],
        [glyphCover, colours[style.glyphColour]],
      ];
      let alpha = 0;
      const rgb = [0, 0, 0];
      for (const [cover, colour] of parts) {
        if (cover === 0 || colour === null) continue;
        alpha += cover;
        for (let c = 0; c < 3; c += 1) rgb[c] += colour[c] * cover;
      }
      const o = (py * px + pxl) * 4;
      png.data[o] = alpha === 0 ? 0 : Math.round(rgb[0] / alpha);
      png.data[o + 1] = alpha === 0 ? 0 : Math.round(rgb[1] / alpha);
      png.data[o + 2] = alpha === 0 ? 0 : Math.round(rgb[2] / alpha);
      png.data[o + 3] = Math.round((alpha / total) * 255);
    }
  }
  return PNG.sync.write(png);
}

const font = readFont(join(iconsDir, 'Fonts/MaterialCommunityIcons.ttf'));
const codepoints = JSON.parse(readFileSync(join(iconsDir, 'glyphmaps/MaterialCommunityIcons.json'), 'utf8'));
mkdirSync(outDir, { recursive: true });

const rows = [];
for (const [styleName, glyph] of MARKERS) {
  const entries = [];
  for (const scheme of Object.keys(SCHEMES)) {
    const base = `${styleName}-${glyph}-${scheme}`;
    for (const scale of SCALES) {
      const file = scale === 1 ? `${base}.png` : `${base}@${scale}x.png`;
      writeFileSync(join(outDir, file), render(font, glyph, STYLES[styleName], scheme, scale, codepoints));
    }
    entries.push(`${scheme}: require('../../../../assets/markers/${base}.png')`);
  }
  rows.push(`  '${styleName}-${glyph}': { ${entries.join(', ')} },`);
}

writeFileSync(
  tableFile,
  `// Generated by scripts/generate-marker-icons.mjs; do not edit by hand.
import type { ImageRequireSource } from 'react-native';

export type MarkerImageSet = { light: ImageRequireSource; dark: ImageRequireSource };

export const markerImages = {
${rows.join('\n')}
} satisfies Record<string, MarkerImageSet>;

export type MarkerImageName = keyof typeof markerImages;
`,
);
console.log(`Wrote ${MARKERS.length * Object.keys(SCHEMES).length * SCALES.length} PNGs to assets/markers and ${tableFile}`);
