# Speed and memory on an iPhone

`npm run ios` measures local models on an iPhone with the plan and the runner code of the [Android measurement](../android/README.md): loading, time until the text is there for 3, 10 and 30 s, speed over `speed-en-v1`, memory, a run without a pause, and the text of 30 German and 30 English clips. Results go to `bench/ios/results/<iPhone model>/`.

```bash
cd bench
ios/sherpa.sh              # sherpa-onnx and ONNX Runtime as static libraries
TEAM=<development team> ios/build.sh iphoneos
npm run ios -- --device <udid> --power cable --sustained-models tinyasr,kirinki-global-keyboard
```

`TW Speed` (`com.typewhisper.speedbench`) is a small app of its own. Every job is one launch: the app reads `Documents/job.txt`, measures, writes `Documents/out.jsonl` and ends, so each model has a process to itself. It uses neither microphone nor network. The iPhone has to stay unlocked with the app in front; the script removes the app at the end.

The models have to be on this computer: `scripts/download-tinyasr-models.sh`, `scripts/download-kirinki-models.sh`, `scripts/download-fluidaudio-models.sh`, `ios/whisperkit-models.sh`, and the GGUF, ONNX and `kirinki-global-v1.kbin` files as described for Android.

`--keep` leaves the app and its models on the iPhone, so that `--sustained-only` can add the runs without a pause later. Run once without `--keep` at the end to remove the app. `tinyasr-lean-4`, `-2` and `-1` run TinyASR with that many threads and return freed memory to iOS after every clip.

To check the app first, build it with `ios/build.sh iphonesimulator` and run `npm run ios -- --simulator <udid> --launch "<command that opens the app>" --quick`. Speeds from there say nothing about an iPhone.

## Runtimes

- Core ML through FluidAudio (Parakeet, Fluid Speech Pro, Nemotron, Cohere Transcribe 2 Nano), WhisperKit (Whisper) and Kirinki. FluidAudio is at 4f2da07, the revision of the Mac's results; TypeWhisper for iOS can have another version, and so other times.
- CrispASR on the GPU (Metal) for Cohere Transcribe 2 and Nano. The simulator's Metal driver ends the app there, so the simulator runs them on the CPU.
- sherpa-onnx, tinyasr and Kirinki on the CPU with four threads, as on Android.

## Differences to Android

- `anon` is `phys_footprint`, the number iOS ends an app for, and its peak is the kernel's own, so no maximum is missed. `baseMb` is the app before loading a model.
- iOS gives apps no temperatures, only the thermal state (0 nominal, 1 fair, 2 serious, 3 critical). A job starts at 0 or after ten minutes of waiting (`cooledSeconds`).
- `cold` drops the model files from the page cache. For Core ML models the compiled copy iOS keeps for the iPhone stays; `firstLoadMs` is the first use after installing, when iOS makes that copy.
- The app is an ordinary one in front. A keyboard extension has a lower memory limit and shares it with its own interface.
- `memory` counts what the GPU and the Neural Engine use for the app, unlike the Android values. Compare it only between models on the iPhone.
- `power` is how the iPhone charged, noted by hand. iOS tells an app only whether it charges.
