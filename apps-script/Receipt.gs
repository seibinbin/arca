/** Arca v2.6.0 — Pure Apps Script Obsidian Swiss PNG receipt renderer.
 *  Zero external API calls; Montserrat 4-bit grayscale alpha atlases embedded locally. */
const BF_FONT_DATA = {"sm":{"size":18,"asc":18,"desc":5,"b64":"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","g":{" ":[0,0,0,0,0,5],"!":[0,5,14,0,5,5],"\"":[35,7,13,0,5,7],"#":[81,13,13,0,5,13],"$":[166,11,18,0,3,11],"%":[265,15,14,0,5,15],"&":[370,13,14,0,5,13],"'":[461,4,13,0,5,4],"(":[487,6,18,0,4,6],")":[541,6,18,0,4,6],"*":[595,8,14,0,4,7],"+":[651,11,11,0,7,11],",":[712,4,6,0,15,4],"-":[724,7,6,0,12,7],".":[745,4,4,0,15,4],"/":[753,9,18,-1,2,7],"0":[834,12,14,0,5,12],"1":[918,7,13,0,5,7],"2":[964,10,13,0,5,10],"3":[1029,10,14,0,5,10],"4":[1099,13,13,0,5,12],"5":[1184,11,14,0,5,11],"6":[1261,11,14,0,5,11],"7":[1338,11,13,0,5,11],"8":[1410,12,14,0,5,12],"9":[1494,11,14,0,5,11],":":[1571,4,11,0,8,4],";":[1593,4,13,0,8,4],"<":[1619,11,11,0,7,11],"=":[1680,11,10,0,8,11],">":[1735,11,11,0,7,11],"?":[1796,10,14,0,5,10],"@":[1866,19,17,0,5,19],"A":[2028,15,13,-1,5,13],"B":[2126,14,13,0,5,14],"C":[2217,13,14,0,5,13],"D":[2308,15,13,0,5,15],"E":[2406,12,13,0,5,12],"F":[2484,11,13,0,5,11],"G":[2556,14,14,0,5,14],"H":[2654,15,13,0,5,15],"I":[2752,6,13,0,5,6],"J":[2791,10,14,-1,5,9],"K":[2861,14,13,0,5,13],"L":[2952,11,13,0,5,11],"M":[3024,17,13,0,5,17],"N":[3135,15,13,0,5,15],"O":[3233,15,14,0,5,15],"P":[3338,13,13,0,5,13],"Q":[3423,15,16,0,5,15],"R":[3543,13,13,0,5,13],"S":[3628,11,14,0,5,11],"T":[3705,11,13,0,5,11],"U":[3777,14,14,0,5,14],"V":[3875,15,13,-1,5,13],"W":[3973,21,13,0,5,21],"X":[4110,13,13,0,5,12],"Y":[4195,14,13,-1,5,12],"Z":[4286,12,13,0,5,12],"[":[4364,6,18,0,4,6],"\\":[4418,9,18,-1,2,7],"]":[4499,6,18,0,4,6],"^":[4553,11,11,0,7,11],"_":[4614,9,2,0,18,9],"`":[4623,11,14,0,4,11],"a":[4700,11,11,0,8,11],"b":[4761,12,15,0,4,12],"c":[4851,10,11,0,8,10],"d":[4906,12,15,0,4,12],"e":[4996,11,11,0,8,11],"f":[5057,8,14,0,4,7],"g":[5113,12,14,0,8,12],"h":[5197,12,14,0,4,12],"i":[5281,5,14,0,4,5],"j":[5316,7,18,-2,4,5],"k":[5379,12,14,0,4,11],"l":[5463,5,14,0,4,5],"m":[5498,19,10,0,8,19],"n":[5593,12,10,0,8,12],"o":[5653,12,11,0,8,12],"p":[5719,12,14,0,8,12],"q":[5803,12,14,0,8,12],"r":[5887,8,10,0,8,8],"s":[5927,9,11,0,8,9],"t":[5977,8,13,0,6,8],"u":[6029,12,11,0,8,12],"v":[6095,12,10,-1,8,10],"w":[6155,17,10,0,8,17],"x":[6240,11,10,0,8,10],"y":[6295,12,14,-1,8,10],"z":[6379,10,10,0,8,10],"{":[6429,7,18,0,4,7],"|":[6492,5,18,0,4,5],"}":[6537,7,18,0,4,7],"~":[6600,11,8,0,10,11],"·":[6644,5,7,0,11,5],"−":[6662,11,8,0,10,11],"→":[6706,11,9,0,9,11],"✓":[6756,11,13,0,5,11],"–":[6828,9,6,0,12,9],"…":[6855,13,4,0,15,13]}},"md":{"size":24,"asc":24,"desc":7,"b64":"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","g":{" ":[0,0,0,0,0,7],"!":[0,7,18,0,7,7],"\"":[63,10,17,0,7,10],"#":[148,17,17,0,7,17],"$":[293,15,23,0,4,15],"%":[466,21,18,0,7,21],"&":[655,17,19,0,6,17],"'":[817,6,17,0,7,6],"(":[868,9,23,0,6,9],")":[972,9,23,0,6,9],"*":[1076,11,18,0,6,10],"+":[1175,14,14,0,10,14],",":[1273,6,9,0,19,6],"-":[1300,9,9,0,15,9],".":[1341,6,6,0,19,6],"/":[1359,12,24,-1,3,9],"0":[1503,16,19,0,6,16],"1":[1655,9,17,0,7,9],"2":[1732,14,18,0,6,14],"3":[1858,15,18,-1,7,14],"4":[1993,17,17,0,7,17],"5":[2138,14,18,0,7,14],"6":[2264,15,19,0,6,15],"7":[2407,15,17,0,7,15],"8":[2535,16,19,0,6,16],"9":[2687,15,19,0,6,15],":":[2830,6,15,0,10,6],";":[2875,6,18,0,10,6],"<":[2929,14,15,0,9,14],"=":[3034,14,13,0,11,14],">":[3125,14,15,0,9,14],"?":[3230,15,19,-1,6,14],"@":[3373,25,23,0,6,25],"A":[3661,20,17,-1,7,18],"B":[3831,18,17,0,7,18],"C":[3984,17,19,0,6,17],"D":[4146,20,17,0,7,20],"E":[4316,16,17,0,7,16],"F":[4452,15,17,0,7,15],"G":[4580,19,19,0,6,18],"H":[4761,19,17,0,7,19],"I":[4923,8,17,0,7,8],"J":[4991,14,18,-1,7,13],"K":[5117,19,17,0,7,18],"L":[5279,15,17,0,7,14],"M":[5407,23,17,0,7,23],"N":[5603,19,17,0,7,19],"O":[5765,20,19,0,6,20],"P":[5955,18,17,0,7,18],"Q":[6108,21,22,0,6,20],"R":[6339,18,17,0,7,18],"S":[6492,15,19,0,6,15],"T":[6635,15,17,0,7,15],"U":[6763,19,18,0,7,19],"V":[6934,20,17,-1,7,18],"W":[7104,28,17,0,7,28],"X":[7342,18,17,0,7,17],"Y":[7495,18,17,-1,7,16],"Z":[7648,16,17,0,7,16],"[":[7784,9,23,0,6,9],"\\":[7888,13,24,-2,3,9],"]":[8044,9,23,0,6,9],"^":[8148,14,14,0,10,14],"_":[8246,12,3,0,24,12],"`":[8264,14,19,0,5,14],"a":[8397,15,15,0,10,15],"b":[8510,17,19,0,6,17],"c":[8672,14,15,0,10,14],"d":[8777,17,19,0,6,17],"e":[8939,15,15,0,10,15],"f":[9052,11,18,0,6,9],"g":[9151,17,19,0,10,17],"h":[9313,17,18,0,6,17],"i":[9466,7,19,0,5,7],"j":[9533,10,24,-3,5,7],"k":[9653,16,18,0,6,16],"l":[9797,7,18,0,6,7],"m":[9860,25,14,0,10,25],"n":[10035,17,14,0,10,17],"o":[10154,16,15,0,10,16],"p":[10274,17,19,0,10,17],"q":[10436,17,19,0,10,17],"r":[10598,10,14,0,10,10],"s":[10668,13,15,0,10,13],"t":[10766,11,17,0,8,10],"u":[10860,16,14,0,11,16],"v":[10972,16,13,-1,11,14],"w":[11076,23,13,0,11,22],"x":[11226,15,13,0,11,14],"y":[11324,16,18,-1,11,14],"z":[11468,13,13,0,11,13],"{":[11553,10,23,0,6,9],"|":[11668,7,23,0,6,7],"}":[11749,9,23,0,6,9],"~":[11853,14,11,0,13,14],"·":[11930,7,10,0,14,7],"−":[11965,14,10,0,14,14],"→":[12035,14,13,0,11,14],"✓":[12126,14,17,0,7,14],"–":[12245,12,8,0,16,12],"…":[12293,19,6,0,19,19]}},"lg":{"size":48,"asc":47,"desc":13,"b64":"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","g":{"0":[0,33,36,0,12,33],"1":[594,19,34,0,13,19],"2":[917,30,35,-1,12,29],"3":[1442,30,35,-1,13,29],"4":[1967,34,34,0,13,34],"5":[2545,29,35,0,13,29],"6":[3053,31,36,0,12,31],"7":[3611,30,34,0,13,30],"8":[4121,32,36,0,12,32],"9":[4697,31,36,0,12,31],"R":[5255,36,34,0,13,36],"p":[5867,33,37,0,20,33],".":[6478,14,12,0,36,14],",":[6562,14,19,0,36,14],"-":[6695,19,18,0,29,19],"+":[6866,29,29,0,18,29],"−":[7287,29,21,0,26,29]," ":[0,0,0,0,0,14]}}};
const BF_FONT_CACHE_ = {};

