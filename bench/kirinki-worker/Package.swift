// swift-tools-version: 5.9
import PackageDescription

// The authors' Swift SDK (Apache-2.0), pinned to the commit of release 0.2.0.
let package = Package(
    name: "KirinkiWorker",
    platforms: [.macOS(.v14)],
    dependencies: [
        .package(
            url: "https://github.com/Feanor-Labs/kirinki.git",
            revision: "ce75215bc6523349849b7a239e8759f66dda9e6b"
        ),
    ],
    targets: [
        .executableTarget(
            name: "KirinkiWorker",
            dependencies: [.product(name: "Kirinki", package: "kirinki")]
        ),
    ]
)
