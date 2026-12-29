// The moment a selfie becomes a paper cut-out: the photo lands on a cutting mat, scissors go round the person,
// the spare paper drops away, and paint turns the cut-out into the drawing.
const W = 720, H = 900, FPS = 15; // few pictures a second, for a stop-motion feel
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const part = (s, from, to) => clamp((s - from) / (to - from));
const layer = () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); return [c, c.getContext('2d')]; };

// The outline of the cut-out as evenly spaced points, clockwise from the bottom left.
export function outline(picture) {
  const w = 180, h = 225, small = Object.assign(document.createElement('canvas'), { width: w, height: h }), ctx = small.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(picture, 0, 0, w, h);
  const alpha = ctx.getImageData(0, 0, w, h).data, label = new Int32Array(w * h);
  const full = (x, y) => x >= 0 && y >= 0 && x < w && y < h && alpha[(y * w + x) * 4 + 3] > 127;
  // Keep only the biggest shape, so stray specks are ignored.
  let best = 0, bestSize = 0, start = null;
  for (let i = 0, id = 0; i < w * h; i++) {
    if (label[i] || !full(i % w, Math.floor(i / w))) continue;
    const stack = [i];
    let count = 0;
    label[i] = ++id;
    while (stack.length) {
      const at = stack.pop(), x = at % w, y = Math.floor(at / w);
      count++;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (full(nx, ny) && !label[ny * w + nx]) { label[ny * w + nx] = id; stack.push(ny * w + nx); }
    }
    if (count > bestSize) { bestSize = count; best = id; start = [i % w, Math.floor(i / w)]; }
  }
  if (bestSize < 200) return [];
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && label[y * w + x] === best;
  // Walk round the edge, always looking for the next filled pixel clockwise.
  const around = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], walk = [];
  let [x, y] = start, dir = 0;
  for (let n = 0; n < 4000; n++) {
    walk.push([x, y]);
    let k = 0;
    for (; k < 8; k++) { const d = (dir + 6 + k) % 8; if (inside(x + around[d][0], y + around[d][1])) { dir = d; break; } }
    if (k === 8) break;
    x += around[dir][0]; y += around[dir][1];
    if (n > 2 && x === start[0] && y === start[1]) break;
  }
  const size = walk.length, smooth = walk.map((_, i) => {
    let sx = 0, sy = 0;
    for (let k = -4; k <= 4; k++) { const p = walk[(i + k + size) % size]; sx += p[0]; sy += p[1]; }
    return [(sx / 9 + 0.5) * W / w, (sy / 9 + 0.5) * H / h];
  });
  let first = 0;
  smooth.forEach(([px, py], i) => { if (py - px > smooth[first][1] - smooth[first][0]) first = i; });
  const line = [...smooth.slice(first), ...smooth.slice(0, first + 1)], even = [line[0]];
  let left = 6;
  for (let i = 1; i < line.length; i++) {
    let [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    for (let d = Math.hypot(bx - ax, by - ay); d >= left; d = Math.hypot(bx - ax, by - ay)) { ax += (bx - ax) * left / d; ay += (by - ay) * left / d; even.push([ax, ay]); left = 6; }
    left -= Math.hypot(bx - ax, by - ay);
  }
  return even;
}

function mat(ctx) {
  ctx.fillStyle = '#1f5f5b';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i <= W / 30; i++) { ctx.fillStyle = i % 4 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.17)'; ctx.fillRect(i * 30, 0, 2, H); }
  for (let i = 0; i <= H / 30; i++) { ctx.fillStyle = i % 4 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.17)'; ctx.fillRect(0, i * 30, W, 2); }
}

