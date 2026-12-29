// Turns a selfie into the drawing's data. Everything here runs in the sender's browser.
import { POINTS, SIZE } from './figure.js';

const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const MODELS = 'https://storage.googleapis.com/mediapipe-models';
let tools;

export function loadTools() {
  tools ??= (async () => {
    const { FilesetResolver, FaceLandmarker, ImageSegmenter } = await import(`${LIB}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${LIB}/wasm`);
    const [face, cutout] = await Promise.all([
      FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 2 }),
      ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: `${MODELS}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`, delegate: 'CPU' }, runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false }),
    ]);
    return { face, cutout };
  })().catch((err) => { tools = null; console.error(err); throw new Error('The drawing tools could not load. Check your internet and try again.'); });
  return tools;
}

const newCanvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

// source: a canvas holding the selfie, or a picture that is already a drawing (painted).
// Returns { points, image, painted }.
export async function buildAvatar(source, painted = false) {
  const { face, cutout } = await loadTools();
  const found = face.detect(source).faceLandmarks;
  if (!found.length) throw new Error('I could not find your face. Face the camera in good light and try again.');
  if (found.length > 1) throw new Error('I can see more than one person. Take the photo alone.');
  const { width: W, height: H } = source;
  const p = found[0].slice(0, POINTS).map(({ x, y, z }) => [x * W, y * H, z * W]);
  const gap = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
  const faceH = gap(10, 152), faceW = gap(234, 454);
  if (faceH < (painted ? 90 : 150)) throw new Error('Move closer to the camera and try again.');
  const turn = gap(1, 234) / (gap(1, 234) + gap(1, 454));
  if (turn < 0.34 || turn > 0.66) throw new Error('Look straight at the camera and try again.');
  if (Math.abs(p[33][1] - p[263][1]) > gap(33, 263) * 0.25) throw new Error('Keep your head straight and try again.');
  if (gap(13, 14) > faceH * 0.035) throw new Error('Close your lips and try again. The drawing opens them when it speaks.');

  // Crop to head and shoulders.
  const top = Math.max(0, p[10][1] - faceH * 0.75), bottom = Math.min(H, p[152][1] + faceH * 0.85);
  const height = bottom - top, width = height * SIZE.w / SIZE.h, x0 = (p[234][0] + p[454][0]) / 2 - width / 2, scale = SIZE.h / height;
  if (faceW > width * 0.85) throw new Error('Move back a little so your shoulders fit, and try again.');
  const crop = newCanvas(SIZE.w, SIZE.h);
  crop.getContext('2d').drawImage(source, -x0 * scale, -top * scale, W * scale, H * scale);

  let mask;
  cutout.segment(crop, (result) => {
    const person = result.confidenceMasks.at(-1), values = person.getAsFloat32Array();
    mask = newCanvas(person.width, person.height);
    const pixels = new ImageData(person.width, person.height);
    values.forEach((v, i) => { pixels.data.fill(v * 255, i * 4, i * 4 + 3); pixels.data[i * 4 + 3] = 255; });
    mask.getContext('2d').putImageData(pixels, 0, 0);
  });
  // A painting is used as it is, so keep more of its detail.
  const zoom = painted ? 1.5 : 1, sheet = newCanvas(SIZE.w * zoom, SIZE.h * 2 * zoom), ctx = sheet.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(zoom, zoom);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, SIZE.w, SIZE.h); ctx.clip();
  if (painted) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SIZE.w, SIZE.h); }
  ctx.drawImage(source, -x0 * scale, -top * scale, W * scale, H * scale);
  ctx.restore();
  // Overlapping copies soften the edge of the cut-out.
  for (const [i, [dx, dy]] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].entries()) {
    ctx.globalAlpha = 1 / (i + 1);
    ctx.drawImage(mask, dx, SIZE.h + dy, SIZE.w, SIZE.h);
  }

  // Letters accept pictures up to 400,000 characters.
  let quality = painted ? 0.82 : 0.86, image;
  do { image = sheet.toDataURL('image/jpeg', quality); quality -= 0.1; } while (image.length > 390000 && quality > 0.2);

  return {
    points: p.flatMap(([x, y, z]) => [(x - x0) * scale, (y - top) * scale, z * scale].map(Math.round)),
    image,
    painted,
  };
}
