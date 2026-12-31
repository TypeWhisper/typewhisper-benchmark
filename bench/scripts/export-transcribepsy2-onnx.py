# SPDX-License-Identifier: Apache-2.0
# Copyright 2025 Xiaomi Corp. (authors: Fangjun Kuang)
# Copyright 2026 TypeWhisper (changes, listed below)
# Licensed under the Apache License, Version 2.0, not the MIT License of this repository:
# see licenses/Apache-2.0.txt or http://www.apache.org/licenses/LICENSE-2.0

"""Export TranscribePsy2-250M-EU-sub (Tether, Apache 2.0) to int8 ONNX for sherpa-onnx.

Adapted from sherpa-onnx's scripts/nemo/parakeet-tdt-0.6b-v3/export_onnx.py (Apache 2.0, Xiaomi
Corp.). Changes: the checkpoint path and output folder are arguments, the hotword vocabulary is
not written, the metadata names this model, and the joiner stays in float32. The encoder keeps its
depthwise and subsampling convolutions in float32 and quantizes the rest to uint8, the decoder to
int8, as upstream. An int8 joiner breaks this model: greedy decoding then drops and repeats
syllables ("Fuchs springt" becomes "Fs spring"), while the float32 joiner (24 MB) matches NeMo.
Tether publishes no ONNX export, only the NeMo checkpoint and GGUF files for its own runtime.

  uv venv -p 3.12 /tmp/nemo-export && VIRTUAL_ENV=/tmp/nemo-export uv pip install \
      "nemo_toolkit[asr]==2.7.2" onnx==1.18.0 onnxruntime==1.32.0 ml_dtypes==0.7.0
  curl -fL -o TranscribePsy2-250M-EU-sub.nemo \
      https://huggingface.co/qvac/TranscribePsy2-250M-EU-sub/resolve/c3f5ba66eac916473f9ca74b22cacfc292382200/TranscribePsy2-250M-EU-sub.nemo
  /tmp/nemo-export/bin/python bench/scripts/export-transcribepsy2-onnx.py \
      TranscribePsy2-250M-EU-sub.nemo models/sherpa-onnx/transcribepsy2-250m-eu-sub-int8

The checkpoint is first loaded with torch.load(weights_only=True), so a pickle that holds anything
but tensors stops the export before NeMo unpickles it without that restriction.
"""
import os
import shutil
import sys
import tarfile
import tempfile
from pathlib import Path

import nemo.collections.asr as nemo_asr
import onnx
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic

URL = "https://huggingface.co/qvac/TranscribePsy2-250M-EU-sub"


def check_weights_only(nemo_path: Path) -> None:
    with tarfile.open(nemo_path) as archive, tempfile.TemporaryDirectory() as tmp:
        member = next(m for m in archive.getmembers() if m.name.endswith("model_weights.ckpt"))
        archive.extract(member, tmp, filter="data")
        torch.load(Path(tmp) / member.name, map_location="cpu", weights_only=True)


def add_meta_data(filename: Path, meta_data: dict[str, object]) -> None:
    model = onnx.load(filename)
    while len(model.metadata_props):
        model.metadata_props.pop()
    for key, value in meta_data.items():
        meta = model.metadata_props.add()
        meta.key = key
        meta.value = str(value)
    onnx.save(model, filename)


def float32_convs(filename: Path, layers: int) -> list[str]:
    model = onnx.load(filename, load_external_data=False)
    convs = [node.name for node in model.graph.node if node.op_type == "Conv"]
    depthwise = [name for name in convs if "/depthwise_conv/" in name]
    subsampling = [name for name in convs if name.startswith("/pre_encode/")]
    # quantize_dynamic silently ignores unmatched node names.
    if len(depthwise) != layers or len(subsampling) != 5:
        raise ValueError(f"Expected {layers} depthwise and 5 subsampling convolutions, got {len(depthwise)} and {len(subsampling)}")
    return depthwise + subsampling


def write_model(model, cfg) -> dict[str, object]:
    """Write the int8 encoder and decoder, the float32 joiner and tokens.txt to the current folder."""
    with open("tokens.txt", "w", encoding="utf-8") as f:
        for i, s in enumerate(model.joint.vocabulary):
            f.write(f"{s} {i}\n")
        f.write(f"<blk> {i + 1}\n")

    model.encoder.export("encoder.onnx")
    model.decoder.export("decoder.onnx")
    model.joint.export("joiner.onnx")

    normalize_type = cfg.preprocessor.normalize
    meta_data = {
        "vocab_size": model.decoder.vocab_size,
        "normalize_type": "" if normalize_type == "NA" else normalize_type,
        "pred_rnn_layers": model.decoder.pred_rnn_layers,
        "pred_hidden": model.decoder.pred_hidden,
        "subsampling_factor": cfg.encoder.subsampling_factor,
        "model_type": "EncDecRNNTBPEModel",
        "version": "2",
        "model_author": "NeMo",
        # sherpa-onnx 1.12.29 treats a transducer as TDT when its url contains "tdt".
        "url": f"{URL} (parakeet-tdt architecture)",
        "is_tdt": 1,
        "comment": "Only the transducer branch is exported",
        "feat_dim": cfg.preprocessor.features,
    }

    for name in ["encoder", "decoder"]:
        quantize_dynamic(
            model_input=f"./{name}.onnx",
            model_output=f"./{name}.int8.onnx",
            weight_type=QuantType.QUInt8 if name == "encoder" else QuantType.QInt8,
            nodes_to_exclude=float32_convs(Path(f"{name}.onnx"), cfg.encoder.n_layers) if name == "encoder" else [],
        )
    add_meta_data(Path("encoder.int8.onnx"), meta_data)
    for path in Path(".").iterdir():
        if path.name not in {"encoder.int8.onnx", "decoder.int8.onnx", "joiner.onnx", "tokens.txt"}:
            path.unlink()
    return meta_data


@torch.no_grad()
def main() -> None:
    nemo_path, out_dir = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    if out_dir.exists():
        sys.exit(f"{out_dir} exists")
    check_weights_only(nemo_path)
    model = nemo_asr.models.ASRModel.restore_from(restore_path=str(nemo_path), map_location="cpu")
    model.eval()
    cfg = model.cfg
    if cfg.loss.loss_name != "tdt":
        sys.exit(f"not a TDT model: {cfg.loss.loss_name}")

    # The export goes to a fresh staging folder next to out_dir, which a failed run removes again,
    # and becomes out_dir only once every file is written.
    out_dir.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f".{out_dir.name}.staging-", dir=out_dir.parent))
    staging.chmod(0o755)
    previous = Path.cwd()
    os.chdir(staging)
    try:
        meta_data = write_model(model, cfg)
    except BaseException:
        os.chdir(previous)
        shutil.rmtree(staging, ignore_errors=True)
        raise
    os.chdir(previous)
    staging.rename(out_dir)
    print("meta_data", meta_data)
    print(f"=> Done: {out_dir}")


if __name__ == "__main__":
    main()
