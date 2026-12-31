# TypeWhisper STT Benchmark

Speech-to-text models measured for dictation: word errors, punctuation, numbers, speed and price.
The results are at <https://typewhisper.github.io/typewhisper-benchmark/>.

- `bench/`: the runner, the test suites and the measurements on phones
- `bench/community/`: measure your own Windows or Linux computer and submit the result ([README](bench/community/README.md))
- `visualizer/`: the site and the result files ([README](visualizer/README.md))

## License

The code is under the [MIT License](LICENSE).

Our measurements are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). These are the error
rates, scores, times, speeds and memory values in `visualizer/public/data/`, `bench/android/results/`,
`bench/ios/results/`, `bench/community/results/` and `bench/diarization/hypotheses/`. Name "TypeWhisper STT Benchmark" with a link to the
site when you use them.

Neither license covers the work of others:

- **Test recordings and their texts**, including the transcripts of them in the result files, keep the license
  of their source. The description of each suite in `bench/tests/` and the `SOURCE.md` files next to the
  recordings name it.
- **Models** keep the license of their makers. None are in this repository. The site names the license of each
  model.
- **Libraries and tools** that the package managers and scripts download keep their own licenses. The TinyASR
  library and models are pinned to versions under GPL-3.0-or-later (library commit `39021c5`), so programs built
  from `bench/tinyasr-worker` and `bench/android/tinyasr-c` are under it too. Their code here is our own and under
  MIT. TinyASR itself has been under Apache 2.0 since 29 December 2026.
- **Speaker references** in `bench/diarization/references/ami/`: `only-words/` and the UEM files come from
  AMI-diarization-setup (Apache 2.0), `forced-alignment/` from diar-forced-alignment (CC BY 4.0).
- **These files** have a license of their own, also named at their top:

| File | Original | License |
|---|---|---|
| `bench/scripts/export-transcribepsy2-onnx.py` | `export_onnx.py` of sherpa-onnx, Copyright 2025 Xiaomi Corp. | [Apache 2.0](licenses/Apache-2.0.txt) |
| `bench/diarization-windows/Workers/NemotronOnnx/MelFrontend.cs` | Transformers, Copyright 2026 The HuggingFace Inc. team | [Apache 2.0](licenses/Apache-2.0.txt) |
| `bench/diarization-windows/Workers/NemotronOnnx/NemotronStreamingDiarizer.cs` | Transformers, Copyright 2026 The HuggingFace Inc. team | [Apache 2.0](licenses/Apache-2.0.txt) |
| `bench/scripts/export-gigaam-onnx.py` | [Don Yin's export script](https://huggingface.co/DonYin/gigaam-multilingual-v2-onnx), Copyright (c) 2026 Don Yin | [MIT](licenses/MIT-Don-Yin.txt) |
| `bench/scripts/gigaam-onnx-worker.py` | GigaAM plugin of [typewhisper-mac](https://github.com/TypeWhisper/typewhisper-mac) | [GPL-3.0-or-later](licenses/GPL-3.0.txt) |
