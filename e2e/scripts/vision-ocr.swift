import AppKit
import Foundation
import Vision

struct Bounds: Codable {
    let x: Double
    let y: Double
    let width: Double
    let height: Double
}

struct TextObservation: Codable {
    let text: String
    let confidence: Float
    let bounds: Bounds
}

guard CommandLine.arguments.count == 2 else {
    fputs("Usage: vision-ocr <image-path>\n", stderr)
    exit(2)
}

let imageURL = URL(fileURLWithPath: CommandLine.arguments[1])
guard
    let image = NSImage(contentsOf: imageURL),
    let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil)
else {
    fputs("Could not read image at \(imageURL.path)\n", stderr)
    exit(3)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
request.recognitionLanguages = ["en-US"]

do {
    try VNImageRequestHandler(cgImage: cgImage).perform([request])
    let output = (request.results ?? []).compactMap { observation -> TextObservation? in
        guard let candidate = observation.topCandidates(1).first else {
            return nil
        }
        let rect = observation.boundingBox
        return TextObservation(
            text: candidate.string,
            confidence: candidate.confidence,
            bounds: Bounds(
                x: rect.origin.x,
                y: rect.origin.y,
                width: rect.size.width,
                height: rect.size.height
            )
        )
    }
    let encoder = JSONEncoder()
    let data = try encoder.encode(output)
    FileHandle.standardOutput.write(data)
} catch {
    fputs("Vision OCR failed: \(error)\n", stderr)
    exit(4)
}
