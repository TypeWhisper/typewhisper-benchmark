/**
 * Texts that come with the data: notes, languages and prices from src/data, suite names and descriptions
 * from bench/tests. A text without an entry shows in English, so new models need no translation to appear.
 */
import type { Messages } from "../lib/i18n";

export const deData: Messages = {
  // Notes on the models
  "The plugin's model for recordings and files: POST /v1/asr with an M4A upload, the language as a hint, diarize=false and tag_audio_events=false. $0.16 per audio hour.":
    "Das Modell des Plugins für Aufnahmen und Dateien: POST /v1/asr mit einer M4A-Datei, der Sprache als Hinweis, diarize=false und tag_audio_events=false. 0,16 $ pro Stunde Audio.",
  "The plugin's model for live dictation, over the realtime WebSocket: manual turn detection, drafts on, plain text, the language as a hint, 100 ms audio messages at recording pace, audio_done at the end. The latency is the wait after the audio ends. $0.26 per session hour.":
    "Das Modell des Plugins fürs Live-Diktat über den Echtzeit-WebSocket: manuelle Erkennung der Redebeiträge, Entwürfe an, reiner Text, die Sprache als Hinweis, Audionachrichten von 100 ms im Aufnahmetempo, am Ende audio_done. Die Latenz ist die Wartezeit nach dem Ende der Aufnahme. 0,26 $ pro Sitzungsstunde.",
  "Whisper large-v3 encoder with a Gemma 4 26B-A4B decoder. Measured with a community MLX export, prompted with the model card's language hint, which asks for punctuation; the plugin downloads TypeWhisper's 4-bit build.":
    "Encoder von Whisper large-v3 mit einem Decoder aus Gemma 4 26B-A4B. Gemessen mit einem MLX-Export aus der Community und dem Sprachhinweis der Modellkarte, der um Satzzeichen bittet. Das Plugin lädt die 4-Bit-Fassung von TypeWhisper.",
  "Reson8's open weights of the Rumble-2-Flash API model, converted to MLX by bench/scripts/convert-rumble-2-flash.py (renamed weights, quantized decoder, BF16 audio encoder) and run through mlx-audio with the model card's default control tokens. Selectable in the Qwen3 plugin since 1.2.0.":
    "Die offenen Gewichte des API-Modells Rumble-2-Flash von Reson8, mit bench/scripts/convert-rumble-2-flash.py nach MLX umgewandelt (umbenannte Gewichte, quantisierter Decoder, BF16-Audio-Encoder) und über mlx-audio mit den voreingestellten Steuer-Tokens der Modellkarte ausgeführt. Im Qwen3-Plugin ab 1.2.0 auswählbar.",
  "Rumble-2's predecessor on the prerecorded endpoint, for recordings, files and dictations without a live session. Still selectable in the plugin.":
    "Der Vorgänger von Rumble-2 über den Endpunkt für fertige Aufnahmen: für Aufnahmen, Dateien und Diktate ohne Live-Sitzung. Im Plugin weiterhin auswählbar.",
  "Resonant-1's successor on the prerecorded endpoint, for recordings, files and dictations without a live session. The default of the macOS plugin since 1.3.0.":
    "Der Nachfolger von Resonant-1 über den Endpunkt für fertige Aufnahmen: für Aufnahmen, Dateien und Diktate ohne Live-Sitzung. Im macOS-Plugin seit 1.3.0 voreingestellt.",
  "The plugin's live dictation with Rumble-2: one realtime connection, flushed at the end. Clips are streamed faster than real time.":
    "Das Live-Diktat des Plugins mit Rumble-2: eine Echtzeitverbindung, am Ende geleert. Die Clips werden schneller als in Echtzeit übertragen.",
  "The model files of TypeWhisper's Parakeet plugin for Windows, on the CPU.":
    "Die Modelldateien des Parakeet-Plugins von TypeWhisper für Windows, auf der CPU.",
  "The model files of TypeWhisper's Parakeet plugin for Windows, on the CPU. On the Mac, TypeWhisper runs Parakeet through FluidAudio.":
    "Die Modelldateien des Parakeet-Plugins von TypeWhisper für Windows, auf der CPU. Auf dem Mac führt TypeWhisper Parakeet über FluidAudio aus.",
  "FluidVoice's int8 ONNX export on the CPU. TypeWhisper's Parakeet plugin for Windows quantizes the model itself and keeps its convolutions in float.":
    "Der int8-ONNX-Export von FluidVoice auf der CPU. Das Parakeet-Plugin von TypeWhisper für Windows nutzt eine eigene Quantisierung, die die Faltungen in Float belässt.",
  "In the macOS plugin since 1.1.0. Exported from Sber's checkpoint with bench/scripts/export-gigaam-onnx.py, int8 encoder.":
    "Im macOS-Plugin seit 1.1.0. Mit bench/scripts/export-gigaam-onnx.py aus den Gewichten von Sber exportiert, int8-Encoder.",
  "In the macOS plugin since 1.1.0. Gets the suite language. Exported from Sber's checkpoint with bench/scripts/export-gigaam-onnx.py, int8 encoder.":
    "Im macOS-Plugin seit 1.1.0. Bekommt die Sprache der Testreihe. Mit bench/scripts/export-gigaam-onnx.py aus den Gewichten von Sber exportiert, int8-Encoder.",
  "TypeWhisper's Soniox plugin uses v6 now. Soniox retires v5 on 2027-02-01 and then routes it to v6.":
    "Das Soniox-Plugin von TypeWhisper nutzt jetzt v6. Soniox stellt v5 am 01.02.2027 ein und leitet es danach auf v6 um.",
  "fish-audio/transcribe-1 as the OpenRouter plugin called it; no speaker tags. Fish Audio retired it on December 31, 2026, and OpenRouter no longer lists it. It cost $0.36 per audio hour.":
    "fish-audio/transcribe-1, wie das OpenRouter-Plugin es aufgerufen hat, ohne Sprecher-Tags. Fish Audio hat es am 31. Dezember 2026 eingestellt, OpenRouter führt es nicht mehr. Es kostete 0,36 $ pro Stunde Audio.",
  "Reson8's open weights of the Rumble-2-Flash API model, converted to MLX by bench/scripts/convert-rumble-2-flash.py (renamed weights, quantized decoder, BF16 audio encoder) and run through mlx-audio with the model card's default control tokens. TypeWhisper's Qwen3 plugin offers the 8-bit build.":
    "Die offenen Gewichte des API-Modells Rumble-2-Flash von Reson8, mit bench/scripts/convert-rumble-2-flash.py nach MLX umgewandelt (umbenannte Gewichte, quantisierter Decoder, BF16-Audio-Encoder) und über mlx-audio mit den voreingestellten Steuer-Tokens der Modellkarte ausgeführt. Das Qwen3-Plugin von TypeWhisper bietet die 8-Bit-Fassung an.",
  "The older SFSpeechRecognizer API. TypeWhisper's Apple engine uses SpeechAnalyzer, measured as Apple SpeechAnalyzer.":
    "Die ältere API SFSpeechRecognizer. Die Apple-Engine von TypeWhisper nutzt SpeechAnalyzer, hier gemessen als Apple SpeechAnalyzer.",
  "Transcribed like the plugin handles a recording with live preview off.":
    "Transkribiert so, wie das Plugin eine Aufnahme ohne Live-Vorschau verarbeitet.",
  "The plugin's default Live mode from 1.2.0: streams the dictation while it is recorded and takes the final text from the same session. Clips stream at recording pace; the latency is the wait after the audio ends. $0.45 per hour of session time.":
    "Der voreingestellte Live-Modus des Plugins ab 1.2.0: Er überträgt das Diktat während der Aufnahme und nimmt den endgültigen Text aus derselben Sitzung. Die Clips laufen im Aufnahmetempo, die Latenz ist die Wartezeit nach dem Ende der Aufnahme. 0,45 $ pro Stunde Sitzungszeit.",
  "From plugin 1.2.0 the Sync mode ($0.30/h) for dictations and recordings, and in the default Live mode for recordings and files (no speaker labels, up to 20 minutes): one request that returns the transcript. Live dictations stream to the realtime API instead (Universal-3.5 Pro (realtime)).":
    "Ab Plugin 1.2.0 der Sync-Modus (0,30 $/h) für Diktate und Aufnahmen, und im voreingestellten Live-Modus für Aufnahmen und Dateien (ohne Sprecherzuordnung, bis 20 Minuten): eine Anfrage, die das Transkript zurückgibt. Live-Diktate laufen stattdessen über die Echtzeit-API (Universal-3.5 Pro (realtime)).",
  "The plugin's path for dictations and recordings up to 1.1.4. From 1.2.0 the Async mode ($0.21/h), and in the other modes the fallback for speaker labels, recordings over 20 minutes and failed Sync requests. Upload, create, then one poll per second.":
    "Der Weg des Plugins für Diktate und Aufnahmen bis 1.1.4. Ab 1.2.0 der Async-Modus (0,21 $/h), und in den anderen Modi der Ausweichweg für Sprecherzuordnung, Aufnahmen über 20 Minuten und fehlgeschlagene Sync-Anfragen. Hochladen, anlegen, dann jede Sekunde eine Abfrage.",
  "The smaller checkpoint of the Confucius4-R2T2 plugin's model, converted with audio.cpp's own converter and streamed to audio.cpp with the plugin's settings, except for 600 ms instead of 300 ms of silence at the end: with 300 ms it leaves out the last word of most clips.":
    "Die kleinere Variante des Modells aus dem Plugin Confucius4-R2T2, mit dem Konverter von audio.cpp umgewandelt und mit den Einstellungen des Plugins an audio.cpp übertragen, nur mit 600 statt 300 ms Stille am Ende: Mit 300 ms fehlt bei den meisten Clips das letzte Wort.",
  "The plugin's recommended model, streamed to audio.cpp as in the plugin's batch transcription.":
    "Das empfohlene Modell des Plugins, an audio.cpp übertragen wie bei der Transkription ganzer Dateien im Plugin.",
  "English-only Conformer-CTC without casing or punctuation.":
    "Conformer-CTC nur für Englisch, ohne Großschreibung und Satzzeichen.",
  "The 163 MB file the model card describes; same transcripts as the Core ML build.":
    "Die 163-MB-Datei aus der Modellkarte, mit denselben Transkripten wie die Core-ML-Fassung.",
  "Fine-tune of Parakeet TDT 0.6B v3.": "Weitertrainierte Fassung von Parakeet TDT 0.6B v3.",
  "Selectable in the Cohere plugin: the unquantized weights on Cohere's servers, one request per recording with the dictation language and the audio as 16 kHz WAV.":
    "Im Cohere-Plugin auswählbar: die unquantisierten Gewichte auf den Servern von Cohere, eine Anfrage pro Aufnahme mit der Diktatsprache und dem Audio als WAV mit 16 kHz.",
  "Selectable in the Cohere plugin, called like Transcribe 2.":
    "Im Cohere-Plugin auswählbar, aufgerufen wie Transcribe 2.",
  "The Cohere plugin's default model: one request per recording with the dictation language, or auto when none is set, the clean transcript mode and the audio as 16 kHz WAV.":
    "Das Standardmodell des Cohere-Plugins: eine Anfrage pro Aufnahme mit der Diktatsprache oder auto, wenn keine gesetzt ist, dem bereinigten Transkriptmodus und dem Audio als WAV mit 16 kHz.",
  "Selectable in the plugin, run like Transcribe 2.": "Im Plugin auswählbar, läuft wie Transcribe 2.",
  "The plugin's default for new installs: CrispASR's cohere_v2 backend with the clean transcript mode, no VAD, and the dictation language or auto when none is set.":
    "Die Voreinstellung des Plugins bei neuen Installationen: das Backend cohere_v2 von CrispASR mit dem bereinigten Transkriptmodus, ohne VAD, mit der Diktatsprache oder auto, wenn keine gesetzt ist.",
  "Selectable in the plugin, run like Q5_K.": "Im Plugin auswählbar, läuft wie Q5_K.",
  "The default quantization of 03-2026, which the plugin keeps for installs that chose it.":
    "Die voreingestellte Quantisierung von 03-2026, die das Plugin bei Installationen behält, die sie gewählt haben.",
  "Granite 4.1 with punctuated output.": "Granite 4.1 mit Satzzeichen.",
  "Qwen3-ASR 1.7B with a merged robustness LoRA, always on in CrispASR.":
    "Qwen3-ASR 1.7B mit eingerechneter LoRA für Robustheit, in CrispASR immer aktiv.",
  "Parakeet TDT v3 with only the decoder and joint trained on German doctor's letters; the encoder is unchanged.":
    "Parakeet TDT v3, bei dem nur Decoder und Joint auf deutsche Arztbriefe trainiert sind. Der Encoder ist unverändert.",
  "Its ternary encoder is dequantized exactly by CrispASR, so speed is not that of Moondream's packed CPU runtime.":
    "CrispASR rechnet den ternären Encoder exakt zurück, das Tempo entspricht deshalb nicht der gepackten CPU-Laufzeitumgebung von Moondream.",
  "The unchanged base model in the same runtime and quantization as Parakeet DE Med, so the two differ only by the fine-tune.":
    "Das unveränderte Grundmodell in derselben Laufzeitumgebung und Quantisierung wie Parakeet DE Med. Die beiden unterscheiden sich also nur durch das Training.",
  "NVIDIA's largest English Parakeet, cased and punctuated.":
    "NVIDIAs größtes englisches Parakeet, mit Großschreibung und Satzzeichen.",
  "The plugin's model up to 1.2.0 and still selectable in 1.3.0, through the batch API. $0.20 per audio hour.":
    "Das Modell des Plugins bis 1.2.0, in 1.3.0 weiter auswählbar, über die Batch-API. 0,20 $ pro Audiostunde.",
  "Scribe v2's dictations in Auto mode, streamed while recorded (plugin 1.2.0 and later). $0.22 per audio hour.":
    "Diktate mit Scribe v2 im Auto-Modus, während der Aufnahme übertragen (Plugin 1.2.0 und neuer). 0,22 $ pro Audiostunde.",
  "The default model from plugin 1.3.0 for recordings, files and dictations in REST only mode, and the final text of dictations with dictionary terms. $0.20 per audio hour.":
    "Ab Plugin 1.3.0 das Standardmodell für Aufnahmen, Dateien und Diktate im Modus „REST only“ und der endgültige Text bei Diktaten mit Wörterbuchbegriffen. 0,20 $ pro Audiostunde.",
  "Scribe v3 Live with the plugin's Mixed languages option (multilang_mode=true), for dictations that switch languages within a sentence. Off by default.":
    "Scribe v3 Live mit der Plugin-Option für gemischte Sprachen (multilang_mode=true), für Diktate, die innerhalb eines Satzes die Sprache wechseln. Normalerweise aus.",
  "From plugin 1.3.0, Scribe v3's dictations in Auto mode: streamed while recorded, with manual commits, and the final text from the same session. Clips stream at recording pace; the latency is the wait after the audio ends. $0.22 per audio hour.":
    "Ab Plugin 1.3.0 die Diktate mit Scribe v3 im Auto-Modus: während der Aufnahme übertragen, mit manuellen Commits und dem endgültigen Text aus derselben Sitzung. Die Clips laufen im Aufnahmetempo, die Latenz ist die Wartezeit nach dem Ende der Aufnahme. 0,22 $ pro Audiostunde.",
  "POST /v1/asr with the M4A upload of TypeWhisper's cloud plugins, the language as a hint, diarize=false and tag_audio_events=false. $0.06 per audio hour through December 31, 2026, then $0.16.":
    "POST /v1/asr mit dem M4A-Upload der Cloud-Plugins von TypeWhisper, der Sprache als Hinweis, diarize=false und tag_audio_events=false. 0,06 $ pro Audiostunde bis zum 31. Dezember 2026, danach 0,16 $.",
  "The realtime WebSocket as a push-to-talk dictation: manual turn detection, drafts on, plain text, the language as a hint, 100 ms audio messages at recording pace, audio_done at the end. The latency is the wait after the audio ends. $0.12 per session hour through December 31, 2026, then $0.26.":
    "Der Echtzeit-WebSocket wie ein Diktat mit gedrückter Taste: manuelle Steuerung der Redebeiträge, Entwürfe an, reiner Text, die Sprache als Hinweis, Audiopakete von 100 ms im Aufnahmetempo, audio_done am Ende. Die Latenz ist die Wartezeit nach dem Ende der Aufnahme. 0,12 $ pro Sitzungsstunde bis zum 31. Dezember 2026, danach 0,26 $.",
  "Runs with 0.25 s of leading silence and the short8 encoder for clips up to 8 s, as its model card evaluated.":
    "Läuft mit 0,25 s Stille am Anfang und dem Encoder short8 für Clips bis 8 s, wie in der Auswertung der Modellkarte.",
  "FluidInference's Core ML export on the Neural Engine, in clean mode, without word timestamps.":
    "Der Core-ML-Export von FluidInference auf der Neural Engine, im bereinigten Modus, ohne Zeitmarken für Wörter.",
  "Built on Parakeet TDT 0.6B v3 and Parakeet Ultra.":
    "Aufbauend auf Parakeet TDT 0.6B v3 und Parakeet Ultra.",
  "Built on Parakeet TDT 0.6B v3 and Parakeet Ultra. Same Core ML contract as Fluid Speech Mini, so it fits the Parakeet plugin's runtime.":
    "Aufbauend auf Parakeet TDT 0.6B v3 und Parakeet Ultra. Dieselbe Core-ML-Schnittstelle wie Fluid Speech Mini, passt also in die Laufzeitumgebung des Parakeet-Plugins.",
  "Adds 1 s of silence before and after each clip. A probe, not an app setting.":
    "Fügt vor und nach jedem Clip 1 s Stille ein. Ein Versuch, keine Einstellung der App.",
  "Streams while the user speaks; fed in 10 s blocks here, as the plugin does for files.":
    "Überträgt während des Sprechens, hier in Blöcken von 10 s, wie es das Plugin bei Dateien macht.",
  "Offline UnifiedAsrManager, prompted with the suite language. Fits the Parakeet plugin's runtime.":
    "Offline mit UnifiedAsrManager, mit der Sprache der Testreihe als Vorgabe. Passt in die Laufzeitumgebung des Parakeet-Plugins.",
  "Parakeet TDT v3 fine-tuned on 117 h of German medical speech, including MultiMed's training split. Core ML export by hohmannc1. Loads in the Parakeet plugin's runtime, but returns no text for 26 of 203 MultiMed clips; mlx-audio and NeMo do the same with Mediform's weights.":
    "Parakeet TDT v3, weitertrainiert mit 117 h deutscher medizinischer Sprache, darunter der Trainingsteil von MultiMed. Core-ML-Export von hohmannc1. Lädt in der Laufzeitumgebung des Parakeet-Plugins, liefert aber bei 26 von 203 MultiMed-Clips keinen Text. mlx-audio und NeMo verhalten sich mit den Gewichten von Mediform genauso.",
  "A general German fine-tune of Parakeet TDT v3. Core ML export by ValentinWeyer, checked against NeMo. Loads in the Parakeet plugin's runtime.":
    "Eine allgemeine, auf Deutsch weitertrainierte Fassung von Parakeet TDT v3. Core-ML-Export von ValentinWeyer, mit NeMo abgeglichen. Lädt in der Laufzeitumgebung des Parakeet-Plugins.",
  "Parakeet TDT v3 trained further. The Parakeet plugin's default model.":
    "Weitertrainiertes Parakeet TDT v3. Das Standardmodell des Parakeet-Plugins.",
  "Measured in Smart mode, the plugin's default.":
    "Gemessen im Smart-Modus, der Voreinstellung des Plugins.",
  "The same model with language_vector slot 0, so it detects the language itself.":
    "Dasselbe Modell mit language_vector 0, es erkennt die Sprache also selbst.",
  "Gets the suite language. Exported from Sber's checkpoint with bench/scripts/export-gigaam-onnx.py, int8 encoder; proposed for the GigaAM plugin in typewhisper-mac#2052.":
    "Bekommt die Sprache der Testreihe. Mit bench/scripts/export-gigaam-onnx.py aus den Gewichten von Sber exportiert, int8-Encoder. Für das GigaAM-Plugin vorgeschlagen in typewhisper-mac#2052.",
  "The ONNX export (istupakov/gigaam-v3-onnx), feature extractor and greedy decoding of TypeWhisper's GigaAM plugin, run in Python.":
    "Der ONNX-Export (istupakov/gigaam-v3-onnx), die Merkmalsberechnung und die Greedy-Dekodierung des GigaAM-Plugins von TypeWhisper, ausgeführt in Python.",
  "Exported from Sber's checkpoint with bench/scripts/export-gigaam-onnx.py, int8 encoder.":
    "Mit bench/scripts/export-gigaam-onnx.py aus den Gewichten von Sber exportiert, int8-Encoder.",
  "The authors' Core ML bundle and Swift library on the Neural Engine, 15 s windows. Clean mode leaves out filler words and false starts.":
    "Core-ML-Paket und Swift-Bibliothek der Autoren auf der Neural Engine, Fenster von 15 s. Der bereinigte Modus lässt Füllwörter und abgebrochene Satzanfänge weg.",
  "The low-memory profile the authors made for iPhone keyboards: 5 s windows on the CPU only, clean mode.":
    "Das sparsame Profil der Autoren für iPhone-Tastaturen: Fenster von 5 s, nur auf der CPU, bereinigter Modus.",
  "The same weights and settings as clean mode, with the verbatim prompt that keeps filler words.":
    "Dieselben Gewichte und Einstellungen wie im bereinigten Modus, mit dem wörtlichen Prompt, der Füllwörter behält.",
  "Streaming model; the sequential pass is slow on files.":
    "Streaming-Modell. Die Verarbeitung nacheinander ist bei Dateien langsam.",
  "Selectable in the plugin when the Speech resource's model catalog lists it. Sent like a dictation: the language as the only locale, clean style, segment timestamps, no diarization, the audio as 16 kHz FLAC. $0.10 per audio hour.":
    "Im Plugin auswählbar, wenn der Modellkatalog der Speech-Ressource es aufführt. Gesendet wie ein Diktat: die Sprache als einziges Gebietsschema, bereinigter Stil, Zeitmarken für Abschnitte, keine Sprechererkennung, das Audio als FLAC mit 16 kHz. 0,10 $ pro Audiostunde.",
  "The plugin's default model, sent like a dictation: the language as the only locale, clean style, segment timestamps, no diarization, the audio as 16 kHz FLAC. $0.10 per audio hour.":
    "Das Standardmodell des Plugins, gesendet wie ein Diktat: die Sprache als einziges Gebietsschema, bereinigter Stil, Zeitmarken für Abschnitte, keine Sprechererkennung, das Audio als FLAC mit 16 kHz. 0,10 $ pro Audiostunde.",
  "MLX conversion qfuxa/canary-mlx; the suite language is source and target, punctuation on.":
    "Die MLX-Umwandlung qfuxa/canary-mlx. Die Sprache der Testreihe ist Quelle und Ziel, Satzzeichen sind an.",
  "Called like the plugin: no language, built-in prompt. TypeWhisper runs it with mlx-audio-swift; this benchmark uses the Python mlx-audio package with the plugin's settings.":
    "Aufgerufen wie im Plugin: ohne Sprache, mit eingebautem Prompt. TypeWhisper führt es mit mlx-audio-swift aus, dieser Benchmark nutzt das Python-Paket mlx-audio mit den Einstellungen des Plugins.",
  "Prompted for punctuation, as the model card recommends.":
    "Mit dem Prompt für Satzzeichen, wie es die Modellkarte empfiehlt.",
  "Benchmarked with the model card's punctuation prompt. TypeWhisper runs it with mlx-audio-swift; this benchmark uses the Python mlx-audio package with the plugin's settings.":
    "Gemessen mit dem Prompt für Satzzeichen aus der Modellkarte. TypeWhisper führt es mit mlx-audio-swift aus, dieser Benchmark nutzt das Python-Paket mlx-audio mit den Einstellungen des Plugins.",
  "The Granite Speech plugin's default model. TypeWhisper runs it with mlx-audio-swift; this benchmark uses the Python mlx-audio package with the plugin's settings.":
    "Das Standardmodell des Plugins Granite Speech. TypeWhisper führt es mit mlx-audio-swift aus, dieser Benchmark nutzt das Python-Paket mlx-audio mit den Einstellungen des Plugins.",
  "A Qwen3-ASR 1.7B fine-tune that marks emotion, delivery, emphasis, pauses, non-verbal sounds and the accent inline. bench/scripts/convert-kitten-asr.py gives its unchanged BF16 weights Qwen3-ASR's model types for mlx-audio; it runs with the prompt it was fine-tuned with and the suite language, and the markup is stripped as kittenml's plain_text does.":
    "Ein weitertrainiertes Qwen3-ASR 1.7B, das Gefühl, Vortrag, Betonung, Pausen, nichtsprachliche Laute und den Akzent im Text markiert. bench/scripts/convert-kitten-asr.py gibt den unveränderten BF16-Gewichten die Modelltypen von Qwen3-ASR für mlx-audio. Es läuft mit dem Prompt aus dem Training und der Sprache der Testreihe, und die Markierungen werden entfernt wie bei plain_text von kittenml.",
  "The model card's instruction to write numbers in their standard written form, with no language named.":
    "Mit der Anweisung aus der Modellkarte, Zahlen in der üblichen Schreibweise zu schreiben, ohne Angabe einer Sprache.",
  "Community 4-bit MLX export; prompted with the model card's readable-text instruction and the language.":
    "4-Bit-Export für MLX aus der Community, mit der Anweisung aus der Modellkarte für lesbaren Text und der Sprache.",
  "Mediform's own MLX safetensors, run to check the Core ML export. Like the Core ML export and a NeMo rebuild of the same weights, it returns no text for many MultiMed clips and a few dictation clips.":
    "Die MLX-Gewichte von Mediform selbst, gemessen zur Kontrolle des Core-ML-Exports. Wie der Core-ML-Export und ein Nachbau derselben Gewichte in NeMo liefert es bei vielen MultiMed-Clips und einigen Diktaten keinen Text.",
  "A low-bit Parakeet TDT 0.6B v3.": "Ein Parakeet TDT 0.6B v3 mit wenigen Bits pro Gewicht.",
  "TypeWhisper runs it with mlx-audio-swift; this benchmark uses the Python mlx-audio package with the plugin's settings.":
    "TypeWhisper führt es mit mlx-audio-swift aus, dieser Benchmark nutzt das Python-Paket mlx-audio mit den Einstellungen des Plugins.",
  "The Qwen3 plugin's system prompt with all 315 terms of the German Medicine term pack. Measured on the German medical suites only.":
    "Der Systemprompt des Qwen3-Plugins mit allen 315 Begriffen des deutschen Medizin-Begriffspakets. Nur in den deutschen medizinischen Testreihen gemessen.",
  "The system prompt the Qwen3 plugin sends without dictionary terms. Measured on the German medical suites only.":
    "Der Systemprompt, den das Qwen3-Plugin ohne Wörterbuchbegriffe sendet. Nur in den deutschen medizinischen Testreihen gemessen.",
  "A Qwen3-ASR 0.6B fine-tune for better Vietnamese and less invented text on silence, noise and music. Decoded with the model card's repetition penalty of 1.05 and the suite language.":
    "Ein weitertrainiertes Qwen3-ASR 0.6B für besseres Vietnamesisch und weniger erfundenen Text bei Stille, Geräuschen und Musik. Dekodiert mit der Wiederholungsstrafe 1,05 aus der Modellkarte und der Sprache der Testreihe.",
  "Reson8's open weights of the Rumble-2-Flash API model, converted to MLX by bench/scripts/convert-rumble-2-flash.py (renamed weights, quantized decoder, BF16 audio encoder) and run through mlx-audio with the model card's default control tokens. TypeWhisper's Qwen3 plugin runs the 8-bit build from Hugging Face once mlx-audio-swift reads its end tokens from the tokenizer.":
    "Die offenen Gewichte von Reson8 zum API-Modell Rumble-2-Flash, mit bench/scripts/convert-rumble-2-flash.py für MLX umgewandelt (umbenannte Gewichte, quantisierter Decoder, BF16-Audio-Encoder) und mit den voreingestellten Steuerzeichen der Modellkarte in mlx-audio ausgeführt. Das Qwen3-Plugin von TypeWhisper führt die 8-Bit-Fassung von Hugging Face aus, sobald mlx-audio-swift die Endzeichen aus dem Tokenizer liest.",
  "The control tokens followed by the system prompt the Qwen3 plugin sends without dictionary terms. English and German suites, one run.":
    "Die Steuerzeichen, danach der Systemprompt, den das Qwen3-Plugin ohne Wörterbuchbegriffe sendet. Englische und deutsche Testreihen, ein Durchlauf.",
  "Greek/English fine-tune; runs with English as the source language on every suite. TypeWhisper runs it with mlx-audio-swift; this benchmark uses the Python mlx-audio package with the plugin's settings.":
    "Auf Griechisch und Englisch weitertrainiert, läuft in jeder Testreihe mit Englisch als Quellsprache. TypeWhisper führt es mit mlx-audio-swift aus, dieser Benchmark nutzt das Python-Paket mlx-audio mit den Einstellungen des Plugins.",
  "Whisper large-v3 encoder with a Gemma 4 26B-A4B decoder; community MLX export, prompted with the model card's language hint, which asks for punctuation.":
    "Encoder von Whisper large-v3 mit Gemma 4 26B-A4B als Decoder. MLX-Export aus der Community, mit dem Sprachhinweis der Modellkarte, der nach Satzzeichen fragt.",
  "Trained for 480 ms chunked streaming with interleaved wait-k decoding; mlx-audio runs it offline, the whole clip in one pass, as Trelis's GGUF build does in llama.cpp. Clean-mode system prompt from the model card and the suite language.":
    "Trainiert für Streaming in Blöcken von 480 ms mit verschränkter wait-k-Dekodierung. mlx-audio führt es offline aus, den ganzen Clip auf einmal, wie die GGUF-Fassung von Trelis in llama.cpp. Systemprompt für den bereinigten Modus aus der Modellkarte und die Sprache der Testreihe.",
  "Its speaker labels are removed before scoring.": "Die Sprechermarken werden vor der Auswertung entfernt.",
  "Liquid's recommended quantization. TypeWhisper could run it through the OpenAI Compatible plugin and llama-server (#11).":
    "Die von Liquid empfohlene Quantisierung. TypeWhisper könnte es über das Plugin OpenAI Compatible und llama-server ausführen (#11).",
  "Runs on the CPU only.": "Läuft nur auf der CPU.",
  "The same OpenRouter answers with speaker tags and bracketed cues removed.":
    "Dieselben OpenRouter-Antworten ohne Sprechermarken und Hinweise in Klammern.",
  "fish-audio/transcribe-1-pro as the OpenRouter plugin calls it. The model labels speakers and audio events by design, and the plugin inserts the speaker tag and cues as is. $0.36 per audio hour.":
    "fish-audio/transcribe-1-pro, wie es das OpenRouter-Plugin aufruft. Das Modell kennzeichnet von sich aus Sprecher und Geräusche, und das Plugin fügt Sprechermarke und Hinweise unverändert ein. 0,36 $ pro Audiostunde.",
  "fish-audio/transcribe-1 as the OpenRouter plugin calls it; no speaker tags. Deprecated by Fish Audio, retiring on December 31, 2026. $0.36 per audio hour.":
    "fish-audio/transcribe-1, wie es das OpenRouter-Plugin aufruft, ohne Sprechermarken. Von Fish Audio als veraltet markiert, Abschaltung am 31. Dezember 2026. 0,36 $ pro Audiostunde.",
  "The same OpenRouter answers with speaker tags and bracketed cues removed, the plain text a dictation needs.":
    "Dieselben OpenRouter-Antworten ohne Sprechermarken und Hinweise in Klammern, also der reine Text, den ein Diktat braucht.",
  "fish-audio/transcribe-2-pro:free as the OpenRouter plugin calls it. Fish Audio's Pro models label speakers and audio events by design, so the text starts with a speaker tag (<|speaker:0|>) and can hold cues such as [composed]. The plugin inserts it as is. Free on OpenRouter.":
    "fish-audio/transcribe-2-pro:free, wie es das OpenRouter-Plugin aufruft. Die Pro-Modelle von Fish Audio kennzeichnen von sich aus Sprecher und Geräusche. Der Text beginnt deshalb mit einer Sprechermarke (<|speaker:0|>) und kann Hinweise wie [composed] enthalten. Das Plugin fügt ihn unverändert ein. Kostenlos bei OpenRouter.",
  "An omni LLM with audio input, run for free through OpenRouter (nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free): one chat request per clip with the 16 kHz WAV and a transcription instruction, reasoning off. Free-tier results can change.":
    "Ein Omni-LLM mit Audioeingabe, kostenlos über OpenRouter ausgeführt (nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free): eine Chat-Anfrage pro Clip mit dem WAV in 16 kHz und einer Anweisung zum Transkribieren, Reasoning aus. Ergebnisse des kostenlosen Angebots können sich ändern.",
  "The plugin's live dictation path: one realtime connection, flushed at the end. Clips are streamed faster than real time.":
    "Der Weg des Plugins für Live-Diktate: eine Echtzeitverbindung, am Ende abgeschlossen. Die Clips werden schneller als in Echtzeit übertragen.",
  "Reson8's default model on the prerecorded endpoint, the plugin's default for recordings, files and dictations without a live session.":
    "Das Standardmodell von Reson8 am Endpunkt für fertige Aufnahmen, die Voreinstellung des Plugins für Aufnahmen, Dateien und Diktate ohne Live-Sitzung.",
  "Prerecorded only, plain transcripts without word timings; selectable in the plugin since 1.1.0.":
    "Nur für fertige Aufnahmen, einfache Transkripte ohne Zeitmarken für Wörter. Im Plugin seit 1.1.0 auswählbar.",
  "Rumble-2 over the realtime endpoint, as the plugin's live dictation would stream it. Clips are streamed faster than real time.":
    "Rumble-2 über den Echtzeit-Endpunkt, so wie ein Live-Diktat des Plugins es übertragen würde. Die Clips werden schneller als in Echtzeit übertragen.",
  "Resonant-1's successor on every Reson8 endpoint, sent with the Reson8 plugin's query; the plugin does not offer it yet.":
    "Nachfolger von Resonant-1 an allen Endpunkten von Reson8, gesendet mit der Anfrage des Reson8-Plugins. Das Plugin bietet es noch nicht an.",
  "FluidVoice's int8 ONNX export on the CPU, a runtime Windows can use.":
    "Der int8-ONNX-Export von FluidVoice auf der CPU, eine Laufzeitumgebung, die auch Windows nutzen kann.",
  "The model TypeWhisper's GigaAM plugin ships (v3 end-to-end RNN-T); the plugin uses a different ONNX export.":
    "Das Modell, das TypeWhispers GigaAM-Plugin mitbringt (v3 end-to-end RNN-T). Das Plugin nutzt einen anderen ONNX-Export.",
  "Non-streaming zipformer transducer with casing and punctuation, beam search of 4 as the model card runs it. The weights are gated, and commercial use is free only below USD 1M group revenue.":
    "Zipformer-Transducer ohne Streaming, mit Großschreibung und Satzzeichen und Beam Search von 4, wie ihn die Modellkarte ausführt. Die Gewichte sind zugangsbeschränkt, und die kommerzielle Nutzung ist nur unter 1 Mio. USD Konzernumsatz kostenlos.",
  "Streams in 2.56 s chunks; each clip is fed whole, then one chunk of silence more than Kroko's 0.66 s tail, so the last chunk is decoded. Beam search of 4 as in Kroko's runtime.":
    "Überträgt in Blöcken von 2,56 s. Jeder Clip wird ganz übergeben, danach ein Block Stille mehr als der Nachlauf von 0,66 s bei Kroko, damit der letzte Block dekodiert wird. Beam Search von 4 wie in der Laufzeitumgebung von Kroko.",
  "Streams in 1.28 s chunks; each clip is fed whole, then one chunk of silence more than Kroko's 0.66 s tail, so the last chunk is decoded. Beam search of 4 as in Kroko's runtime.":
    "Überträgt in Blöcken von 1,28 s. Jeder Clip wird ganz übergeben, danach ein Block Stille mehr als der Nachlauf von 0,66 s bei Kroko, damit der letzte Block dekodiert wird. Beam Search von 4 wie in der Laufzeitumgebung von Kroko.",
  "TypeWhisper runs Parakeet through FluidAudio; this is the int8 ONNX build on the CPU.":
    "TypeWhisper führt Parakeet mit FluidAudio aus, dies ist die int8-ONNX-Fassung auf der CPU.",
  "Non-streaming zipformer transducer in its FP32 ONNX export, beam search of 4 as the model card runs it. Casing and punctuation come as VoiceA tags, restored as in the model's inference.py.":
    "Zipformer-Transducer ohne Streaming im FP32-ONNX-Export, Beam Search von 4, wie ihn die Modellkarte ausführt. Großschreibung und Satzzeichen kommen als VoiceA-Marken und werden wie in inference.py des Modells wiederhergestellt.",
  "Tether's fine-tune of Parakeet TDT 0.6B v3 in a community int8 ONNX export (verbatim mode, without the clean-mode adapter), greedy decoding on the CPU like the Parakeet v3 build above.":
    "Das von Tether weitertrainierte Parakeet TDT 0.6B v3 in einem int8-ONNX-Export aus der Community (wörtlicher Modus, ohne den Adapter für den bereinigten Modus), Greedy-Dekodierung auf der CPU wie bei der Parakeet-v3-Fassung oben.",
  "Tether's 250M model, distilled from TranscribePsy2-0.6B for eight European languages, in an ONNX export from the NeMo checkpoint (bench/scripts/export-transcribepsy2-onnx.py), verbatim mode, greedy decoding on the CPU.":
    "Das Modell von Tether mit 250M Parametern, aus TranscribePsy2-0.6B für acht europäische Sprachen destilliert, in einem ONNX-Export aus den NeMo-Gewichten (bench/scripts/export-transcribepsy2-onnx.py), wörtlicher Modus, Greedy-Dekodierung auf der CPU.",
  "Zipformer transducer in its full-context int8 ONNX export, beam search of 4 as the model card runs it; the streaming export is not measured. The weights are gated, and commercial use needs a free registration and a \"Powered by VoxNexus\" notice.":
    "Zipformer-Transducer im int8-ONNX-Export mit vollem Kontext, Beam Search von 4, wie ihn die Modellkarte ausführt. Der Streaming-Export ist nicht gemessen. Die Gewichte sind zugangsbeschränkt, und die kommerzielle Nutzung erfordert eine kostenlose Registrierung und den Hinweis „Powered by VoxNexus“.",
  "The Soniox plugin's file transcription fallback. Soniox retires v5 on 2026-12-15 and then routes it to v6.":
    "Der Ausweichweg des Soniox-Plugins über die Dateitranskription. Soniox stellt v5 am 15.12.2026 ein und leitet es danach auf v6 um.",
  "File transcription model of the Soniox plugin once its model list includes v6.":
    "Das Modell des Soniox-Plugins für die Dateitranskription, sobald seine Modellliste v6 enthält.",
  "The Soniox plugin's dictation fallback. Soniox retires v5 on 2026-12-15 and then routes it to v6.":
    "Der Ausweichweg des Soniox-Plugins für Diktate. Soniox stellt v5 am 15.12.2026 ein und leitet es danach auf v6 um.",
  "Dictation model of the Soniox plugin once its model list includes v6 (Automatic picks the newest). Clips are streamed faster than real time over the plugin's WebSocket setup.":
    "Das Modell des Soniox-Plugins für Diktate, sobald seine Modellliste v6 enthält (Automatic wählt das neueste). Die Clips werden über die WebSocket-Einrichtung des Plugins schneller als in Echtzeit übertragen.",
  "The same answers as Homer 1, scored on the verbatim transcript of dictation.done instead of the formatted text, as the plugin's Word for word style uses it.":
    "Dieselben Antworten wie bei Homer 1, ausgewertet nach dem wörtlichen Transkript aus dictation.done statt nach dem formatierten Text, so wie es der Stil „Word for word“ des Plugins nutzt.",
  "Finished audio as TypeWhisper's Speechify plugin sends it: 16 kHz PCM in 4 s frames as fast as the socket takes them, formatting_style formal, input.close, then the text of dictation.done. Homer removes filler words and false starts and formats numbers and lists. $0.45 per audio hour on the Free and Starter plans.":
    "Fertiges Audio, wie es das Speechify-Plugin von TypeWhisper sendet: PCM mit 16 kHz in Paketen von 4 s, so schnell der Socket sie annimmt, formatting_style formal, input.close, danach der Text aus dictation.done. Homer entfernt Füllwörter und abgebrochene Satzanfänge und formatiert Zahlen und Listen. 0,45 $ pro Audiostunde in den Tarifen Free und Starter.",
  "The same model as a live session, fed in 100 ms chunks as fast as it takes them. The text is what the session commits, which it decodes again with full context as the audio arrives.":
    "Dasselbe Modell als Live-Sitzung, in Blöcken von 100 ms, so schnell es sie annimmt. Der Text ist der, den die Sitzung festschreibt. Sie dekodiert ihn mit vollem Kontext neu, während das Audio eintrifft.",
  "The authors' own library with the full-context pass and beam of 4 they recommend for finished recordings, on 4 CPU threads. Each suite language uses its language pack; without a language the library does not run, so the auto-detect suite is left out.":
    "Die Bibliothek der Autoren mit dem Durchgang über den vollen Kontext und Beam 4, wie sie es für fertige Aufnahmen empfehlen, auf 4 CPU-Threads. Jede Sprache einer Testreihe nutzt ihr Sprachpaket. Ohne Sprache läuft die Bibliothek nicht, deshalb fehlt die Testreihe mit automatischer Erkennung.",
  "TypeWhisper runs these Whisper weights through WhisperKit (Core ML). whisper-cli reloads the model for every clip, so speed here is far below the app's.":
    "TypeWhisper führt diese Whisper-Gewichte mit WhisperKit aus (Core ML). whisper-cli lädt das Modell für jeden Clip neu, das Tempo liegt hier deshalb weit unter dem der App.",
  "Streaming model that also tags names, numbers, speakers and events; only the plain transcript is scored. Moonshine Streaming tiny encoder; runs on the CPU (arc_audio fails on MPS). Non-commercial licence.":
    "Streaming-Modell, das auch Namen, Zahlen, Sprecher und Ereignisse markiert. Gewertet wird nur das reine Transkript. Encoder von Moonshine Streaming tiny, läuft auf der CPU (arc_audio scheitert auf MPS). Lizenz ohne kommerzielle Nutzung.",
  "Arc's heads and decoder on NVIDIA's Parakeet-TDT 0.6B v2 encoder; only the plain transcript is scored. Runs on the CPU (arc_audio fails on MPS). Non-commercial licence.":
    "Köpfe und Decoder von Arc auf dem Encoder von NVIDIAs Parakeet-TDT 0.6B v2. Gewertet wird nur das reine Transkript. Läuft auf der CPU (arc_audio scheitert auf MPS). Lizenz ohne kommerzielle Nutzung.",
  "zoom-scribe-en-pro-v2.1, listed as Zoom Scribe V2.1 Pro on Artificial Analysis.":
    "zoom-scribe-en-pro-v2.1, bei Artificial Analysis als Zoom Scribe V2.1 Pro geführt.",
  "Scribe English Pro in the plugin: zoom-scribe-en-pro, Zoom's premium English model. Scribe never picks a Pro model on its own.":
    "Scribe English Pro im Plugin: zoom-scribe-en-pro, das Premium-Modell von Zoom für Englisch. Scribe wählt nie von sich aus ein Pro-Modell.",
  "Live mode as the Zoom Scribe plugin streams a dictation (TypeWhisper/typewhisper-mac#1978): 100 ms PCM16 frames at recording pace, session.close at the end, final text at session.closed. Time is the wait after the audio ends.":
    "Der Live-Modus, in dem das Plugin Zoom Scribe ein Diktat überträgt (TypeWhisper/typewhisper-mac#1978): PCM16-Pakete von 100 ms im Aufnahmetempo, session.close am Ende, endgültiger Text bei session.closed. Die Zeit ist die Wartezeit nach dem Ende der Aufnahme.",
  "zoom-scribe-multilingual with the dictation language set, as the plugin sends recordings, files and dictations without a live preview.":
    "zoom-scribe-multilingual mit gesetzter Diktatsprache, wie das Plugin Aufnahmen, Dateien und Diktate ohne Live-Vorschau sendet.",
  "Scribe Single Language in the plugin: the model Scribe picks for the dictation language when no model is set (zoom-scribe-de for German and so on). Clips sent inline as 48 kbit/s M4A.":
    "Scribe Single Language im Plugin: das Modell, das Scribe für die Diktatsprache wählt, wenn keins gesetzt ist (zoom-scribe-de für Deutsch und so weiter). Die Clips werden direkt als M4A mit 48 kbit/s gesendet.",
  // Languages of the models
  "macOS dictation languages": "Diktiersprachen von macOS",
  "SpeechTranscriber locales; no Russian, no auto-detect":
    "Sprachen von SpeechTranscriber, kein Russisch, keine automatische Erkennung",
  "18 languages, no Russian": "18 Sprachen, kein Russisch",
  "32 languages on the Sync API": "32 Sprachen in der Sync-API",
  "18 languages, no Russian (the async API runs Russian on Universal-2)":
    "18 Sprachen, kein Russisch (die Async-API verarbeitet Russisch mit Universal-2)",
  "30 languages (a Qwen3-ASR 0.6B streaming fine-tune), tuned for Chinese and English":
    "30 Sprachen (ein für Streaming weitertrainiertes Qwen3-ASR 0.6B), optimiert für Chinesisch und Englisch",
  "30 languages (a Qwen3-ASR 1.7B streaming fine-tune), tuned for Chinese and English":
    "30 Sprachen (ein für Streaming weitertrainiertes Qwen3-ASR 1.7B), optimiert für Chinesisch und Englisch",
  "14 languages, no Russian, no auto-detect": "14 Sprachen, kein Russisch, keine automatische Erkennung",
  "14 languages, no Russian, auto-detect": "14 Sprachen, kein Russisch, automatische Erkennung",
  "31 languages": "31 Sprachen",
  "A general multilingual model with audio input": "Ein allgemeines mehrsprachiges Modell mit Audioeingabe",
  "English, German, French, Spanish, Portuguese": "Englisch, Deutsch, Französisch, Spanisch, Portugiesisch",
  "German, French, Italian, Portuguese, Spanish, Russian and more; English not listed":
    "Deutsch, Französisch, Italienisch, Portugiesisch, Spanisch, Russisch und weitere, Englisch nicht genannt",
  "Qwen3-ASR's languages; tuned for noisy and degraded speech":
    "Die Sprachen von Qwen3-ASR, optimiert für laute und gestörte Sprache",
  "German (medical)": "Deutsch (medizinisch)",
  "25 European languages": "25 europäische Sprachen",
  "8 languages incl. English and German; no Russian":
    "8 Sprachen, darunter Englisch und Deutsch, kein Russisch",
  "90+ languages": "Über 90 Sprachen",
  "39 recommended languages": "39 empfohlene Sprachen",
  "29 labeled languages": "29 gekennzeichnete Sprachen",
  "28 languages": "28 Sprachen",
  "Up to 93 languages": "Bis zu 93 Sprachen",
  "88 languages": "88 Sprachen",
  "21 languages, Russian, English, German, French, Spanish, Italian, Dutch, Polish, Portuguese and CIS languages among them":
    "21 Sprachen, darunter Russisch, Englisch, Deutsch, Französisch, Spanisch, Italienisch, Niederländisch, Polnisch, Portugiesisch und Sprachen der GUS-Staaten",
  "Russian, English": "Russisch, Englisch",
  "About 100 languages": "Etwa 100 Sprachen",
  "12 languages, no Dutch or Russian, auto-detect":
    "12 Sprachen, kein Niederländisch oder Russisch, automatische Erkennung",
  "English, French": "Englisch, Französisch",
  "65 languages with auto-detect": "65 Sprachen mit automatischer Erkennung",
  "60 languages with auto-detect": "60 Sprachen mit automatischer Erkennung",
  "English, French, German, Spanish, Portuguese, Italian, Japanese":
    "Englisch, Französisch, Deutsch, Spanisch, Portugiesisch, Italienisch, Japanisch",
  "English best; also Spanish, German, Italian, French and Russian":
    "Englisch am besten, auch Spanisch, Deutsch, Italienisch, Französisch und Russisch",
  "40 languages": "40 Sprachen",
  "Multilingual": "Mehrsprachig",
  "30 languages (a Qwen3-ASR 0.6B fine-tune), tuned for Vietnamese":
    "30 Sprachen (ein weitertrainiertes Qwen3-ASR 0.6B), optimiert für Vietnamesisch",
  "45 languages": "45 Sprachen",
  "English, Greek": "Englisch, Griechisch",
  "English, French, German, Spanish, Italian, Portuguese, Dutch":
    "Englisch, Französisch, Deutsch, Spanisch, Italienisch, Portugiesisch, Niederländisch",
  "20 languages, among them all suite languages": "20 Sprachen, darunter alle Sprachen der Testreihen",
  "10 languages incl. English, German, Russian": "10 Sprachen, darunter Englisch, Deutsch, Russisch",
  "19 speech languages, no Russian": "19 gesprochene Sprachen, kein Russisch",
  "English, German, French, Spanish, Italian, Dutch, Polish":
    "Englisch, Deutsch, Französisch, Spanisch, Italienisch, Niederländisch, Polnisch",
  "Language detected automatically": "Sprache wird automatisch erkannt",
  "English only": "Nur Englisch",
  "10 languages, no Russian": "10 Sprachen, kein Russisch",
  "40+ languages": "Über 40 Sprachen",
  "About 60 languages": "Etwa 60 Sprachen",
  "English, German, Spanish, French": "Englisch, Deutsch, Spanisch, Französisch",
  "One model each for German, English, Spanish, French, Italian, Dutch, Portuguese, Hebrew, Swedish, Turkish":
    "Je ein Modell für Deutsch, Englisch, Spanisch, Französisch, Italienisch, Niederländisch, Portugiesisch, Hebräisch, Schwedisch, Türkisch",
  "8 European languages (those of Multilingual LibriSpeech, no Russian)":
    "8 europäische Sprachen (die von Multilingual LibriSpeech, kein Russisch)",
  "60+ languages in one model": "Über 60 Sprachen in einem Modell",
  "75 languages in 38 language packs": "75 Sprachen in 38 Sprachpaketen",
  "10 languages, no Dutch or Russian": "10 Sprachen, kein Niederländisch oder Russisch",
  "One zoom-scribe-<language> model each for English, German, Spanish, French, Italian and Portuguese; none for Dutch or Russian":
    "Je ein Modell zoom-scribe-<language> für Englisch, Deutsch, Spanisch, Französisch, Italienisch und Portugiesisch, keins für Niederländisch oder Russisch",
  // Makers and sizes of the models
  "OpenAI, hosted by Groq": "OpenAI, betrieben von Groq",
  "30B MoE, ~4.3B active": "30B MoE, ~4.3B aktiv",
  "26.6B MoE, ~4.6B active": "26.6B MoE, ~4.6B aktiv",
  "31B (3B active)": "31B (3B aktiv)",
  "2.8B (1.5B language model)": "2.8B (1.5B Sprachmodell)",
  // Licenses, sizes, precisions and links
  "Part of macOS": "Teil von macOS",
  "Proprietary API": "Proprietäre API",
  "Apache 2.0 per FunAudioLLM's model card; the GGUF lists the FunASR Model License v1.1":
    "Apache 2.0 laut Modellkarte von FunAudioLLM, die GGUF-Datei nennt die FunASR Model License v1.1",
  "MIT (weights)": "MIT (Gewichte)",
  "Not stated on the model card": "Auf der Modellkarte nicht angegeben",
  "CC BY-NC 4.0 (non-commercial)": "CC BY-NC 4.0 (nicht kommerziell)",
  "~150 MB per language": "~150 MB pro Sprache",
  "~32-38 MB per language pack": "~32-38 MB pro Sprachpaket",
  "~77 MB + 2.5 GB encoder": "~77 MB + 2.5 GB Encoder",
  "F16 (ternary encoder, dequantized)": "F16 (ternärer Encoder, zurückgerechnet)",
  "INT8 encoder, FP16 decoder": "INT8-Encoder, FP16-Decoder",
  "int8 encoder, fp16 decoder and joint": "int8-Encoder, fp16-Decoder und -Joint",
  "fp16 encoder": "fp16-Encoder",
  "2 to 4-bit mixed, quantization-aware trained": "2 bis 4 Bit gemischt, mit Quantisierung trainiert",
  "8-bit": "8 Bit",
  "4-bit language model": "4-Bit-Sprachmodell",
  "Five-value encoder": "Fünfwertiger Encoder",
  "4-bit decoder, BF16 audio encoder": "4-Bit-Decoder, BF16-Audio-Encoder",
  "8-bit decoder, BF16 audio encoder": "8-Bit-Decoder, BF16-Audio-Encoder",
  "4-bit": "4 Bit",
  "2–4 bit": "2 bis 4 Bit",
  "4-bit heads, fp32 encoder": "4-Bit-Köpfe, fp32-Encoder",
  "Model card": "Modellkarte",
  "Docs": "Dokumentation",
  // Prices
  "Billed for the time the streaming session is open, not only for the audio.":
    "Abgerechnet wird die Zeit, in der die Streaming-Sitzung offen ist, nicht nur das Audio.",
  "Cohere names no price per audio hour, only a trial key or dedicated Model Vault instances, and OpenRouter does not offer this model.":
    "Cohere nennt keinen Preis pro Audiostunde, nur einen Testschlüssel oder eigene Model-Vault-Instanzen, und OpenRouter bietet dieses Modell nicht an.",
  "Cohere's own API names no price per audio hour, only a trial key or dedicated Model Vault instances. This is what OpenRouter charges for the model, served by Cohere.":
    "Die API von Cohere nennt keinen Preis pro Audiostunde, nur einen Testschlüssel oder eigene Model-Vault-Instanzen. Dies ist der Preis bei OpenRouter für das von Cohere betriebene Modell.",
  "From 1 January 2027. The launch price until 31 December 2026 is $0.06.":
    "Ab 1. Januar 2027. Der Einführungspreis bis 31. Dezember 2026 beträgt 0,06 $.",
  "From 1 January 2027. The launch price until 31 December 2026 is $0.12. Billed for the time the streaming session is open, not only for the audio.":
    "Ab 1. Januar 2027. Der Einführungspreis bis 31. Dezember 2026 beträgt 0,12 $. Abgerechnet wird die Zeit, in der die Streaming-Sitzung offen ist, nicht nur das Audio.",
  "Google bills tokens; this is its estimated cost per hour.":
    "Google rechnet nach Tokens ab, dies sind die von Google geschätzten Kosten pro Stunde.",
  "Billed for at least 10 s per request, so a shorter dictation costs as much as 10 s.":
    "Berechnet werden mindestens 10 s pro Anfrage, ein kürzeres Diktat kostet also so viel wie 10 s.",
  "Promotional price until 31 December 2026; Microsoft has not published the price after that.":
    "Aktionspreis bis 31. Dezember 2026. Den Preis danach hat Microsoft nicht veröffentlicht.",
  "The MAI-Transcribe-2 audio meter in Azure's retail price list (prices.azure.com).":
    "Der Zähler für MAI-Transcribe-2 in der Azure-Preisliste (prices.azure.com).",
  "OpenAI bills audio tokens; this is its estimated cost per minute.":
    "OpenAI rechnet nach Audio-Tokens ab, dies sind die von OpenAI geschätzten Kosten pro Minute.",
  "Free variant, with OpenRouter's rate limits for free models.":
    "Kostenlose Variante mit den Nutzungsgrenzen von OpenRouter für kostenlose Modelle.",
  "Reson8's price list no longer names Resonant-1; this is the price of its successor, Rumble-2. Launch plan rate, billed per second; the Scale plan is 12.5% cheaper.":
    "Die Preisliste von Reson8 nennt Resonant-1 nicht mehr, dies ist der Preis des Nachfolgers Rumble-2. Preis im Tarif Launch, sekundengenau abgerechnet. Der Tarif Scale ist 12,5 % günstiger.",
  "Launch plan rate, billed per second; the Scale plan is 12.5% cheaper.":
    "Preis im Tarif Launch, sekundengenau abgerechnet. Der Tarif Scale ist 12,5 % günstiger.",
  "Price on the Free and Starter plans.": "Preis in den Tarifen Free und Starter.",
  "$0.000008 per second on OpenRouter": "0,000008 $ pro Sekunde bei OpenRouter",
  "$0.000025 per second on OpenRouter": "0,000025 $ pro Sekunde bei OpenRouter",
  "$0.003 per minute": "0,003 $ pro Minute",
  "$0.006 per minute": "0,006 $ pro Minute",
  "$0.0001 per second": "0,0001 $ pro Sekunde",
  "€0.24 per audio hour excl. VAT, converted at $1.08 per euro":
    "0,24 € pro Audiostunde ohne MwSt., umgerechnet mit 1,08 $ pro Euro",
  "€0.16 per audio hour excl. VAT, converted at $1.08 per euro":
    "0,16 € pro Audiostunde ohne MwSt., umgerechnet mit 1,08 $ pro Euro",
  "€0.0114 per audio hour excl. VAT, converted at $1.08 per euro":
    "0,0114 € pro Audiostunde ohne MwSt., umgerechnet mit 1,08 $ pro Euro",
  "Nov 2026": "Nov. 2026",
  "Dec 2026": "Dez. 2026",
  "Jan 2027": "Jan. 2027",
  // Names of the suites
  "Accented Speech (German)": "Sprache mit Akzent (Deutsch)",
  "Accented Speech (English)": "Sprache mit Akzent (Englisch)",
  "Crowd Speech: Common Voice 17 (English)": "Alltagsmikrofone: Common Voice 17 (Englisch)",
  "Crowd Speech: Common Voice 17 (Spanish)": "Alltagsmikrofone: Common Voice 17 (Spanisch)",
  "Crowd Speech: Common Voice 17 (French)": "Alltagsmikrofone: Common Voice 17 (Französisch)",
  "Crowd Speech: Common Voice 17 (Italian)": "Alltagsmikrofone: Common Voice 17 (Italienisch)",
  "Crowd Speech: Common Voice 17 (Dutch)": "Alltagsmikrofone: Common Voice 17 (Niederländisch)",
  "Crowd Speech: Common Voice 17 (Portuguese)": "Alltagsmikrofone: Common Voice 17 (Portugiesisch)",
  "Crowd Speech: Common Voice 17 (Russian)": "Alltagsmikrofone: Common Voice 17 (Russisch)",
  "Clean Speech (German)": "Saubere Sprache (Deutsch)",
  "Clean Speech (English)": "Saubere Sprache (Englisch)",
  "Read Speech: FLEURS (Spanish)": "Vorgelesen: FLEURS (Spanisch)",
  "Read Speech: FLEURS (French)": "Vorgelesen: FLEURS (Französisch)",
  "Read Speech: FLEURS (Italian)": "Vorgelesen: FLEURS (Italienisch)",
  "Read Speech: FLEURS (Dutch)": "Vorgelesen: FLEURS (Niederländisch)",
  "Read Speech: FLEURS (Portuguese)": "Vorgelesen: FLEURS (Portugiesisch)",
  "Read Speech: FLEURS (Russian)": "Vorgelesen: FLEURS (Russisch)",
  "Read Speech: LibriSpeech (English)": "Vorgelesen: LibriSpeech (Englisch)",
  "Read Speech: Multilingual LibriSpeech (German)": "Vorgelesen: Multilingual LibriSpeech (Deutsch)",
  "Read Speech: Multilingual LibriSpeech (Spanish)": "Vorgelesen: Multilingual LibriSpeech (Spanisch)",
  "Read Speech: Multilingual LibriSpeech (French)": "Vorgelesen: Multilingual LibriSpeech (Französisch)",
  "Read Speech: Multilingual LibriSpeech (Italian)": "Vorgelesen: Multilingual LibriSpeech (Italienisch)",
  "Read Speech: Multilingual LibriSpeech (Dutch)": "Vorgelesen: Multilingual LibriSpeech (Niederländisch)",
  "Read Speech: Multilingual LibriSpeech (Portuguese)":
    "Vorgelesen: Multilingual LibriSpeech (Portugiesisch)",
  "Read Speech: Russian LibriSpeech": "Vorgelesen: Russian LibriSpeech",
  "Code Dictation (German)": "Code-Diktat (Deutsch)",
  "Code Dictation (English)": "Code-Diktat (Englisch)",
  "Code-Switching (auto-detect)": "Sprachwechsel (automatische Erkennung)",
  "Code-Switching (DE hint)": "Sprachwechsel (Vorgabe Deutsch)",
  "Hard Cases (German)": "Schwierige Fälle (Deutsch)",
  "Hard Cases (English)": "Schwierige Fälle (Englisch)",
  "Legal Speech: Bundestag (German)": "Juristische Sprache: Bundestag (Deutsch)",
  "Legal Dictation (German)": "Juristisches Diktat (Deutsch)",
  "Legal Dictation (English)": "Juristisches Diktat (Englisch)",
  "Legal Dictation (Spanish)": "Juristisches Diktat (Spanisch)",
  "Legal Dictation (French)": "Juristisches Diktat (Französisch)",
  "Legal Dictation (Italian)": "Juristisches Diktat (Italienisch)",
  "Legal Dictation (Dutch)": "Juristisches Diktat (Niederländisch)",
  "Legal Speech: European Parliament (English)": "Juristische Sprache: Europäisches Parlament (Englisch)",
  "Legal Speech: European Parliament (Spanish)": "Juristische Sprache: Europäisches Parlament (Spanisch)",
  "Legal Speech: European Parliament (French)": "Juristische Sprache: Europäisches Parlament (Französisch)",
  "Legal Speech: European Parliament (Italian)": "Juristische Sprache: Europäisches Parlament (Italienisch)",
  "Legal Speech: European Parliament (Dutch)":
    "Juristische Sprache: Europäisches Parlament (Niederländisch)",
  "Long-form: Podcast conversation (German)": "Lange Aufnahme: Podcast-Gespräch (Deutsch)",
  "Medical Dictation (German)": "Medizinisches Diktat (Deutsch)",
  "Medical Dictation (English)": "Medizinisches Diktat (Englisch)",
  "Medical Dictation (Dutch)": "Medizinisches Diktat (Niederländisch)",
  "Medical Speech: MultiMed (German)": "Medizinische Sprache: MultiMed (Deutsch)",
  "Noisy Environment (German)": "Laute Umgebung (Deutsch)",
  "Noisy Environment (English)": "Laute Umgebung (Englisch)",
  "Noisy Environment (Spanish)": "Laute Umgebung (Spanisch)",
  "Noisy Environment (French)": "Laute Umgebung (Französisch)",
  "Noisy Environment (Italian)": "Laute Umgebung (Italienisch)",
  "Noisy Environment (Dutch)": "Laute Umgebung (Niederländisch)",
  "Noisy Environment (Portuguese)": "Laute Umgebung (Portugiesisch)",
  "Noisy Environment (Russian)": "Laute Umgebung (Russisch)",
  "Number Formatting (German)": "Zahlenformatierung (Deutsch)",
  "Number Formatting (English)": "Zahlenformatierung (Englisch)",
  "Punctuation & Formatting (German)": "Satzzeichen und Formatierung (Deutsch)",
  "Punctuation & Formatting (English)": "Satzzeichen und Formatierung (Englisch)",
  "Low Quality Audio (German)": "Schlechte Tonqualität (Deutsch)",
  "Low Quality Audio (English)": "Schlechte Tonqualität (Englisch)",
  // Descriptions of the suites
  "Spontaneous speech from diverse speakers (Common Voice Spontaneous Speech corpus)":
    "Freies Sprechen verschiedener Personen (Korpus Common Voice Spontaneous Speech)",
  "Crowd-sourced read speech on everyday microphones from the Common Voice 17 English test split (CC0), one clip per speaker, scored for punctuation and capitalization too":
    "Von Freiwilligen mit Alltagsmikrofonen vorgelesen, aus dem englischen Testteil von Common Voice 17 (CC0), ein Clip pro Person, auch nach Satzzeichen und Großschreibung gewertet",
  "Crowd-sourced read speech on everyday microphones from the Common Voice 17 Spanish test split (CC0), speaker-balanced":
    "Von Freiwilligen mit Alltagsmikrofonen vorgelesen, aus dem spanischen Testteil von Common Voice 17 (CC0), mit ausgewogenen Sprechern",
  "Crowd-sourced read speech on everyday microphones from the Common Voice 17 French test split (CC0), speaker-balanced":
    "Von Freiwilligen mit Alltagsmikrofonen vorgelesen, aus dem französischen Testteil von Common Voice 17 (CC0), mit ausgewogenen Sprechern",
  "Crowd-sourced read speech on everyday microphones from the Common Voice 17 Italian test split (CC0), speaker-balanced":
    "Von Freiwilligen mit Alltagsmikrofonen vorgelesen, aus dem italienischen Testteil von Common Voice 17 (CC0), mit ausgewogenen Sprechern",
  "Crowd-sourced read speech on everyday microphones from the Common Voice 17 Dutch test split (CC0), speaker-balanced":
    "Von Freiwilligen mit Alltagsmikrofonen vorgelesen, aus dem niederländischen Testteil von Common Voice 17 (CC0), mit ausgewogenen Sprechern",
  "Crowd-sourced read speech on everyday microphones from the Common Voice 17 Portuguese test split (CC0), speaker-balanced":
    "Von Freiwilligen mit Alltagsmikrofonen vorgelesen, aus dem portugiesischen Testteil von Common Voice 17 (CC0), mit ausgewogenen Sprechern",
  "Crowd-sourced read speech on everyday microphones from the Common Voice 17 Russian test split (CC0), speaker-balanced":
    "Von Freiwilligen mit Alltagsmikrofonen vorgelesen, aus dem russischen Testteil von Common Voice 17 (CC0), mit ausgewogenen Sprechern",
  "Clear synthetic speech, single speaker (macOS TTS)":
    "Deutliche synthetische Sprache, eine Stimme (macOS TTS)",
  "Read Wikipedia sentences from the FLEURS Spanish test split (Latin American Spanish) (CC BY 4.0), one recording per sentence":
    "Vorgelesene Wikipedia-Sätze aus dem spanischen Testteil von FLEURS (lateinamerikanisches Spanisch) (CC BY 4.0), eine Aufnahme pro Satz",
  "Read Wikipedia sentences from the FLEURS French test split (CC BY 4.0), one recording per sentence":
    "Vorgelesene Wikipedia-Sätze aus dem französischen Testteil von FLEURS (CC BY 4.0), eine Aufnahme pro Satz",
  "Read Wikipedia sentences from the FLEURS Italian test split (CC BY 4.0), one recording per sentence":
    "Vorgelesene Wikipedia-Sätze aus dem italienischen Testteil von FLEURS (CC BY 4.0), eine Aufnahme pro Satz",
  "Read Wikipedia sentences from the FLEURS Dutch test split (CC BY 4.0), one recording per sentence":
    "Vorgelesene Wikipedia-Sätze aus dem niederländischen Testteil von FLEURS (CC BY 4.0), eine Aufnahme pro Satz",
  "Read Wikipedia sentences from the FLEURS Portuguese test split (Brazilian Portuguese) (CC BY 4.0), one recording per sentence":
    "Vorgelesene Wikipedia-Sätze aus dem portugiesischen Testteil von FLEURS (brasilianisches Portugiesisch) (CC BY 4.0), eine Aufnahme pro Satz",
  "Read Wikipedia sentences from the FLEURS Russian test split (CC BY 4.0), one recording per sentence":
    "Vorgelesene Wikipedia-Sätze aus dem russischen Testteil von FLEURS (CC BY 4.0), eine Aufnahme pro Satz",
  "Real read speech from LibriSpeech test-clean (CC BY 4.0), speaker-balanced sample":
    "Echte vorgelesene Sprache aus LibriSpeech test-clean (CC BY 4.0), Auswahl mit ausgewogenen Sprechern",
  "Real read speech from the Multilingual LibriSpeech German test split (CC BY 4.0), speaker-balanced sample":
    "Echte vorgelesene Sprache aus dem deutschen Testteil von Multilingual LibriSpeech (CC BY 4.0), Auswahl mit ausgewogenen Sprechern",
  "Audiobook speech from the Multilingual LibriSpeech Spanish test split (CC BY 4.0), balanced across 20 speakers; lowercase references without punctuation":
    "Hörbücher aus dem spanischen Testteil von Multilingual LibriSpeech (CC BY 4.0), ausgewogen über 20 Sprecher, Referenztexte in Kleinschreibung ohne Satzzeichen",
  "Audiobook speech from the Multilingual LibriSpeech French test split (CC BY 4.0), balanced across 18 speakers; lowercase references without punctuation":
    "Hörbücher aus dem französischen Testteil von Multilingual LibriSpeech (CC BY 4.0), ausgewogen über 18 Sprecher, Referenztexte in Kleinschreibung ohne Satzzeichen",
  "Audiobook speech from the Multilingual LibriSpeech Italian test split (CC BY 4.0), balanced across 10 speakers; lowercase references without punctuation; includes verse from Dante's Divine Comedy, which every model finds hard":
    "Hörbücher aus dem italienischen Testteil von Multilingual LibriSpeech (CC BY 4.0), ausgewogen über 10 Sprecher, Referenztexte in Kleinschreibung ohne Satzzeichen, darunter Verse aus Dantes Göttlicher Komödie, die jedem Modell schwerfallen",
  "Audiobook speech from the Multilingual LibriSpeech Dutch test split (CC BY 4.0), balanced across 6 speakers; lowercase references without punctuation":
    "Hörbücher aus dem niederländischen Testteil von Multilingual LibriSpeech (CC BY 4.0), ausgewogen über 6 Sprecher, Referenztexte in Kleinschreibung ohne Satzzeichen",
  "Audiobook speech from the Multilingual LibriSpeech Portuguese test split (CC BY 4.0), balanced across 10 speakers; lowercase references without punctuation":
    "Hörbücher aus dem portugiesischen Testteil von Multilingual LibriSpeech (CC BY 4.0), ausgewogen über 10 Sprecher, Referenztexte in Kleinschreibung ohne Satzzeichen",
  "Audiobook speech from the Russian LibriSpeech (RuLS) test split (public domain), balanced across books":
    "Hörbücher aus dem Testteil von Russian LibriSpeech (RuLS, gemeinfrei), ausgewogen über die Bücher",
  "Programming-related dictation with camelCase, snake_case, syntax, and technical terms":
    "Diktate rund ums Programmieren mit camelCase, snake_case, Syntax und Fachbegriffen",
  "Mixed German-English sentences with auto language detection":
    "Gemischte deutsch-englische Sätze mit automatischer Spracherkennung",
  "Mixed German-English sentences with German language hint":
    "Gemischte deutsch-englische Sätze mit der Vorgabe Deutsch",
  "Challenging scenarios: fast speech, numbers, technical jargon, proper nouns, background noise":
    "Schwierige Fälle: schnelles Sprechen, Zahlen, Fachsprache, Eigennamen, Hintergrundgeräusche",
  "Real German parliamentary speech from the ASR Bundestag test split (source: Deutscher Bundestag), clips with at least one legal term":
    "Echte deutsche Parlamentsreden aus dem Testteil von ASR Bundestag (Quelle: Deutscher Bundestag), Clips mit mindestens einem Rechtsbegriff",
  "Lawyer's dictation with norm citations (§ 823 Abs. 1 BGB), procedural terms, Latin maxims and long compounds (macOS TTS, voice Anna)":
    "Anwaltsdiktat mit Normzitaten (§ 823 Abs. 1 BGB), Begriffen aus dem Verfahrensrecht, lateinischen Rechtssätzen und langen Komposita (macOS TTS, Stimme Anna)",
  "Lawyer's dictation with citations (42 U.S.C. § 1983, Rule 12(b)(6)), procedural terms, Latin maxims and case names (macOS TTS, voice Samantha)":
    "Anwaltsdiktat mit Zitaten (42 U.S.C. § 1983, Rule 12(b)(6)), Begriffen aus dem Verfahrensrecht, lateinischen Rechtssätzen und Fallnamen (macOS TTS, Stimme Samantha)",
  "Lawyer's dictation with citations (art. 1902 del Código Civil), procedural terms and Latin maxims (macOS TTS, voice Mónica)":
    "Anwaltsdiktat mit Zitaten (art. 1902 del Código Civil), Begriffen aus dem Verfahrensrecht und lateinischen Rechtssätzen (macOS TTS, Stimme Mónica)",
  "Lawyer's dictation with citations (art. 1240 du Code civil), procedural terms and Latin maxims (macOS TTS, voice Thomas)":
    "Anwaltsdiktat mit Zitaten (art. 1240 du Code civil), Begriffen aus dem Verfahrensrecht und lateinischen Rechtssätzen (macOS TTS, Stimme Thomas)",
  "Lawyer's dictation with citations (art. 2043 del codice civile), procedural terms and Latin maxims (macOS TTS, voice Alice)":
    "Anwaltsdiktat mit Zitaten (art. 2043 del codice civile), Begriffen aus dem Verfahrensrecht und lateinischen Rechtssätzen (macOS TTS, Stimme Alice)",
  "Lawyer's dictation with citations (art. 6:162 BW), procedural terms and Latin maxims (macOS TTS, voice Xander)":
    "Anwaltsdiktat mit Zitaten (art. 6:162 BW), Begriffen aus dem Verfahrensrecht und lateinischen Rechtssätzen (macOS TTS, Stimme Xander)",
  "Real English speech from the European Parliament (VoxPopuli test and validation splits, CC0), clips with at least one legal term":
    "Echte englische Reden aus dem Europäischen Parlament (Test- und Validierungsteil von VoxPopuli, CC0), Clips mit mindestens einem Rechtsbegriff",
  "Real Spanish speech from the European Parliament (VoxPopuli test and validation splits, CC0), clips with at least one legal term":
    "Echte spanische Reden aus dem Europäischen Parlament (Test- und Validierungsteil von VoxPopuli, CC0), Clips mit mindestens einem Rechtsbegriff",
  "Real French speech from the European Parliament (VoxPopuli test and validation splits, CC0), clips with at least one legal term":
    "Echte französische Reden aus dem Europäischen Parlament (Test- und Validierungsteil von VoxPopuli, CC0), Clips mit mindestens einem Rechtsbegriff",
  "Real Italian speech from the European Parliament (VoxPopuli test and validation splits, CC0), clips with at least one legal term":
    "Echte italienische Reden aus dem Europäischen Parlament (Test- und Validierungsteil von VoxPopuli, CC0), Clips mit mindestens einem Rechtsbegriff",
  "Real Dutch speech from the European Parliament (VoxPopuli test and validation splits, CC0), clips with at least one legal term":
    "Echte niederländische Reden aus dem Europäischen Parlament (Test- und Validierungsteil von VoxPopuli, CC0), Clips mit mindestens einem Rechtsbegriff",
  "The first 3:54 of KREWKAST #321 (https://www.youtube.com/watch?v=oQ4TdPVDIaQ), a German tech podcast: two speakers, casual talk with English loanwords, in one clip. The audio is not committed; scripts/curate-podcast.sh rebuilds it from YouTube":
    "Die ersten 3:54 Minuten von KREWKAST #321 (https://www.youtube.com/watch?v=oQ4TdPVDIaQ), einem deutschen Technik-Podcast: zwei Sprecher, lockeres Gespräch mit englischen Lehnwörtern, in einem Clip. Die Aufnahme liegt nicht im Repository, scripts/curate-podcast.sh erstellt sie aus YouTube neu",
  "Discharge-letter dictation with drug names, diagnoses, lab values and procedures (macOS TTS, voice Anna)":
    "Diktierte Entlassbriefe mit Medikamenten, Diagnosen, Laborwerten und Eingriffen (macOS TTS, Stimme Anna)",
  "Discharge-letter dictation with drug names, diagnoses, lab values and procedures (macOS TTS, voice Samantha)":
    "Diktierte Entlassbriefe mit Medikamenten, Diagnosen, Laborwerten und Eingriffen (macOS TTS, Stimme Samantha)",
  "Discharge-letter dictation with drug names, diagnoses, lab values and procedures (macOS TTS, voice Xander)":
    "Diktierte Entlassbriefe mit Medikamenten, Diagnosen, Laborwerten und Eingriffen (macOS TTS, Stimme Xander)",
  "Real German medical speech (doctor-patient talks, handovers, lectures) from the MultiMed test split (MIT), clips with at least one medical term":
    "Echte deutsche medizinische Sprache (Arztgespräche, Übergaben, Vorträge) aus dem Testteil von MultiMed (MIT), Clips mit mindestens einem Fachbegriff",
  "Synthetic German speech (macOS TTS) mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Synthetische deutsche Sprache (macOS TTS) mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "Synthetic English speech (macOS TTS) mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Synthetische englische Sprache (macOS TTS) mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "FLEURS Spanish read speech mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Vorgelesene spanische Sätze aus FLEURS mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "FLEURS French read speech mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Vorgelesene französische Sätze aus FLEURS mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "FLEURS Italian read speech mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Vorgelesene italienische Sätze aus FLEURS mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "FLEURS Dutch read speech mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Vorgelesene niederländische Sätze aus FLEURS mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "FLEURS Portuguese read speech mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Vorgelesene portugiesische Sätze aus FLEURS mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "FLEURS Russian read speech mixed with office, cafe, keyboard and traffic noise at a measured 5, 10 or 15 dB SNR":
    "Vorgelesene russische Sätze aus FLEURS mit Geräuschen aus Büro, Café, Tastatur und Verkehr, gemischt mit gemessenen 5, 10 oder 15 dB SNR",
  "Intelligent number, date, time, and currency formatting for German":
    "Sinnvolle Formatierung von Zahlen, Daten, Uhrzeiten und Währungen auf Deutsch",
  "Intelligent number, date, time, and currency formatting for English":
    "Sinnvolle Formatierung von Zahlen, Daten, Uhrzeiten und Währungen auf Englisch",
  "Punctuation, capitalization, and formatting accuracy for German":
    "Genauigkeit von Satzzeichen, Großschreibung und Formatierung auf Deutsch",
  "Punctuation, capitalization, and formatting accuracy for English":
    "Genauigkeit von Satzzeichen, Großschreibung und Formatierung auf Englisch",
  "Audio degraded through low bitrate, telephone bandpass, and Bluetooth codec simulation":
    "Aufnahmen, verschlechtert durch niedrige Bitrate, Telefonfilter und simulierten Bluetooth-Codec",
};
