// C functions for ../../app/engines.cpp. Kirinki-Global through the authors' Swift SDK and Cohere
// Transcribe 2.0 Nano, the Parakeet family and Nemotron 3.5 Streaming through FluidAudio, with the
// settings of the Mac workers. Whisper through WhisperKit on Core ML.
import FluidAudio
import Foundation
import Kirinki
import WhisperKit

private enum Loaded {
    case kirinki(KirinkiGlobalTranscriber)
    case nano(CoherePipeline, CoherePipeline.LoadedModels)
    case parakeet(AsrManager)
    case nemotron(SharedNemotronMultilingualModels)
    case whisper(WhisperKit)
}

private struct Failure: Error { let message: String }

nonisolated(unsafe) private var loaded: Loaded?

private let locales = [
    "en": "en-US", "de": "de-DE", "fr": "fr-FR", "es": "es-ES", "it": "it-IT", "pt": "pt-BR", "nl": "nl-NL", "ru": "ru-RU",
]

/// The measuring thread waits here for async code.
private func wait<T>(_ work: @escaping () async throws -> T) throws -> T {
    nonisolated(unsafe) var result: Result<T, Error>?
    nonisolated(unsafe) let work = work
    let done = DispatchSemaphore(value: 0)
    Task.detached(priority: .userInitiated) {
        do { result = .success(try await work()) } catch { result = .failure(error) }
        done.signal()
    }
    done.wait()
    return try result!.get()
}

private func waitForText(_ work: @escaping () async throws -> String) throws -> String { try wait(work) }

@_cdecl("coreml_load")
public func coremlLoad(_ engine: UnsafePointer<CChar>, _ folder: UnsafePointer<CChar>, _ profile: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
    let url = URL(fileURLWithPath: String(cString: folder), isDirectory: true)
    let keyboard = String(cString: profile) == "keyboard"
    let engine = String(cString: engine)
    do {
        switch engine {
        case "kirinki-coreml":
            loaded = .kirinki(try wait { try await .load(bundleURL: url, profile: keyboard ? .keyboardResident5s : .mainAppAutomatic) })
        case "nano-coreml":
            let models = try wait {
                try await CoherePipeline.loadModels(
                    encoderDir: url, decoderDir: url, vocabDir: url, model: .init(rawValue: "2.0-nano")!,
                    computeUnits: .cpuAndNeuralEngine, wordTimestamps: false)
            }
            loaded = .nano(CoherePipeline(), models)
        case "parakeet-coreml":
            let version: AsrModelVersion = String(cString: profile) == "ultra" ? .ultra : .v3
            let models = try AsrModels.loadLocal(from: url, version: version)
            loaded = .parakeet(try wait {
                let manager = AsrManager(config: ASRConfig(melChunkContext: true))
                try await manager.loadModels(models)
                return manager
            })
        case "nemotron-coreml":
            loaded = .nemotron(try wait { try await StreamingNemotronMultilingualAsrManager.preloadShared(from: url) })
        case "whisperkit":
            loaded = .whisper(try wait {
                try await WhisperKit(WhisperKitConfig(
                    modelFolder: url.path, tokenizerFolder: url.appendingPathComponent("tokenizer"),
                    computeOptions: ModelComputeOptions(melCompute: .cpuOnly), verbose: false, logLevel: .error,
                    prewarm: false, load: true, download: false))
            })
        default: throw Failure(message: "unknown engine \(engine)")
        }
        return nil
    } catch { return strdup("\(error)") }
}

@_cdecl("coreml_transcribe")
public func coremlTranscribe(
    _ language: UnsafePointer<CChar>, _ samples: UnsafePointer<Float>, _ count: Int,
    _ error: UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>
) -> UnsafeMutablePointer<CChar>? {
    let audio = Array(UnsafeBufferPointer(start: samples, count: count))
    let code = String(cString: language)
    do {
        return try autoreleasepool {
            switch loaded {
            case .kirinki(let model):
                return strdup(try model.transcribe(samples: audio, language: Core12Language(rawValue: code), mode: .clean).text)
            case .nano(let pipeline, let models):
                return strdup(try waitForText {
                    try await pipeline.transcribeLong(
                        audio: audio, models: models, language: CohereAsrConfig.Language(rawValue: code), transcriptMode: .clean).text
                })
            case .parakeet(let manager):
                let padded = audio + [Float](repeating: 0, count: max(0, 16_000 - audio.count))
                return strdup(try waitForText {
                    var state = TdtDecoderState.make(decoderLayers: await manager.decoderLayerCount)
                    return try await manager.transcribe(padded, decoderState: &state, language: nil).text
                })
            case .nemotron(let shared):
                // A fresh stream per clip, fed in blocks of 10 s.
                return strdup(try waitForText {
                    let manager = StreamingNemotronMultilingualAsrManager()
                    try await manager.loadFromShared(shared)
                    await manager.setLanguage(locales[code])
                    for start in stride(from: 0, to: audio.count, by: 160_000) {
                        _ = try await manager.process(samples: Array(audio[start..<min(start + 160_000, audio.count)]))
                    }
                    return try await manager.finishWithTokenTimings().0.trimmingCharacters(in: .whitespacesAndNewlines)
                })
            case .whisper(let kit):
                let options = DecodingOptions(
                    task: .transcribe, language: code, temperature: 0, usePrefillPrompt: true, usePrefillCache: true,
                    skipSpecialTokens: true, chunkingStrategy: .vad)
                return strdup(try waitForText {
                    let results: [TranscriptionResult] = try await kit.transcribe(audioArray: audio, decodeOptions: options)
                    return results.map(\.text).joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
                })
            case nil: throw Failure(message: "no model loaded")
            }
        }
    } catch let failure {
        error.pointee = strdup("\(failure)")
        return nil
    }
}
