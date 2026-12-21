# 文章埋め込みモデルと実行ライブラリ

- Multilingual E5 Small（MIT）。ONNX形式は [Xenova/multilingual-e5-small](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726) の `model_quantized.onnx` を使用しています。分割ファイルをブラウザ内で元の順番に連結して読み込みます。[原モデル](https://huggingface.co/intfloat/multilingual-e5-small)
- Transformers.js 3.8.1（Apache-2.0）。ブラウザ用の同梱版を使用しています。[ソース](https://github.com/huggingface/transformers.js/tree/3.8.1)
- ONNX Runtime Web 1.22.0-dev.20250409-89f8206ba4（MIT）。Transformers.js 3.8.1 に含まれるWebAssemblyを使用しています。[ソース](https://github.com/microsoft/onnxruntime/tree/89f8206ba4)

ライセンスと第三者の告知は `vendor` 内にあります。