function bfGetFont_(name) {
  if (BF_FONT_CACHE_[name]) return BF_FONT_CACHE_[name];
  const meta = BF_FONT_DATA[name];
  const rawSigned = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(meta.b64), 'application/gzip', name + '.gz')).getBytes();
  const raw = new Uint8Array(rawSigned.length);
  for (let i = 0; i < rawSigned.length; i++) raw[i] = rawSigned[i] & 255;
  const out = { size: meta.size, asc: meta.asc, desc: meta.desc, raw: raw, g: meta.g };
  BF_FONT_CACHE_[name] = out;
  return out;
}

function bfHexRgb_(hex) {
  const h = String(hex || '#000000').replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function bfNewCanvas_(w, h, bgHex) {
  const buf = new Uint8Array(w * h * 3);
  const bg = bfHexRgb_(bgHex || '#0C0C0C');
  for (let i = 0; i < buf.length; i += 3) {
    buf[i] = bg[0];
    buf[i + 1] = bg[1];
    buf[i + 2] = bg[2];
  }
  return { w: w, h: h, buf: buf };
}

function bfBlendPx_(cv, x, y, r, g, b, a) {
  if (a <= 0 || x < 0 || y < 0 || x >= cv.w || y >= cv.h) return;
  const idx = (y * cv.w + x) * 3;
  if (a >= 1) {
    cv.buf[idx] = r;
    cv.buf[idx + 1] = g;
    cv.buf[idx + 2] = b;
    return;
  }
  const inv = 1 - a;
  cv.buf[idx] = Math.round(cv.buf[idx] * inv + r * a);
  cv.buf[idx + 1] = Math.round(cv.buf[idx + 1] * inv + g * a);
  cv.buf[idx + 2] = Math.round(cv.buf[idx + 2] * inv + b * a);
}

function bfFillRoundRect_(cv, x, y, w, h, rad, colorHex, alpha) {
  if (w <= 0 || h <= 0) return;
  const c = bfHexRgb_(colorHex);
  const a0 = alpha === undefined ? 1 : alpha;
  const r = Math.min(rad, w / 2, h / 2);
  const x1 = Math.max(0, Math.floor(x));
  const y1 = Math.max(0, Math.floor(y));
  const x2 = Math.min(cv.w - 1, Math.ceil(x + w));
  const y2 = Math.min(cv.h - 1, Math.ceil(y + h));
  const cx1 = x + r, cx2 = x + w - r, cy1 = y + r, cy2 = y + h - r;
  for (let py = y1; py <= y2; py++) {
    const dy = py < cy1 ? cy1 - py : (py > cy2 ? py - cy2 : 0);
    for (let px = x1; px <= x2; px++) {
      const dx = px < cx1 ? cx1 - px : (px > cx2 ? px - cx2 : 0);
      let cov = 1;
      if (dx > 0 && dy > 0) {
        const d = Math.sqrt(dx * dx + dy * dy) - r;
        if (d >= 0.7) continue;
        cov = d <= -0.7 ? 1 : (0.7 - d) / 1.4;
      } else if (px < x || px > x + w - 1 || py < y || py > y + h - 1) {
        continue;
      }
      bfBlendPx_(cv, px, py, c[0], c[1], c[2], cov * a0);
    }
  }
}

function bfStrokeRoundRect_(cv, x, y, w, h, rad, strokeW, colorHex, alpha) {
  if (w <= 0 || h <= 0 || strokeW <= 0) return;
  const c = bfHexRgb_(colorHex);
  const a0 = alpha === undefined ? 1 : alpha;
  const r = Math.min(rad, w / 2, h / 2);
  const x1 = Math.max(0, Math.floor(x - 1));
  const y1 = Math.max(0, Math.floor(y - 1));
  const x2 = Math.min(cv.w - 1, Math.ceil(x + w + 1));
  const y2 = Math.min(cv.h - 1, Math.ceil(y + h + 1));
  const hw = w / 2, hh = h / 2, mcx = x + hw, mcy = y + hh;
  const halfS = strokeW / 2;
  for (let py = y1; py <= y2; py++) {
    const qy = Math.abs(py + 0.5 - mcy) - (hh - r);
    for (let px = x1; px <= x2; px++) {
      const qx = Math.abs(px + 0.5 - mcx) - (hw - r);
      const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
      const dist = Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
      const edge = Math.abs(dist) - halfS;
      if (edge >= 0.7) continue;
      const cov = edge <= -0.7 ? 1 : (0.7 - edge) / 1.4;
      bfBlendPx_(cv, px, py, c[0], c[1], c[2], cov * a0);
    }
  }
}

function bfFillRoundRectGrad_(cv, x, y, w, h, rad, hex1, hex2, alpha) {
  const c1 = bfHexRgb_(hex1), c2 = bfHexRgb_(hex2);
  const a0 = alpha === undefined ? 1 : alpha;
  const r = Math.min(rad, w / 2, h / 2);
  const x1 = Math.max(0, Math.floor(x)), y1 = Math.max(0, Math.floor(y));
  const x2 = Math.min(cv.w - 1, Math.ceil(x + w)), y2 = Math.min(cv.h - 1, Math.ceil(y + h));
  const hw = w / 2, hh = h / 2, mcx = x + hw, mcy = y + hh;
  for (let py = y1; py <= y2; py++) {
    const qy = Math.abs(py + 0.5 - mcy) - (hh - r);
    const ty = Math.max(0, Math.min(1, (py - y) / h));
    for (let px = x1; px <= x2; px++) {
      const qx = Math.abs(px + 0.5 - mcx) - (hw - r);
      const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
      const dist = Math.sqrt(ax * ax + ay * ay) + Math.min(Math.max(qx, qy), 0) - r;
      if (dist >= 0.7) continue;
      const cov = dist <= -0.7 ? 1 : (0.7 - dist) / 1.4;
      const tx = Math.max(0, Math.min(1, (px - x) / w));
      const t = (tx * 0.45 + ty * 0.55);
      const rr = Math.round(c1[0] + (c2[0] - c1[0]) * t);
      const gg = Math.round(c1[1] + (c2[1] - c1[1]) * t);
      const bb = Math.round(c1[2] + (c2[2] - c1[2]) * t);
      bfBlendPx_(cv, px, py, rr, gg, bb, cov * a0);
    }
  }
}

function bfRadialGlow_(cv, cx, cy, rad, colorHex, maxAlpha, clipRect) {
  const c = bfHexRgb_(colorHex);
  const r2 = rad * rad;
  const x1 = Math.max(clipRect ? clipRect.x : 0, Math.floor(cx - rad));
  const y1 = Math.max(clipRect ? clipRect.y : 0, Math.floor(cy - rad));
  const x2 = Math.min(clipRect ? clipRect.x + clipRect.w - 1 : cv.w - 1, Math.ceil(cx + rad));
  const y2 = Math.min(clipRect ? clipRect.y + clipRect.h - 1 : cv.h - 1, Math.ceil(cy + rad));
  const cr = clipRect ? clipRect.r || 0 : 0;
  for (let py = y1; py <= y2; py++) {
    const dy = py + 0.5 - cy;
    for (let px = x1; px <= x2; px++) {
      if (clipRect && cr > 0) {
        const hw = clipRect.w / 2, hh = clipRect.h / 2;
        const qx = Math.abs(px + 0.5 - (clipRect.x + hw)) - (hw - cr);
        const qy = Math.abs(py + 0.5 - (clipRect.y + hh)) - (hh - cr);
        if (qx > 0 && qy > 0 && qx * qx + qy * qy > cr * cr) continue;
      }
      const dx = px + 0.5 - cx;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const t = 1 - Math.sqrt(d2) / rad;
      bfBlendPx_(cv, px, py, c[0], c[1], c[2], t * t * maxAlpha);
    }
  }
}

function bfFillCircle_(cv, cx, cy, rad, colorHex, alpha) {
  const c = bfHexRgb_(colorHex);
  const a0 = alpha === undefined ? 1 : alpha;
  const x1 = Math.max(0, Math.floor(cx - rad - 1));
  const y1 = Math.max(0, Math.floor(cy - rad - 1));
  const x2 = Math.min(cv.w - 1, Math.ceil(cx + rad + 1));
  const y2 = Math.min(cv.h - 1, Math.ceil(cy + rad + 1));
  for (let py = y1; py <= y2; py++) {
    const dy = py + 0.5 - cy;
    for (let px = x1; px <= x2; px++) {
      const dx = px + 0.5 - cx;
      const d = Math.sqrt(dx * dx + dy * dy) - rad;
      if (d >= 0.7) continue;
      const cov = d <= -0.7 ? 1 : (0.7 - d) / 1.4;
      bfBlendPx_(cv, px, py, c[0], c[1], c[2], cov * a0);
    }
  }
}

function bfHLine_(cv, x1, x2, y, colorHex, alpha) {
  const c = bfHexRgb_(colorHex);
  const a0 = alpha === undefined ? 1 : alpha;
  const py = Math.round(y);
  for (let px = Math.max(0, Math.floor(x1)); px <= Math.min(cv.w - 1, Math.ceil(x2)); px++) {
    bfBlendPx_(cv, px, py, c[0], c[1], c[2], a0);
  }
}

/** Draw Solid Vault Dark Indigo badge (matches assets/arca-logo.svg). */
function bfDrawVaultBadge_(cv, x, y, size) {
  const r = size * 0.26;
  bfFillRoundRectGrad_(cv, x, y, size, size, r, '#293154', '#14182B', 1);
  bfRadialGlow_(cv, x + size * 0.25, y + size * 0.15, size * 0.85, '#FFFFFF', 0.14, { x: x, y: y, w: size, h: size, r: r });
  bfStrokeRoundRect_(cv, x, y, size, size, r, 1, '#FFFFFF', 0.12);
  // 2x2 supersampled white vault arch + keyhole cutout on unit 64x64 grid
  const s = 64 / size;
  const x1 = Math.floor(x), y1 = Math.floor(y), x2 = Math.ceil(x + size), y2 = Math.ceil(y + size);
  for (let py = y1; py < y2; py++) {
    for (let px = x1; px < x2; px++) {
      let hits = 0;
      for (let sy = 0; sy < 2; sy++) {
        const uy = (py + 0.25 + sy * 0.5 - y) * s;
        for (let sx = 0; sx < 2; sx++) {
          const ux = (px + 0.25 + sx * 0.5 - x) * s;
          let inArch = false;
          if (uy >= 29 && uy <= 51 && ux >= 16.5 && ux <= 47.5) {
            if (uy <= 47) inArch = true;
            else if (ux >= 20.5 && ux <= 43.5) inArch = true;
            else {
              const cx = ux < 20.5 ? 20.5 : 43.5;
              inArch = ((ux - cx) * (ux - cx) + (uy - 47) * (uy - 47)) <= 16;
            }
          } else if (uy < 29 && uy >= 13.5) {
            const dx = ux - 32, dy = uy - 29;
            inArch = (dx * dx + dy * dy) <= 15.5 * 15.5;
          }
          if (!inArch) continue;
          const kdx = ux - 32, kdy = uy - 29.5;
          if (kdx * kdx + kdy * kdy <= 36) continue;
          if (uy >= 32.5 && uy <= 52) {
            const halfW = 4.2 + ((uy - 32.5) / 19.5) * 2.3;
            if (Math.abs(ux - 32) <= halfW) continue;
          }
          hits++;
        }
      }
      if (hits > 0) bfBlendPx_(cv, px, py, 255, 255, 255, (hits / 4) * 0.96);
    }
  }
}

function bfMeasureText_(text, fontName) {
  const font = bfGetFont_(fontName);
  const str = String(text || '');
  let w = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charAt(i);
    const gl = font.g[ch] || font.g['?'] || font.g[' '];
    w += gl ? gl[5] : Math.round(font.size * 0.45);
  }
  return w;
}

