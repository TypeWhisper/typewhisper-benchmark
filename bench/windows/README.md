# Speed on a Windows PC

Measures local models on our own Windows PC: speed, wait, loading time and memory. The processor and the graphics card are separate series with separate files (`<model>-cpu.json`, `<model>-cuda.json`) and are never combined. Error rates stay those of the accuracy benchmark; the texts of both are compared.

Anyone can measure a few models on their own computer with [bench/community](../community/README.md). This folder covers more models, needs more preparation and runs unattended.

## What is measured

The plan is the one of the [Android measurement](../android/README.md), and the result files have its format. Every model runs in three rounds, each starting with another model, with three processes per round (one per clip length: 4, 10 and 30 s).

- `speedFactor`: seconds of audio per second over the 20 LibriSpeech clips of `speed-en-v1`, from the median time of each clip. The other ten clips of that set are Common Voice clips, which may not be passed on. Compare it with speeds over the same 20 clips.
- `latency.warm`: the wait for a clip with the model loaded, three times per round.
- `latency.cold`: loading the model plus the clip. The files are read once before, so they are in the system's file cache. This is not a start after a reboot.
- `memory`: `anon` is the private working set of the process with the model, polled every 50 ms; `rss` also counts mapped model files. In the process shared with Node, what Node held before loading is subtracted. `peakGpuMb` is how much the graphics card's used memory grew.
- `text`: the texts against those of the accuracy benchmark, over clips of this repository: 20 English, 30 German and 30 each in the other languages a model supports. Dictation clips are left out where the accuracy benchmark has no result for them.
- `sustained`: a clip of 19.5 s repeated for five minutes, last minute against first. Only for processor models, since the graphics card pauses to cool down.

Everything runs with eight threads, one per physical core, except Qwen3-ASR and Rumble-2-Flash with four, the limit in TypeWhisper. sherpa-onnx runs inside Node. whisper.cpp, CrispASR and audio.cpp run as local servers, so their times contain a request over loopback. whisper.cpp uses the beam search of five that the accuracy benchmark's texts were made with.

`inApp` marks model files TypeWhisper for Windows offers. The app can use another version of the runtime.

## Running it

On the PC, with Node.js 22 or later, Python 3 in `C:\Python314` and this repository's `bench/` folder:

```powershell
cd bench\community; npm ci --ignore-scripts; cd ..\windows
node download.mjs                      # or ids, separated by commas; everything is about 50 GB
powershell -File start-idle.ps1 -Folder <state folder> -End <Unix time>
node measure.mjs --state <state folder> --until <Unix time> --models parakeet-v3-cpu,whisper-base-ggml-cuda --text
```

On the controlling computer, `heartbeat.sh <ssh host> <state folder> <Unix time>` renews the sign of life. The state folder must not contain spaces. Then copy `runs/` over and write the result files:

```bash
cd bench && npx tsx windows/report.ts <copied runs folder>
```

`models.mjs` pins every program and model to a release or revision and a SHA-256. TinyASR releases no Windows program, so `tinyasr-cpu` needs TypeWhisper's own build in `programs/tinyasr/tinyasr-helper.exe`.

## Rules while measuring

- Nobody may be at the computer. Mouse or keyboard input within 60 s or a running game ends the current process at once; measuring goes on after 15 minutes of rest. Windows hides input from other sessions such as SSH, so `idle.py` runs in the session of the person at the computer and writes only the seconds since the last input. When that file is older than 10 s, nothing is measured.
- `start-idle.ps1` needs the task scheduler for this. The task exists for a few seconds, without elevated rights, and is deleted right after the start.
- The run ends at the given time, with a file named `stop` in the state folder, or without a sign of life for 30 minutes.
- `sensor.py` keeps the PC awake while the measurement runs. No setting is changed.
- A process during which other programs used more than 10 % of the processors is measured again, at most three times. This does not apply to the text comparisons, whose times are not used.
- Graphics card: a clip starts below 64 °C, otherwise there is a pause until 56 °C. At 72 °C or above 55 % fan speed the process is ended at once and measured again after cooling. The second time, the model is left out.
