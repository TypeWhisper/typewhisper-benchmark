# /// script
# requires-python = ">=3.10"
# dependencies = [
#   "huggingface_hub",
# ]
# ///
"""Set up KittenML/kitten-asr-medium-enhanced for the mlx-audio provider, under models/kitten/.

Kitten ASR Medium Enhanced is a Qwen3-ASR 1.7B fine-tune that writes emotion, delivery, emphasis, pause
and accent markup into the transcript. Its config renames Qwen3-ASR's model types to kitten_asr*, which
mlx-audio does not know, while the weights keep Qwen3-ASR's original layout (thinker.audio_tower,
thinker.model; the output layer shares the token embedding), which mlx-audio's Qwen3-ASR loads as is.
This script downloads the pinned revision without the int8/int4 builds, links its files into
kitten-asr-medium-enhanced-bf16 and writes a config.json with Qwen3-ASR's model types in place of
Kitten's. The weights, tokenizer and chat template stay unchanged.

Usage: uv run --script bench/scripts/convert-kitten-asr.py [output directory, default models/kitten]
"""
import json
import sys
from pathlib import Path

from huggingface_hub import snapshot_download

REPO = "KittenML/kitten-asr-medium-enhanced"
# Keep in sync with KITTEN_REVISION in src/providers/mlx-audio.ts.
REVISION = "f29a5f182e92c172315e1f306fdf29b2a615c3ce"
OUT = Path(__file__).resolve().parents[2] / "models" / "kitten"

# Kitten's model types and the Qwen3-ASR ones they stand for (Qwen/Qwen3-ASR-1.7B's config.json).
MODEL_TYPES = {
    "kitten_asr": "qwen3_asr",
    "kitten_asr_thinker": "qwen3_asr",
    "kitten_asr_audio_encoder": "qwen3_asr_audio_encoder",
    "kitten_asr_text": "qwen3",
}
ARCHITECTURE = "Qwen3ASRForConditionalGeneration"


def qwen3_asr_config(config: dict) -> dict:
    config = json.loads(json.dumps(config))
    for section in (config, config["thinker_config"], *config["thinker_config"].values()):
        if not isinstance(section, dict):
            continue
        if section.get("model_type") in MODEL_TYPES:
            section["model_type"] = MODEL_TYPES[section["model_type"]]
        if section.get("architectures"):
            section["architectures"] = [ARCHITECTURE]
    return config


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    src = Path(snapshot_download(REPO, revision=REVISION, ignore_patterns=["int4/*", "int8/*"]))
    target = out / "kitten-asr-medium-enhanced-bf16"
    target.mkdir(parents=True, exist_ok=True)
    for f in src.iterdir():
        if not f.is_file() or f.name in ("config.json", ".gitattributes"):
            continue
        link = target / f.name
        link.unlink(missing_ok=True)
        link.symlink_to(f.resolve())
    config = qwen3_asr_config(json.loads((src / "config.json").read_text()))
    (target / "config.json").write_text(json.dumps(config, indent=2))
    print(f"Wrote {target}")


if __name__ == "__main__":
    main()
