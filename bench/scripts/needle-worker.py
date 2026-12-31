# /// script
# requires-python = ">=3.10"
# dependencies = [
#   "cactus-needle==3.2.8",
#   "huggingface_hub",
#   "numpy",
#   "soxr",  # Needle's WAV reader resamples 8 and 48 kHz clips with it
# ]
# ///
"""Persistent worker for Cactus Compute's Whistle speech model on the Needle CPU engine.

Reads one JSON request per line from stdin and answers with one JSON line on stdout:
  -> {"id": 1, "load": "1", "repo": "Cactus-Compute/whistle", "revision": "<sha>"}
  -> {"id": 2, "repo": "...", "revision": "<sha>", "file": "/abs/clip.wav", "language": "de"}
  <- {"id": 2, "text": "...", "durationMs": 12.3}
The weights and the engine download at pinned revisions on first use. Timing excludes decoding
the WAV file. Needle's anonymous usage counts are switched off, so nothing leaves the machine
after the download.
"""
import json
import os
import sys
import time

os.environ["NEEDLE_TELEMETRY"] = "0"

import zipfile  # noqa: E402

import needle  # noqa: E402
from huggingface_hub import hf_hub_download  # noqa: E402
from needle.agent import fetch  # noqa: E402
from needle.agent.whistle import _read_wav  # noqa: E402  (the engine's own WAV reader)

# Needle fetches its engine (libneedle) from the main branch of Cactus-Compute/needle3, which
# dropped the engine wheels on 2026-11-05. This revision has the 3.3.3 wheel cactus-needle 3.2.8
# asks for; it was main from 2026-10-19 on, so the Mac mini's run on 2026-10-30 used this build.
ENGINE_REPO = "Cactus-Compute/needle3"
ENGINE_REVISION = "d6c7d6a2e9655505e0f8e23339356dd1705900eb"
ENGINE_GENERATION = 3

models = {}


def use_pinned_engine():
    """Extract the pinned engine once and point Needle at it (NEEDLE3_LIB_PATH)."""
    version = fetch.engine_version(ENGINE_GENERATION)
    target = os.path.join(os.path.expanduser("~"), ".cache", "cactus-needle", "pinned",
                          f"{version}-{ENGINE_REVISION[:12]}", fetch.lib_name(ENGINE_GENERATION))
    if not os.path.exists(target):
        wheel = hf_hub_download(repo_id=ENGINE_REPO, revision=ENGINE_REVISION,
                                filename=fetch.engine_wheel(version, fetch._platform_tag(), ENGINE_GENERATION))
        stem, suffix = os.path.splitext(fetch.lib_name(ENGINE_GENERATION))
        with zipfile.ZipFile(wheel) as archive:
            data = archive.read(f"needle/{stem}{ENGINE_GENERATION}{suffix}")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target + ".part", "wb") as handle:
            handle.write(data)
        os.replace(target + ".part", target)
    os.environ[fetch.lib_path_env(ENGINE_GENERATION)] = target


def model_for(repo, revision):
    key = (repo, revision)
    if key not in models:
        use_pinned_engine()
        weights = hf_hub_download(repo_id=repo, filename="whistle.cact", revision=revision)
        models[key] = needle.Whistle(weights=weights)
    return models[key]


def handle(req):
    model = model_for(req["repo"], req["revision"])
    if req.get("load"):
        return {"loaded": True}
    # Decode the WAV first, so the timing covers transcription only, like the other workers.
    samples = _read_wav(req["file"])
    start = time.perf_counter()
    out = model.transcribe(samples, language=req.get("language") or None)
    return {"text": out.get("text", ""), "durationMs": (time.perf_counter() - start) * 1000}


print(json.dumps({"ready": True}), flush=True)
for line in sys.stdin:
    if not line.strip():
        continue
    req = {}
    try:
        req = json.loads(line)
        res = handle(req)
    except Exception as e:  # report per-request failures without killing the worker
        res = {"error": f"{type(e).__name__}: {e}"}
    res["id"] = req.get("id") if isinstance(req, dict) else None
    print(json.dumps(res), flush=True)
