# Speed on an Android phone

`npm run android` measures local models on a phone over adb: time until the text is there, load time, memory, CPU load and temperature. Results go to `bench/android/results/<phone model>/`, apart from the Mac speeds in `visualizer/public/data/speed/`. Error rates stay those of the accuracy benchmark; a sample of clips checks that the phone writes the same text.

```bash
cd bench
CRISPASR_LIB=/path/to/libcrispasr_cohere_i8mm.so android/build.sh
npm run android -- --device <adb serial> --sustained-models kirinki-global,cohere-transcribe-2-nano
```

`CRISPASR_LIB` is a shared library with the `cohere_v2.h` functions of CrispASR 0.8.57 for arm64 with i8mm. Without it there is no runner for Cohere Transcribe 2; pass `--models` without the two then.

The models are listed in `src/android/models.ts`. Most are downloaded on first use and checked against their SHA-256. Four have to be there already: Kirinki's `kirinki-global-v1.kbin` (from `portable/kirinki-global-v1.zip` of the model repository, into `models/android/kirinki-global/`), Parakeet v3 and Canary (`scripts/download-sherpa-onnx-models.sh`) and TinyASR (`scripts/download-tinyasr-models.sh`).

## What is measured

Each round measures every model once, starting with another model each time. A model starts once the battery is at 35 °C or below, the CPU at 42 °C or below and Android reports no throttling. The start temperature is in the result.

Per round there are three processes with a cold start, one per clip length (3.3, 10.4 and about 30 s). The model files are dropped from the page cache first, so this is not a cold start after a reboot. The 30 s clip is two LibriSpeech clips joined, because no suite has a natural one of that length.

- `latency.cold`: loading the model plus transcribing the clip.
- `latency.warm`: the clip alone, with the model loaded and warmed up, three times per round.
- `speedFactor`: seconds of audio per second over the clips of `speed-en-v1`, the set of the Mac speeds. One pass per round, median time per clip.
- `emptyClips`: clips of that set without any text. They do not count for the speed, and a model with more than one in ten gets none.
- `coresBusy`: CPU time divided by wall-clock time over the same clips.
- `memory`: `anon` is what the process cannot give back, `rss` also counts mapped model files. The runner polls memory every 20 ms, so the peaks in a run's raw `end` event are estimates and can miss a short maximum. The peaks in `memory` use the highest reading of the run, including those after loading and after each clip.
- `sustained`: the 30 s clip without a pause, last minute against first.
- `text`: word error rate on the phone against the accuracy benchmark's transcripts of the same clips.

`npm run android -- --device <serial> --sample --models <ids>` compares 30 clips each in French, Spanish, Italian, Portuguese, Dutch and Russian, for the languages a model supports. Where the phone writes the same text, the error rate of the accuracy benchmark holds for the phone.

`npm run android -- --device <serial> --accuracy --models <ids>` transcribes the site's core suites (255 English, 155 German and 350 clips in each other language) with models whose text differs from the accuracy benchmark, and adds the word error rates to their reports as `accuracy`. `--languages` picks some of the languages, `--until` ends a run at a given time. Both modes pause while the battery is at 41 °C or above, save after every language, stop within seconds on Ctrl+C, continue where they stopped when started again, and end when the phone's charge falls below 20 %.

The runners are command-line programs under `/data/local/tmp/tw-bench`, which the script removes at the end. While they run, `awake/Awake.java` holds a wake lock, because a phone with its screen off keeps suspending and stops programs that hold none. The phone's settings and installed apps stay as they are. The screen stays off, and some phones allow lower clocks then: each run records what Android allowed (`maxClocksMhz`) next to what the chip can do (`hardwareClocksMhz`).
