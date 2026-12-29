// Persistent worker for Kirinki-Global (FeanorLabs) through the authors' Swift SDK.
//
//   KirinkiWorker <bundle folder>
//
// Reads one JSON request per line from stdin and answers with one JSON line on stdout:
//   -> {"id": 1, "profile": "app", "load": true}
//   -> {"id": 2, "profile": "app", "mode": "clean", "language": "de", "file": "/abs/clip.wav"}
//   <- {"id": 2, "text": "...", "durationMs": 12.3}
// "app" is the SDK's main-app profile (15 s windows, Neural Engine), "keyboard" its iOS keyboard
// profile (5 s windows, CPU only). The language "auto" lets the model detect it. Files must be
// 16 kHz mono 16-bit PCM WAV. Timing covers transcription only, not loading or reading the file.
import Foundation
import Kirinki

struct Request: Decodable {
    let profile: String
    let mode: String?
    let language: String?
    let file: String?
    let load: Bool?
}

struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

func reply(_ object: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: object) else { return }
    FileHandle.standardOutput.write(data + Data("\n".utf8))
}

guard CommandLine.arguments.count == 2 else {
    FileHandle.standardError.write(Data("usage: KirinkiWorker <bundle folder>\n".utf8))
    exit(2)
}
let bundle = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
var transcribers: [String: KirinkiGlobalTranscriber] = [:]

func transcriber(for profile: String) async throws -> KirinkiGlobalTranscriber {
    if let loaded = transcribers[profile] { return loaded }
    let loaded: KirinkiGlobalTranscriber
    switch profile {
    case "app": loaded = try await .load(bundleURL: bundle, profile: .mainAppAutomatic)
    case "keyboard": loaded = try await .load(bundleURL: bundle, profile: .keyboardResident5s)
    default: throw Failure("unknown profile '\(profile)'")
    }
    // Prewarm both window sizes, so Core ML's first-use work stays out of the first timed clip.
    for seconds in [2, 10] {
        _ = try loaded.transcribe(samples: [Float](repeating: 0, count: seconds * 16_000), language: .en, mode: .clean)
    }
    transcribers[profile] = loaded
    return loaded
}

func handle(_ request: Request) async throws -> [String: Any] {
    let model = try await transcriber(for: request.profile)
    if request.load == true { return ["loaded": true] }
    guard let file = request.file else { throw Failure("request has no 'file'") }
    guard let mode = TranscriptMode(rawValue: request.mode ?? "") else {
        throw Failure("unknown mode '\(request.mode ?? "")'")
    }
    let code = request.language ?? "auto"
    let language = Core12Language(rawValue: code)
    guard language != nil || code == "auto" else { throw Failure("Kirinki-Global was not trained for '\(code)'") }
    let samples = try SlaneyMelFrontend.loadWavPCM16Mono16k(url: URL(fileURLWithPath: file))

    let start = ContinuousClock.now
    let result = try model.transcribe(samples: samples, language: language, mode: mode)
    let elapsed = ContinuousClock.now - start
    let ms = Double(elapsed.components.seconds) * 1000 + Double(elapsed.components.attoseconds) / 1e15
    return ["text": result.text, "durationMs": ms]
}

reply(["ready": true])
while let line = readLine() {
    let data = Data(line.utf8)
    let id = ((try? JSONSerialization.jsonObject(with: data)) as? [String: Any])?["id"] ?? NSNull()
    do {
        var response = try await handle(JSONDecoder().decode(Request.self, from: data))
        response["id"] = id
        reply(response)
    } catch {
        reply(["id": id, "error": "\(error)"])
    }
}
