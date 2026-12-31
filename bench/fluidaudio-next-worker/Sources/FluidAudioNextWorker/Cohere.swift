// Cohere Transcribe 2.0 Nano through FluidAudio's CoherePipeline, from a local folder with the
// Core ML export (download-fluidaudio-models.sh): encoder and decoder on the Neural Engine, no word
// timestamp head, the clean transcript mode. The suite language becomes the prompt's language token; "auto" sends `<|unklang|>`, so the
// model detects the language. Clips are not padded, as for Transcribe 2 in CrispASR.
//
//   -> {"id": 1, "model": "cohere", "checkpoint": "2.0-nano", "local": "/abs/folder", "load": true}
//   -> {"id": 2, "model": "cohere", "checkpoint": "2.0-nano", "local": "/abs/folder", "language": "de",
//       "file": "/abs/clip.wav"}
//   <- {"id": 2, "text": "...", "durationMs": 12.3, "cappedWindows": 0}
// Timing covers transcription only; it excludes loading and reading the audio file.
import FluidAudio
import Foundation

nonisolated(unsafe) var cohereModels: [String: CoherePipeline.LoadedModels] = [:]
let coherePipeline = CoherePipeline()

func cohereLanguage(_ code: String?) throws -> CohereAsrConfig.Language? {
    guard let code, code != "auto" else { return nil }
    guard let language = CohereAsrConfig.Language(rawValue: code) else {
        throw Failure("Cohere Transcribe has no language token for '\(code)'")
    }
    return language
}

func handleCohere(_ request: Request) async throws -> [String: Any] {
    guard let folder = request.local else { throw Failure("request has no 'local' model folder") }
    let checkpointName = request.checkpoint ?? "2.0-nano"
    guard let checkpoint = CohereAsrConfig.Model(rawValue: checkpointName) else {
        throw Failure("unknown Cohere checkpoint '\(checkpointName)'")
    }
    let key = "\(checkpointName)|\(folder)"
    if cohereModels[key] == nil {
        let url = URL(fileURLWithPath: folder, isDirectory: true)
        let models = try await CoherePipeline.loadModels(
            encoderDir: url, decoderDir: url, vocabDir: url, model: checkpoint,
            computeUnits: .cpuAndNeuralEngine, wordTimestamps: false)
        // Prewarm, so Core ML's first-use work stays out of the first timed clip.
        _ = try await coherePipeline.transcribeLong(
            audio: [Float](repeating: 0, count: 2 * sampleRate), models: models, language: nil,
            transcriptMode: .clean)
        cohereModels[key] = models
    }
    guard let models = cohereModels[key] else { throw Failure("Cohere models did not load") }
    if request.load == true { return ["loaded": true] }
    guard let file = request.file else { throw Failure("request has no 'file'") }
    let language = try cohereLanguage(request.language)
    let samples = try converter.resampleAudioFile(URL(fileURLWithPath: file))

    let start = ContinuousClock.now
    let result = try await coherePipeline.transcribeLong(
        audio: samples, models: models, language: language, transcriptMode: .clean)
    let elapsed = ContinuousClock.now - start
    let ms = Double(elapsed.components.seconds) * 1000 + Double(elapsed.components.attoseconds) / 1e15
    if result.cappedWindows > 0 {
        // A window that used its whole token budget without EOS: usually a repetition loop.
        FileHandle.standardError.write(
            Data("cohere: \(result.cappedWindows) capped window(s) in \(URL(fileURLWithPath: file).lastPathComponent)\n".utf8))
    }
    return ["text": result.text, "durationMs": ms, "cappedWindows": result.cappedWindows]
}
