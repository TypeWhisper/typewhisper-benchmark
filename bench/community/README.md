# Speed on your computer

Measure how fast local speech models run on your Windows or Linux computer and send the result as a pull request. The site shows it with the mark "Community".

You need [Node.js](https://nodejs.org) 22 or later and Git. The first commands fetch about 30 MB, not the whole repository:

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/TypeWhisper/typewhisper-benchmark
cd typewhisper-benchmark
git sparse-checkout set bench/community bench/audio/samples-librispeech-en
cd bench/community
npm ci --ignore-scripts
npm run measure
```

If PowerShell says that running scripts is disabled, write `npm.cmd` instead of `npm` or use the Command Prompt.

This downloads about 1 GB of models from Hugging Face into `bench/community/models/`, checks their SHA-256 and measures for 10 to 20 minutes. Plug the computer in, close other programs, switch power saving off and do not let it sleep. A round during which other programs used more than 10 % of the processor is measured again; after three such attempts the command stops. It names the programs that use the most, only on the screen and not in the file. `npm run measure -- --quick --models canary-180m-flash` is a short try with one small model.

| `--models` | Download | |
|---|---|---|
| `parakeet-v3` | 670 MB | recommended |
| `canary-180m-flash` | 207 MB | recommended |
| `whisper-base` | 161 MB | recommended |
| `parakeet-ultra` | 630 MB | |
| `whisper-tiny` | 104 MB | |
| `whisper-small` | 375 MB | |

`all` measures all six, `recommended` is the default, and several ids are separated by commas.

## Submitting

The command writes one file to `results/` and sends nothing. Read it first: everything in it becomes public. Then open the link the command prints. It leads to GitHub's page for a new file with the right name: paste the whole content of the file and choose "Propose changes". GitHub makes a fork in your account and guides you to the pull request, which carries your GitHub name. A pull request from a clone of your own fork works too.

**In the file:** processor, cores, memory size, system and version, laptop or desktop, whether it is plugged in, power mode, the date, times, memory use, processor temperature (Linux only) and the texts of our public test recordings.

**Not in it:** computer name, user name, serial numbers, addresses, file paths or recordings of your own.

With the pull request you agree to publish the measurements under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

If the command or the check stops you and you do not see why, [open an issue](https://github.com/TypeWhisper/typewhisper-benchmark/issues/new). On your first pull request here, the check waits until one of us starts it.

## What is measured

Everything runs on the processor with sherpa-onnx, one thread per physical core and at most eight. The clips are the 20 LibriSpeech clips (CC BY 4.0) of the Mac's and the phones' speed set. Its other ten come from Common Voice, whose terms forbid passing them on. Each of three rounds starts every model in a process of its own:

- **Speed**: seconds of audio per second, from the median time of each clip.
- **10 s clip**: the wait for a clip of 10.4 s with the model loaded.
- **After loading**: the same with loading the model first. Its files are usually still in the system's file cache, so this is not a start after a reboot.
- **Memory**: how much the process grows, at its highest point.
- **Heat**: the first model runs for five minutes without a pause. The last minute is compared with the first, and Linux adds the temperature.

Error rates are not taken from submissions. The model files are the same everywhere, so ours hold.

## The check

A pull request with a result may add one new file to `results/` and change nothing else. [The check](../../.github/workflows/community-results.yml) looks at the format, the SHA-256 of the model files, the texts (at most 5 % of the words may differ from ours, 10 % for Whisper Tiny) and whether the times are plausible: rounds within 15 % of each other, other programs below 10 % of the processor, mains power, no virtual machine. It cannot prove that a result is genuine, so a person looks at every pull request too. `npm run check -- results/<file>.json` runs it on your computer.

The site shows a model on a device from three submissions on, with the middle value of each number. Submissions count together when system, processor and number of threads are the same.

Computers we measured ourselves are listed in `own.mjs`. They show at once, marked TypeWhisper, and do not count as submissions. The check refuses a submission that also changes this list.

## Changing it

`kit.mjs` pins the runtime, clips and models. After a change there, raise `KIT` and write our texts again with `npm run measure -- --models all --write-references`. Models have the ids and files of the [Android measurement](../android/README.md), because the site takes the error rates from there.
