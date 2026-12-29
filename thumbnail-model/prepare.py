"""Extract the image encoder and precompute text embeddings for the thumbnail filter."""

import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime
from onnx import utils
from tokenizers import Tokenizer


BLUR_PROMPTS = [
    "a photo of a woman wearing a bikini at the beach or pool",
    "a photo of a woman wearing a swimsuit or swimwear",
    "a photo of a woman wearing lingerie, a bra and panties, or underwear",
    "a photo of a nude woman",
    "a photo of a woman wearing a very low-cut top with visible cleavage",
    "a photo of a woman in a top with a plunging neckline and a bare upper chest",
    "a photo of a woman wearing a revealing outfit or a low-cut dress",
    "a photo of a woman wearing a dress with a deep V neckline or an open back",
    "a photo of a woman wearing a short crop top that exposes her midriff",
    "a photo of a woman wearing workout clothes at the gym",
    "a photo of a woman exercising in a sports bra and leggings",
    "a photo of a woman in yoga pants or tight gym shorts",
    "a photo of a woman wearing athletic clothes, a tracksuit, or activewear",
]

CLEAR_PROMPTS = [
    "a photo of a woman wearing a regular shirt and jeans",
    "a photo of a woman in everyday casual clothing",
    "a photo of a woman in a sweater, blouse, or jacket",
    "a photo of a woman wearing a regular dress or modest formal clothing",
    "a photo of a woman speaking on camera, showing only her face",
    "a photo of a man wearing workout clothes or swimwear",
    "a photo of a man lifting weights or exercising at the gym",
    "a photo of a man in everyday clothing",
    "a photo of people in everyday clothing, including a group or family",
    "a photo of a landscape, city, beach, or nature with no people",
    "a photo of an animal, food, a car, or an everyday object",
    "a screenshot of a video game, a chart, or a computer screen",
    "a thumbnail containing an illustration, text, or a logo with no people",
]


def prepare(model_path, tokenizer_path, output):
    tokenizer = Tokenizer.from_file(str(tokenizer_path))
    tokenizer.enable_padding(pad_id=49407, pad_token="<|endoftext|>")
    tokens = tokenizer.encode_batch(BLUR_PROMPTS + CLEAR_PROMPTS)
    session = onnxruntime.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
    vectors, = session.run(["text_embeds"], {
        "input_ids": np.array([token.ids for token in tokens], dtype=np.int64),
        "attention_mask": np.array([token.attention_mask for token in tokens], dtype=np.int64),
        "pixel_values": np.zeros((1, 3, 224, 224), dtype=np.float32),
    })
    vectors = np.round(vectors.astype(np.float64), 6).tolist()
    output.mkdir(parents=True, exist_ok=True)
    (output / "embeddings.json").write_text(json.dumps({
        "blur": vectors[:len(BLUR_PROMPTS)],
        "clear": vectors[len(BLUR_PROMPTS):],
    }, separators=(",", ":")) + "\n")
    utils.extract_model(str(model_path), str(output / "vision.onnx"), ["pixel_values"], ["image_embeds"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("tokenizer", type=Path)
    args = parser.parse_args()
    prepare(args.model, args.tokenizer, Path(__file__).resolve().parent)
