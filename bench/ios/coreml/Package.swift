// swift-tools-version: 6.2
import PackageDescription

// The Core ML engines of the iPhone app, pinned like ../../kirinki-worker and ../../fluidaudio-next-worker.
let package = Package(
    name: "CoreMLEngines",
    platforms: [.iOS(.v18)],
    products: [.library(name: "CoreMLEngines", type: .static, targets: ["CoreMLEngines"])],
    dependencies: [
        .package(url: "https://github.com/Feanor-Labs/kirinki.git", revision: "ce75215bc6523349849b7a239e8759f66dda9e6b"),
        .package(url: "https://github.com/FluidInference/FluidAudio.git", revision: "4f2da071b5c4d2fd948676163fb55a4a78e5de3c", traits: []),
        .package(url: "https://github.com/argmaxinc/WhisperKit.git", exact: "0.18.0"),
    ],
    targets: [
        .target(
            name: "CoreMLEngines",
            dependencies: [.product(name: "Kirinki", package: "kirinki"), .product(name: "FluidAudio", package: "FluidAudio"), .product(name: "WhisperKit", package: "WhisperKit")],
            swiftSettings: [.swiftLanguageMode(.v5)]
        ),
    ]
)