// Points along +x. The tip of the blades is at 0, 0.
function scissors(ctx, x, y, angle, open) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.translate(-26, 0);
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 7;
  for (const side of [1, -1]) {
    ctx.save();
    ctx.translate(-62, 0);
    ctx.rotate(side * (0.05 + open * 0.3));
    ctx.fillStyle = side > 0 ? '#dfe6ea' : '#f6f9fa';
    ctx.strokeStyle = '#33424c'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-12, side * 8); ctx.lineTo(0, side * -9); ctx.lineTo(94, 0); ctx.lineTo(12, side * 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#c93325'; ctx.lineWidth = 15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, side * 3); ctx.lineTo(-44, side * 13); ctx.stroke();
    ctx.lineWidth = 13;
    ctx.beginPath(); ctx.ellipse(-78, side * 25, 32, 20, side * -0.22, 0, 7); ctx.stroke();
    ctx.restore();
  }
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#33424c';
  ctx.beginPath(); ctx.arc(-62, 0, 6, 0, 7); ctx.fill();
  ctx.restore();
}

// layers: { photo, cutout, drawing } canvases that line up. drawing is a promise of a painted portrait, or of null
// when there is none: then the cut-out itself is the result, and the scene ends without painting. Resolves when the scene ends, or with 'skipped' when it is tapped.
export function playCutting(canvas, { photo, cutout, drawing: coming }) {
  let drawing = null, plain = false;
  Promise.resolve(coming).then((picture) => { drawing = picture || cutout; plain = !picture; }, () => { drawing = cutout; plain = true; });
  const line = outline(cutout);
  if (!line.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'), edge = 34;

  // The photo as a print with a white border.
  const [print, printCtx] = layer();
  printCtx.fillStyle = '#fffdf7';
  printCtx.fillRect(edge - 16, edge - 16, W - 2 * edge + 32, H - 2 * edge + 32);
  printCtx.beginPath(); printCtx.rect(edge, edge, W - 2 * edge, H - 2 * edge); printCtx.clip();
  printCtx.drawImage(photo, 0, 0, W, H);
  // What is left of the print once the person is cut out of it.
  const [rest, restCtx] = layer();
  restCtx.drawImage(print, 0, 0);
  restCtx.globalCompositeOperation = 'destination-out';
  restCtx.drawImage(cutout, 0, 0, W, H);
  // The painted part of the drawing grows stroke by stroke in here.
  const [painted, paintedCtx] = layer();

  const scraps = [[0, 0, W / 2, H * 0.45, -1], [W / 2, 0, W / 2, H * 0.45, 1], [0, H * 0.45, W / 2, H * 0.55, -1], [W / 2, H * 0.45, W / 2, H * 0.55, 1]];
  const CUT = [0.55, 3.2], FALL = [3.25, 4.1], PAINT = [4.2, 5.6], END = 6.1, SETTLE = [4.4, 5];
  const lifted = (picture, up) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.42)'; ctx.shadowBlur = 8 + up * 24; ctx.shadowOffsetY = 4 + up * 18;
    ctx.translate(W / 2, H / 2); ctx.scale(1 + up * 0.035, 1 + up * 0.035); ctx.rotate(up * -0.012); ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(picture, 0, 0, W, H);
    ctx.restore();
  };

  function draw(s, tick) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    mat(ctx);
    const cut = part(s, ...CUT), fall = part(s, ...FALL), paint = part(s, ...PAINT);
    if (fall === 0) {
      const land = ease(part(s, 0, 0.4));
      ctx.save();
      ctx.translate(W / 2, H / 2); ctx.rotate((1 - land) * 0.16); ctx.scale(1.25 - 0.25 * land, 1.25 - 0.25 * land); ctx.translate(-W / 2, -H / 2);
      ctx.globalAlpha = Math.min(1, land * 2);
      ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 14 + 40 * (1 - land); ctx.shadowOffsetY = 6 + 30 * (1 - land);
      ctx.drawImage(print, 0, 0);
      ctx.restore();
      if (cut > 0) {
        const at = Math.min(line.length - 1, Math.round(cut * (line.length - 1)));
        ctx.lineJoin = ctx.lineCap = 'round';
        for (const [colour, width, dy] of [['rgba(0,0,0,.45)', 7, 3], ['#fffdf7', 5, 0]]) {
          ctx.strokeStyle = colour; ctx.lineWidth = width;
          ctx.beginPath();
          for (let i = 0; i <= at; i++) ctx[i ? 'lineTo' : 'moveTo'](line[i][0], line[i][1] + dy);
          ctx.stroke();
        }
        const [x, y] = line[at], back = line[Math.max(0, at - 7)], ahead = line[Math.min(line.length - 1, at + 7)];
        scissors(ctx, x, y, Math.atan2(ahead[1] - back[1], ahead[0] - back[0]), tick % 4 < 2 ? 1 : 0.15);
      }
      return;
    }
    // Spare paper drops off the table.
    if (fall < 1) scraps.forEach(([x, y, w, h, side], i) => {
      const t = clamp(fall * 1.25 - i * 0.07), cx = x + w / 2, cy = y + h / 2;
      ctx.save();
      ctx.globalAlpha = 1 - ease((t - 0.55) / 0.45);
      ctx.translate(cx + side * 190 * t, cy - 60 * Math.sin(t * 2.6) + 620 * t * t); ctx.rotate(side * t * 0.95); ctx.translate(-cx, -cy);
      ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      ctx.drawImage(rest, 0, 0);
      ctx.restore();
    });
    // Still being painted: the cut-out sways gently.
    if (paint === 0 && !drawing) {
      ctx.save(); ctx.translate(W / 2, H); ctx.rotate(Math.sin(tick * 0.35) * 0.012); ctx.translate(-W / 2, -H);
      lifted(cutout, ease(fall * 1.6)); ctx.restore();
      return;
    }
    const up = ease(fall * 1.6) * (1 - ease(plain ? part(s, ...SETTLE) : part(s, PAINT[1], END)));
    if (paint === 0 || plain) return lifted(cutout, up);
    // A wide brush sweeps down over the cut-out.
    paintedCtx.globalCompositeOperation = 'source-over';
    paintedCtx.clearRect(0, 0, W, H);
    paintedCtx.lineCap = paintedCtx.lineJoin = 'round'; paintedCtx.lineWidth = 150;
    const strokes = 9, done = paint * strokes;
    paintedCtx.beginPath();
    paintedCtx.moveTo(-40, 10);
    for (let i = 0; i < done; i++) {
      const t = Math.min(1, done - i), right = i % 2 === 0, from = right ? -40 : W + 40, to = right ? W + 40 : -40;
      paintedCtx.lineTo(from + (to - from) * t, 10 + (i + t) * H / strokes);
    }
    paintedCtx.stroke();
    paintedCtx.globalCompositeOperation = 'source-in';
    if (paint === 1) paintedCtx.globalCompositeOperation = 'copy';
    paintedCtx.drawImage(drawing, 0, 0, W, H);
    lifted(cutout, up);
    ctx.save();
    ctx.translate(W / 2, H / 2); ctx.scale(1 + up * 0.035, 1 + up * 0.035); ctx.rotate(up * -0.012); ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(painted, 0, 0);
    ctx.restore();
  }

  return new Promise((done) => {
    let begun = null, shown = -1, over = false, waited = 0, before = 0;
    const finish = (how) => { if (!over) { over = true; canvas.onclick = null; done(how); } };
    canvas.onclick = () => finish('skipped'); // tap to skip
    const frame = (ms) => {
      if (over) return;
      begun ??= ms;
      // The clock stops just before the painting until the drawing has arrived.
      if (!drawing && (ms - begun) / 1000 - waited > PAINT[0] - 0.05) waited += (ms - before) / 1000;
      before = ms;
      const s = (ms - begun) / 1000 - waited, tick = Math.floor(s * FPS);
      if (s >= (plain ? SETTLE[1] + 0.2 : END) || canvas.offsetParent === null) return finish();
      const beat = Math.floor(ms / 1000 * FPS);
      if (beat !== shown) { shown = beat; try { draw(tick / FPS, drawing ? tick : beat); } catch (err) { console.error(err); return finish(); } }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