function bfDrawText_(cv, text, x, y, fontName, colorHex, align, alpha) {
  const font = bfGetFont_(fontName);
  const c = bfHexRgb_(colorHex || '#FFFFFF');
  const a0 = alpha === undefined ? 1 : alpha;
  const str = String(text || '');
  let penX = Math.round(x);
  if (align === 'right') penX = Math.round(x - bfMeasureText_(str, fontName));
  else if (align === 'center') penX = Math.round(x - bfMeasureText_(str, fontName) / 2);
  const penY = Math.round(y);
  for (let i = 0; i < str.length; i++) {
    const ch = str.charAt(i);
    const gl = font.g[ch] || font.g['?'] || font.g[' '];
    if (!gl) continue;
    const off = gl[0], gw = gl[1], gh = gl[2], ox = gl[3], oy = gl[4], adv = gl[5];
    if (gw > 0 && gh > 0) {
      let pixIdx = 0;
      for (let gy = 0; gy < gh; gy++) {
        const py = penY + oy + gy;
        for (let gx = 0; gx < gw; gx++) {
          const byte = font.raw[off + (pixIdx >> 1)];
          const nibble = (pixIdx & 1) === 0 ? (byte >> 4) : (byte & 0xF);
          pixIdx++;
          if (nibble > 0) {
            bfBlendPx_(cv, penX + ox + gx, py, c[0], c[1], c[2], (nibble / 15) * a0);
          }
        }
      }
    }
    penX += adv;
  }
}

