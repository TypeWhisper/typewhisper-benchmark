// swift-tools-version: 6.2
import PackageDescription

// FluidAudio is pinned to the release TypeWhisper for macOS ships
// (TypeWhisperPluginSDK/Package.swift in typewhisper-mac), so results match the app's runtime.
// The Diarizer trait brings in the offline diarizer behind Speaker Detection; TTS and NeMo text
// processing stay out, as in the app.
let package = Package(
    name: "FluidAudioWorker",
    platforms: [.macOS(.v15)],
    dependencies: [
        .package(url: "https://github.com/FluidInference/FluidAudio.git", exact: "0.18.7", traits: ["Diarizer"]),
    ],
    targets: [
        .executableTarget(
            name: "FluidAudioWorker",
            dependencies: [.product(name: "FluidAudio", package: "FluidAudio")]
        ),
        // One-off measurements of decoding ideas, outside the benchmark runner. See bench/probe/README.md.
        .executableTarget(
            name: "ParakeetProbe",
            dependencies: [.product(name: "FluidAudio", package: "FluidAudio")]
        ),
    ]
)
