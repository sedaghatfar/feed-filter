# YouTube thumbnail classifier

- `vision.onnx` and `embeddings.json` come from [TinyCLIP ViT-8M/16 Text-3M](https://huggingface.co/onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX/tree/9463a9c), licensed under MIT. The image encoder and the text embeddings run without a tokenizer or a text encoder at runtime.
- The three `ort*` files are the WASM browser build of [ONNX Runtime Web 1.22.0](https://www.npmjs.com/package/onnxruntime-web/v/1.22.0). See the bundled license and third-party notices.

To regenerate the classifier, run `python3 thumbnail-model/prepare.py path/to/model_quantized.onnx path/to/tokenizer.json` with `numpy`, `onnx`, `onnxruntime`, and `tokenizers` installed. Use the files from the pinned TinyCLIP revision above. The published extension needs only the generated assets and the three runtime files.
