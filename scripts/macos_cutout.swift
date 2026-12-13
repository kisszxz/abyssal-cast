import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

guard CommandLine.arguments.count >= 3 else {
    fputs("Usage: swift macos_cutout.swift <input> <output.png>\n", stderr)
    exit(1)
}

let inURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outURL = URL(fileURLWithPath: CommandLine.arguments[2])

guard let ciInput = CIImage(contentsOf: inURL) else {
    fputs("Failed to read input image\n", stderr)
    exit(1)
}

let handler = VNImageRequestHandler(ciImage: ciInput, options: [:])
let request = VNGenerateForegroundInstanceMaskRequest()

do {
    try handler.perform([request])
    guard let result = request.results?.first else {
        fputs("No foreground subject found\n", stderr)
        exit(2)
    }
    let maskBuffer = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
    let maskCI = CIImage(cvPixelBuffer: maskBuffer)
    let clearBg = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: ciInput.extent)

    guard let blend = CIFilter(name: "CIBlendWithMask") else {
        fputs("Missing CIBlendWithMask\n", stderr)
        exit(3)
    }
    blend.setValue(ciInput, forKey: kCIInputImageKey)
    blend.setValue(clearBg, forKey: kCIInputBackgroundImageKey)
    blend.setValue(maskCI, forKey: kCIInputMaskImageKey)

    guard let outCI = blend.outputImage else {
        fputs("Blend failed\n", stderr)
        exit(4)
    }

    let ctx = CIContext(options: nil)
    guard let cgImg = ctx.createCGImage(outCI, from: ciInput.extent),
          let dest = CGImageDestinationCreateWithURL(outURL as CFURL, UTType.png.identifier as CFString, 1, nil) else {
        fputs("Failed to encode PNG\n", stderr)
        exit(5)
    }
    CGImageDestinationAddImage(dest, cgImg, nil)
    if !CGImageDestinationFinalize(dest) {
        fputs("Failed to finalize PNG\n", stderr)
        exit(6)
    }
} catch {
    fputs("Vision error: \(error)\n", stderr)
    exit(7)
}
