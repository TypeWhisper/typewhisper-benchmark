// swift-tools-version: 6.2
import PackageDescription

// Models first measured on a FluidAudio newer than the release TypeWhisper for macOS shipped.
// The pin keeps their published results reproducible; the main fluidaudio-worker follows the
// app's release. The Diarizer trait brings in Nemotron 3 Diarization; TTS and NeMo text
// processing stay out.
let package = Package(
    name: "FluidAudioNextWorker",
    platforms: [.macOS(.v15)],
    dependencies: [
        .package(
            url: "https://github.com/FluidInference/FluidAudio.git",
            revision: "4f2da071b5c4d2fd948676163fb55a4a78e5de3c",
            traits: ["Diarizer"]
        ),
    ],
    targets: [
        .executableTarget(
            name: "FluidAudioNextWorker",
            dependencies: [.product(name: "FluidAudio", package: "FluidAudio")]
        ),
    ]
)