function bfFitText_(text, fontName, maxW) {
  const s = String(text || '');
  if (bfMeasureText_(s, fontName) <= maxW) return s;
  let out = s;
  while (out.length > 1 && bfMeasureText_(out + '…', fontName) > maxW) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

/* ---- Pure-JS PNG Encoder (using built-in Utilities.gzip) ---- */
const BF_CRC_TABLE_ = (function () {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function bfCrc32_(bytes, start, end) {
  let c = 0xFFFFFFFF;
  for (let i = start; i < end; i++) {
    c = BF_CRC_TABLE_[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function bfAdler32_(bytes) {
  let s1 = 1, s2 = 0;
  const len = bytes.length;
  for (let i = 0; i < len; ) {
    const end = Math.min(i + 4096, len);
    while (i < end) {
      s1 += bytes[i++];
      s2 += s1;
    }
    s1 %= 65521;
    s2 %= 65521;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function bfWriteU32_(arr, pos, val) {
  arr[pos] = (val >>> 24) & 0xFF;
  arr[pos + 1] = (val >>> 16) & 0xFF;
  arr[pos + 2] = (val >>> 8) & 0xFF;
  arr[pos + 3] = val & 0xFF;
}

function bfGzipToZlib_(rawUint8) {
  const signed = new Array(rawUint8.length);
  for (let i = 0; i < rawUint8.length; i++) signed[i] = rawUint8[i] > 127 ? rawUint8[i] - 256 : rawUint8[i];
  const gzSigned = Utilities.gzip(Utilities.newBlob(signed, 'application/octet-stream', 'scan.bin')).getBytes();
  const gz = new Uint8Array(gzSigned.length);
  for (let i = 0; i < gzSigned.length; i++) gz[i] = gzSigned[i] & 255;
  // Parse RFC 1952 header
  const flg = gz[3];
  let pos = 10;
  if (flg & 4) { const xlen = gz[pos] | (gz[pos + 1] << 8); pos += 2 + xlen; }
  if (flg & 8) { while (pos < gz.length && gz[pos++] !== 0) {} }
  if (flg & 16) { while (pos < gz.length && gz[pos++] !== 0) {} }
  if (flg & 2) pos += 2;
  const deflateLen = gz.length - pos - 8;
  const z = new Uint8Array(2 + deflateLen + 4);
  z[0] = 0x78;
  z[1] = 0x9C;
  z.set(gz.subarray(pos, pos + deflateLen), 2);
  bfWriteU32_(z, 2 + deflateLen, bfAdler32_(rawUint8));
  return z;
}

function bfMakeChunk_(typeStr, data) {
  const out = new Uint8Array(12 + data.length);
  bfWriteU32_(out, 0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = typeStr.charCodeAt(i);
  if (data.length) out.set(data, 8);
  bfWriteU32_(out, 8 + data.length, bfCrc32_(out, 4, 8 + data.length));
  return out;
}

function bfEncodePng_(cv, filename) {
  const stride = cv.w * 3 + 1;
  const scan = new Uint8Array(stride * cv.h);
  for (let y = 0; y < cv.h; y++) {
    const src = y * cv.w * 3;
    const dst = y * stride;
    scan[dst] = 0;
    scan.set(cv.buf.subarray(src, src + cv.w * 3), dst + 1);
  }
  const ihdr = new Uint8Array(13);
  bfWriteU32_(ihdr, 0, cv.w);
  bfWriteU32_(ihdr, 4, cv.h);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const zData = bfGzipToZlib_(scan);
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIHDR = bfMakeChunk_('IHDR', ihdr);
  const cIDAT = bfMakeChunk_('IDAT', zData);
  const cIEND = bfMakeChunk_('IEND', new Uint8Array(0));
  const total = sig.length + cIHDR.length + cIDAT.length + cIEND.length;
  const png = new Uint8Array(total);
  let p = 0;
  png.set(sig, p); p += sig.length;
  png.set(cIHDR, p); p += cIHDR.length;
  png.set(cIDAT, p); p += cIDAT.length;
  png.set(cIEND, p);
  const signedOut = new Array(png.length);
  for (let i = 0; i < png.length; i++) signedOut[i] = png[i] > 127 ? png[i] - 256 : png[i];
  return Utilities.newBlob(signedOut, 'image/png', filename || 'arca-receipt.png');
}

function bfReceiptBar_(cv, x, y, w, h, used, max, colorHex) {
  bfFillRoundRect_(cv, x, y, w, h, h / 2, '#26262B', 1);
  if (max <= 0) {
    if (used > 0) bfFillRoundRect_(cv, x, y, w, h, h / 2, '#F87171', 1);
    return;
  }
  if (used <= 0) return;
  if (used <= max) {
    const fw = Math.max(h, Math.round((used / max) * w));
    bfFillRoundRect_(cv, x, y, fw, h, h / 2, colorHex, 1);
    return;
  }
  const baseW = Math.max(h, Math.round((max / used) * w));
  bfFillRoundRect_(cv, x, y, w, h, h / 2, '#F87171', 1);
  bfFillRoundRect_(cv, x, y, baseW, h, h / 2, colorHex, 1);
}

const BF_EN_MONTHS_ = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function bfEnMonthName_(ym) {
  const s = String(ym || '');
  const idx = Number(s.slice(5, 7)) - 1;
  return (BF_EN_MONTHS_[idx] || s) + ' ' + s.slice(0, 4);
}

function bfEnMonthShort_(ym) {
  const idx = Number(String(ym || '').slice(5, 7)) - 1;
  return (BF_EN_MONTHS_[idx] || '').slice(0, 3);
}

function bfEnFundLabel_(name) {
  const n = String(name || '').toLowerCase();
  if (n === 'emergency') return 'Emergency';
  if (n === BF.investFund) return 'Invest Pool';
  return bfCap_(name);
}

function bfDigits_(n) {
  return Math.round(Math.abs(n || 0)).toLocaleString('id-ID');
}

function bfShortRp_(n) {
  const a = Math.abs(n || 0);
  if (a >= 1000000) {
    const m = Math.round(a / 10000) / 100;
    return String(m).replace(/\.0$/, '') + 'M';
  }
  if (a >= 1000) {
    const k = Math.round(a / 100) / 10;
    return String(k).replace(/\.0$/, '') + 'k';
  }
  return String(Math.round(a));
}

function bfDrawLineAA_(cv, x1, y1, x2, y2, thickness, colorHex, alpha) {
  const c = bfHexRgb_(colorHex);
  const a0 = alpha === undefined ? 1 : alpha;
  const half = thickness / 2;
  const minX = Math.max(0, Math.floor(Math.min(x1, x2) - half - 1));
  const maxX = Math.min(cv.w - 1, Math.ceil(Math.max(x1, x2) + half + 1));
  const minY = Math.max(0, Math.floor(Math.min(y1, y2) - half - 1));
  const maxY = Math.min(cv.h - 1, Math.ceil(Math.max(y1, y2) + half + 1));
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      let t = ((px + 0.5 - x1) * dx + (py + 0.5 - y1) * dy) / len2;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const dist = Math.sqrt(Math.pow(px + 0.5 - (x1 + t * dx), 2) + Math.pow(py + 0.5 - (y1 + t * dy), 2)) - half;
      if (dist >= 0.7) continue;
      const cov = dist <= -0.7 ? 1 : (0.7 - dist) / 1.4;
      bfBlendPx_(cv, px, py, c[0], c[1], c[2], cov * a0);
    }
  }
}

function bfDrawCheck_(cv, x, y, colorHex) {
  bfDrawLineAA_(cv, x, y + 6, x + 4, y + 10, 2, colorHex, 1);
  bfDrawLineAA_(cv, x + 4, y + 10, x + 11, y + 2, 2, colorHex, 1);
}

function bfDrawSegBar_(cv, x, y, w, h, segments) {
  bfFillRoundRect_(cv, x, y, w, h, h / 2, '#1D1D22', 1);
  const active = segments.filter(function (s) { return s.value > 0; });
  if (!active.length) return;
  const total = Math.max(active.reduce(function (n, s) { return n + s.value; }, 0), 1);
  const denom = Math.max(segments.reduce(function (n, s) { return n + (s.base || 0); }, 0), total);
  const gap = 3;
  const avail = w - gap * (active.length - 1);
  let curX = x;
  const widths = active.map(function (s) {
    return Math.max(6, Math.round((s.value / denom) * avail));
  });
  const sumW = widths.reduce(function (n, v) { return n + v; }, 0);
  if (sumW > avail && widths.length) {
    const scale = avail / sumW;
    for (let i = 0; i < widths.length; i++) widths[i] = Math.max(4, Math.floor(widths[i] * scale));
  }
  active.forEach(function (s, i) {
    const sw = widths[i];
    if (curX + sw > x + w) return;
    bfFillRoundRect_(cv, curX, y, sw, h, Math.min(h / 2, sw / 2), s.color, 1);
    curX += sw + gap;
  });
}

/** Render Obsidian Swiss single-card Arca closing statement as PNG Blob (English). */
function bfRenderClosingPng_(c, mode) {
  const b = c.b, m = c.month, inc = b.income;
  const isDone = mode === 'done';
  const ratio = bfRatioAt_(c.idx || c.rows, m + '-28');
  const iv = c.iv || bfInvestPlan_(c.idx || c.rows);
  const mi = iv.months[m];
  const heroAmt = isDone ? c.swept : c.sweep;
  const destItems = isDone
    ? c.sweeps.map(function (r) { return { fund: r.fund || 'emergency', amount: r.amount }; })
    : (c.sweep > 0 ? bfDistributeEmergencyOverflow_(c.s.funds, c.sweep) : []);
  const mergedMap = {}, destMerged = [];
  destItems.forEach(function (it) {
    if (!mergedMap[it.fund]) { mergedMap[it.fund] = { fund: it.fund, amount: 0 }; destMerged.push(mergedMap[it.fund]); }
    mergedMap[it.fund].amount += it.amount;
  });

  // Pre-compute budget numbers & notes
  const manualSav = Math.max(0, c.manualContrib !== undefined ? c.manualContrib : (b.netContrib - b.swept));
  const sweepApplied = isDone ? c.swept : c.sweep;
  const shownSav = manualSav + sweepApplied;
  const invUsed = mi ? mi.totalCovered : 0;
  const invPlan = mi ? mi.totalPlan : b.planned[3];
  const invMet = !!(mi && mi.totalPlan > 0 && mi.totalDue === 0);
  const wantsOver = b.wantsDeficit > 0;
  const needsOver = c.needsLeft < 0;

  const notes = [];
  if (wantsOver && !b.wantsForgiven) {
    notes.push({ text: 'Wants deficit ' + bfRp_(b.wantsDeficit) + ' → ' + bfEnMonthShort_(bfNextMonth_(m)), color: '#FDA4AF' });
  } else if (b.wantsCut > 0 && b.wantsForgiven && c.wantsLeft < 0) {
    notes.push({ text: 'Wants deficit cleared', color: '#A1A1AA' });
  }
  if (c.unknown > 0) {
    notes.push({ text: bfRp_(c.unknown) + ' uncategorized', color: '#F5C76A' });
  }
  if (c.cappedByFree && c.investReserve > 0) {
    notes.push({ text: 'Invest reserve ' + bfRp_(c.investReserve), color: '#A1A1AA' });
  }

  // Geometry constants
  const W = 760, CX = 28, CY = 28, CW = W - CX * 2; // 704
  const IX = CX + 30, IW = CW - 60; // 58 .. 702 (644)
  const LX = IX + 22, LR = IX + IW - 22;

  // Pre-layout destination pills (wrapping safely)
  const pillH = 30, pillGapX = 8, pillGapY = 8;
  const pillRows = [];
  let curRow = [], curRowW = 0;
  const pillsData = destMerged.length
    ? destMerged.map(function (it) {
        return {
          text: bfEnFundLabel_(it.fund) + ' · ' + bfRp_(it.amount),
          dot: it.fund === BF.investFund ? '#34D399' : '#6E82E5',
          textColor: '#E4E4E7'
        };
      })
    : [{ text: 'No funds swept', dot: null, textColor: '#71717A' }];
  pillsData.forEach(function (pd) {
    const pw = bfMeasureText_(pd.text, 'sm') + (pd.dot ? 36 : 26);
    if (curRow.length > 0 && curRowW + pillGapX + pw > IW) {
      pillRows.push(curRow);
      curRow = [];
      curRowW = 0;
    }
    curRow.push({ text: pd.text, dot: pd.dot, textColor: pd.textColor, w: pw });
    curRowW += (curRow.length > 1 ? pillGapX : 0) + pw;
  });
  if (curRow.length) pillRows.push(curRow);
  const pillsBlockH = pillRows.length * pillH + Math.max(0, pillRows.length - 1) * pillGapY;

  // Pre-compute vertical layout so card fits tightly
  const headerTop = CY + 24;
  const headerDivY = headerTop + 44 + 18;
  const heroLabelY = headerDivY + 22;
  const numY = heroLabelY + 22;
  const pillsY = numY + 58;
  const segY = pillsY + pillsBlockH + 26;
  const legY = segY + 20;
  const wellY = legY + 36;
  const noteExtra = notes.length ? (10 + 12 + notes.length * 24 - 4) : 0;
  const wellH = 18 + 34 + 12 + (4 * 30 - 6) + noteExtra + 18;
  const footDivY = wellY + wellH + 24;
  const cardH = (footDivY + 78) - CY;
  const H = CY + cardH + 46;

  // 1. Canvas & Single Cohesive Statement Card
  const cv = bfNewCanvas_(W, H, '#09090B');
  bfFillRoundRectGrad_(cv, CX, CY, CW, cardH, 24, '#131317', '#0E0E11', 1);
  bfStrokeRoundRect_(cv, CX, CY, CW, cardH, 24, 1, '#24242B', 1);
  bfHLine_(cv, CX + 24, CX + CW - 24, CY + 1, '#FFFFFF', 0.08);

  // 2. Header
  bfDrawVaultBadge_(cv, IX, headerTop, 44);
  const heading = (isDone ? 'Closing ' : 'Preview ') + bfEnMonthName_(m);
  bfDrawText_(cv, bfFitText_(heading, 'md', 430), IX + 58, headerTop - 1, 'md', '#FAFAFA', 'left');
  bfDrawText_(cv, 'Arca · Ratio ' + ratio.join(' / '), IX + 58, headerTop + 26, 'sm', '#71717A', 'left');

  const badgeText = isDone ? 'Closed' : 'Preview';
  const badgeW = bfMeasureText_(badgeText, 'sm') + 36;
  const badgeX = IX + IW - badgeW;
  const badgeY = headerTop + 7;
  bfFillRoundRect_(cv, badgeX, badgeY, badgeW, 30, 15, isDone ? '#10241D' : '#181C30', 1);
  bfStrokeRoundRect_(cv, badgeX, badgeY, badgeW, 30, 15, 1, isDone ? '#225442' : '#343F6E', 1);
  bfFillCircle_(cv, badgeX + 14, badgeY + 15, 3.5, isDone ? '#34D399' : '#6E82E5', 1);
  bfDrawText_(cv, badgeText, badgeX + 24, badgeY + 4, 'sm', isDone ? '#6EE7B7' : '#A8B6F0', 'left');

  bfHLine_(cv, IX, IX + IW, headerDivY, '#FFFFFF', 0.065);

  // 3. Hero Statement Number
  bfDrawText_(cv, isDone ? 'TOTAL SWEPT' : 'ESTIMATED SWEEP', IX, heroLabelY, 'sm', '#71717A', 'left');
  const rpW = bfMeasureText_('Rp', 'md');
  bfDrawText_(cv, 'Rp', IX, numY + 24, 'md', '#71717A', 'left');
  bfDrawText_(cv, bfDigits_(heroAmt), IX + rpW + 8, numY, 'lg', '#FFFFFF', 'left');

  // Destination pills
  let py = pillsY;
  pillRows.forEach(function (row) {
    let px = IX;
    row.forEach(function (p) {
      bfFillRoundRect_(cv, px, py, p.w, pillH, 15, '#18181D', 1);
      bfStrokeRoundRect_(cv, px, py, p.w, pillH, 15, 1, '#2A2A32', 1);
      if (p.dot) {
        bfFillCircle_(cv, px + 14, py + 15, 3.5, p.dot, 1);
        bfDrawText_(cv, p.text, px + 24, py + 4, 'sm', p.textColor, 'left');
      } else {
        bfDrawText_(cv, p.text, px + 13, py + 4, 'sm', p.textColor, 'left');
      }
      px += p.w + pillGapX;
    });
    py += pillH + pillGapY;
  });

  // 4. Single Segmented Allocation Bar + Legend
  const pctNum = function (v) { return inc > 0 ? Math.round((v / inc) * 100) : 0; };
  const wantsClr = wantsOver ? '#FB7185' : '#71717A';
  const denom = Math.max(inc, b.needs + b.wants + shownSav + invUsed, 1);
  bfDrawSegBar_(cv, IX, segY, IW, 10, [
    { value: b.needs, base: denom / 4, color: '#6E82E5' },
    { value: b.wants, base: denom / 4, color: wantsClr },
    { value: shownSav, base: denom / 4, color: '#E4E4E7' },
    { value: invUsed, base: denom / 4, color: '#52525B' }
  ]);
  const legLeft = [
    { label: 'Needs ' + pctNum(b.needs) + '%', color: '#6E82E5' },
    { label: 'Wants ' + pctNum(b.wants) + '%', color: wantsClr },
    { label: 'Saving ' + pctNum(shownSav) + '%', color: '#E4E4E7' }
  ];
  let lx = IX;
  legLeft.forEach(function (it) {
    bfFillRoundRect_(cv, lx, legY + 7, 8, 8, 2, it.color, 1);
    bfDrawText_(cv, it.label, lx + 14, legY, 'sm', '#71717A', 'left');
    lx += 14 + bfMeasureText_(it.label, 'sm') + 18;
  });
  const invLegText = 'Invest ' + pctNum(invUsed) + '%';
  const invLegW = bfMeasureText_(invLegText, 'sm');
  bfFillRoundRect_(cv, IX + IW - invLegW - 14, legY + 7, 8, 8, 2, '#52525B', 1);
  bfDrawText_(cv, invLegText, IX + IW, legY, 'sm', '#71717A', 'right');

  // 5. Recessed Monochrome Ledger Well
  bfFillRoundRect_(cv, IX, wellY, IW, wellH, 14, '#0B0B0D', 1);
  bfStrokeRoundRect_(cv, IX, wellY, IW, wellH, 14, 1, '#1E1E24', 1);

  let ry = wellY + 18;
  bfDrawText_(cv, 'Income', LX, ry, 'sm', '#A1A1AA', 'left');
  bfDrawText_(cv, bfRp_(inc), LR, ry, 'sm', '#FAFAFA', 'right');
  ry += 30;
  bfHLine_(cv, LX, LR, ry, '#FFFFFF', 0.06);
  ry += 16;

  const drawLedgerRow = function (label, sub, valStr, valClr, maxStr, maxClr) {
    bfDrawText_(cv, label, LX, ry, 'sm', '#8E929B', 'left');
    if (sub) {
      bfDrawText_(cv, sub, LX + bfMeasureText_(label, 'sm') + 6, ry, 'sm', '#52525B', 'left');
    }
    const maxW = maxStr ? bfMeasureText_(maxStr, 'sm') : 0;
    if (maxStr) bfDrawText_(cv, maxStr, LR, ry, 'sm', maxClr || '#52525B', 'right');
    bfDrawText_(cv, valStr, LR - maxW, ry, 'sm', valClr || '#E4E4E7', 'right');
    ry += 30;
  };

  drawLedgerRow('Needs', '', bfRp_(b.needs), needsOver ? '#FDA4AF' : '#E4E4E7', ' / ' + bfRp_(b.planned[0]), '#52525B');
  const wantsSub = b.wantsCut > 0 ? '(cut ' + bfShortRp_(b.wantsCut) + ')' : '';
  drawLedgerRow('Wants', wantsSub, bfRp_(b.wants), wantsOver ? '#FDA4AF' : '#E4E4E7', ' / ' + bfRp_(b.wantsBudget), wantsOver ? '#FB7185' : '#52525B');
  const savSub = manualSav > 0 ? '(manual ' + bfShortRp_(manualSav) + ')' : (sweepApplied > 0 ? '(closing)' : '');
  drawLedgerRow('Saving', savSub, bfRp_(shownSav), '#E4E4E7', ' / ' + bfRp_(b.planned[2]), '#52525B');
  if (invMet) {
    drawLedgerRow('Investment', '', bfRp_(invUsed), '#6EE7B7', '    ', '');
    bfDrawCheck_(cv, LR - 11, ry - 25, '#34D399');
  } else {
    drawLedgerRow('Investment', '', bfRp_(invUsed), '#E4E4E7', ' / ' + bfRp_(invPlan), '#52525B');
  }

  if (notes.length) {
    ry += 4;
    bfHLine_(cv, LX, LR, ry, '#FFFFFF', 0.06);
    ry += 12;
    notes.forEach(function (nt, i) {
      if (i === 0) bfDrawText_(cv, 'Note', LX, ry, 'sm', '#71717A', 'left');
      bfDrawText_(cv, bfFitText_(nt.text, 'sm', IW - 110), LR, ry, 'sm', nt.color, 'right');
      ry += 24;
    });
  }

  // 6. Hairline Footer Strip inside Card
  bfHLine_(cv, IX, IX + IW, footDivY, '#FFFFFF', 0.065);
  const midX = IX + Math.round(IW / 2);
  for (let vy = footDivY + 18; vy <= footDivY + 68; vy++) {
    bfBlendPx_(cv, midX, vy, 255, 255, 255, 0.065);
  }

  const drawFootMetric = function (x, label, amount, suffix) {
    bfDrawText_(cv, label, x, footDivY + 18, 'sm', '#71717A', 'left');
    const preW = bfMeasureText_('Rp', 'sm');
    bfDrawText_(cv, 'Rp', x, footDivY + 47, 'sm', '#71717A', 'left');
    const dStr = bfDigits_(amount);
    bfDrawText_(cv, dStr, x + preW + 4, footDivY + 41, 'md', '#FAFAFA', 'left');
    if (suffix) {
      const sx = x + preW + 4 + bfMeasureText_(dStr, 'md') + 8;
      bfDrawText_(cv, suffix, sx, footDivY + 47, 'sm', '#52525B', 'left');
    }
  };

  drawFootMetric(IX, 'Total cash', c.s.total, '');
  const freeVal = isDone ? c.s.free : Math.max(0, c.s.free - c.sweep);
  const freeSuffix = isDone && c.investReserve > 0 && c.s.free <= c.investReserve ? '(invest)' : '';
  drawFootMetric(midX + 24, isDone ? 'Free cash' : 'Est. free cash', freeVal, freeSuffix);

  // 7. Subtle Outer Caption
  bfDrawText_(cv, 'Arca · Auto-close on day ' + BF.closingDay, W / 2, H - 30, 'sm', '#52525B', 'center');

  return bfEncodePng_(cv, 'arca-closing-' + m + '.png');
}
