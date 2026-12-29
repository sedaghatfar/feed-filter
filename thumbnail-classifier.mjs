import { env, InferenceSession, Tensor } from "./thumbnail-model/ort.wasm.min.mjs";

const IMAGE_SIZE = 224;
const RGB_MEAN = [0.48145466, 0.4578275, 0.40821073];
const RGB_STD = [0.26862954, 0.26130258, 0.27577711];
const MIN_BLUR_MARGIN = 0.005;
const MAX_CACHED_URLS = 256;
const canvas = new OffscreenCanvas(IMAGE_SIZE, IMAGE_SIZE);
const canvasContext = canvas.getContext("2d", { willReadFrequently: true });
const scoresByUrl = new Map();
let modelPromise;
let inferenceQueue = Promise.resolve();

env.wasm.numThreads = 1;
env.wasm.wasmPaths = new URL("./thumbnail-model/", import.meta.url).href;

function loadModel() {
  modelPromise ??= Promise.all([
    InferenceSession.create(new URL("./thumbnail-model/vision.onnx", import.meta.url).href, {
      executionProviders: ["wasm"]
    }),
    fetch(new URL("./thumbnail-model/embeddings.json", import.meta.url)).then((response) => response.json())
  ]).catch((error) => {
    modelPromise = null;
    throw error;
  });
  return modelPromise;
}

function makeInput(bitmap, centerCrop) {
  canvasContext.fillStyle = "#000";
  canvasContext.fillRect(0, 0, IMAGE_SIZE, IMAGE_SIZE);
  canvasContext.imageSmoothingQuality = "high";
  if (centerCrop) {
    const side = Math.min(bitmap.width, bitmap.height);
    canvasContext.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2,
      side, side, 0, 0, IMAGE_SIZE, IMAGE_SIZE);
  } else {
    // Use the full frame so people at either edge of widescreen thumbnails are included.
    canvasContext.drawImage(bitmap, 0, 0, IMAGE_SIZE, IMAGE_SIZE);
  }
  const { data } = canvasContext.getImageData(0, 0, IMAGE_SIZE, IMAGE_SIZE);
  const area = IMAGE_SIZE * IMAGE_SIZE;
  const planes = new Float32Array(area * 3);
  for (let channel = 0; channel < 3; channel++) {
    for (let pixel = 0; pixel < area; pixel++) {
      planes[channel * area + pixel] = (data[pixel * 4 + channel] / 255 - RGB_MEAN[channel]) / RGB_STD[channel];
    }
  }
  return new Tensor("float32", planes, [1, 3, IMAGE_SIZE, IMAGE_SIZE]);
}

function bestSimilarity(imageEmbedding, textEmbeddings) {
  let best = -Infinity;
  for (const textEmbedding of textEmbeddings) {
    let similarity = 0;
    for (let index = 0; index < imageEmbedding.length; index++) {
      similarity += imageEmbedding[index] * textEmbedding[index];
    }
    best = Math.max(best, similarity);
  }
  return best;
}

async function blurMargin(model, embeddings, bitmap, centerCrop) {
  const input = makeInput(bitmap, centerCrop);
  try {
    const { image_embeds: output } = await model.run({ pixel_values: input });
    try {
      const blur = bestSimilarity(output.data, embeddings.blur);
      const clear = bestSimilarity(output.data, embeddings.clear);
      return blur - clear;
    } finally {
      output.dispose();
    }
  } finally {
    input.dispose();
  }
}

export async function classifyImage(blob) {
  const [model, embeddings] = await loadModel();
  const bitmap = await createImageBitmap(blob);
  try {
    const margin = await blurMargin(model, embeddings, bitmap, false);
    if (margin >= MIN_BLUR_MARGIN) {
      return true;
    }
    // For close decisions, try the model's usual center crop without stretching the picture.
    return margin > -0.02 && bitmap.width !== bitmap.height &&
      await blurMargin(model, embeddings, bitmap, true) >= MIN_BLUR_MARGIN;
  } finally {
    bitmap.close();
  }
}

function classifyUrl(url) {
  if (scoresByUrl.has(url)) {
    return scoresByUrl.get(url);
  }

  const image = fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal: AbortSignal.timeout(6000)
  }).then((response) => {
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) {
      throw new Error("Thumbnail image unavailable.");
    }
    return response.blob();
  }).catch(() => null);

  const task = inferenceQueue.then(async () => {
    const blob = await image;
    if (!blob) {
      throw new Error("Thumbnail image unavailable.");
    }
    return { blur: await classifyImage(blob) };
  }).catch(() => {
    scoresByUrl.delete(url);
    return { error: true };
  });
  inferenceQueue = task;

  if (scoresByUrl.size >= MAX_CACHED_URLS) {
    scoresByUrl.delete(scoresByUrl.keys().next().value);
  }
  scoresByUrl.set(url, task);
  return task;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "feed-filter-score-thumbnail" || sender.id !== chrome.runtime.id || sender.tab) {
    return;
  }
  const url = normalizeYouTubeThumbnailUrl(message.url);
  if (!url) {
    return;
  }
  classifyUrl(url).then(sendResponse);
  return true;
});
