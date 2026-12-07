// Draws the Mono icons and the link-preview image (Open Graph) for Night Archive.
// Run from the project folder:  swift scripts/make-icons.swift
// Output: icons/*.png, images/og/*.jpg. The SVG favicon (icons/favicon.svg) is written by hand.
import AppKit
import CoreText

let root = FileManager.default.currentDirectoryPath

// Register the site's own fonts so the preview image uses Funnel.
// CoreText cannot read the site's .woff2 files, so pass a folder with the TTF versions
// (from github.com/google/fonts, ofl/funneldisplay and ofl/funnelsans) in FONT_DIR.
if let dir = ProcessInfo.processInfo.environment["FONT_DIR"] {
    for f in ["FunnelDisplay.ttf", "FunnelSans.ttf"] {
        CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: dir + "/" + f) as CFURL, .process, nil)
    }
}

/// The four-point star used everywhere (same shape as icons/favicon.svg), in a 100 x 100 box.
func starPath(cx: CGFloat, cy: CGFloat, scale s: CGFloat) -> CGPath {
    let p = CGMutablePath()
    func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: cx + (x - 50) * s, y: cy + (y - 50) * s) }
    p.move(to: pt(50, 12))
    p.addQuadCurve(to: pt(84, 50), control: pt(55, 45))
    p.addQuadCurve(to: pt(50, 88), control: pt(55, 55))
    p.addQuadCurve(to: pt(16, 50), control: pt(45, 55))
    p.addQuadCurve(to: pt(50, 12), control: pt(45, 45))
    p.closeSubpath()
    return p
}

func bitmap(_ w: Int, _ h: Int, draw: (CGContext) -> Void) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.current = ctx
    let cg = ctx.cgContext
    // Flip so y grows downwards, like SVG.
    cg.translateBy(x: 0, y: CGFloat(h)); cg.scaleBy(x: 1, y: -1)
    draw(cg)
    NSGraphicsContext.restoreGraphicsState()
    return rep
}

func save(_ rep: NSBitmapImageRep, _ path: String, jpeg: Bool = false) {
    let data = jpeg ? rep.representation(using: .jpeg, properties: [.compressionFactor: 0.86])!
                    : rep.representation(using: .png, properties: [:])!
    try! data.write(to: URL(fileURLWithPath: root + "/" + path))
    print("wrote", path)
}

/// App icon: black square, white star, small second star. `inset` < 1 keeps the mark in the maskable safe zone.
func icon(_ size: Int, rounded: Bool, inset: CGFloat = 1) -> NSBitmapImageRep {
    bitmap(size, size) { cg in
        let S = CGFloat(size)
        let bg = CGRect(x: 0, y: 0, width: S, height: S)
        if rounded {
            cg.addPath(CGPath(roundedRect: bg, cornerWidth: S * 0.22, cornerHeight: S * 0.22, transform: nil))
            cg.clip()
        }
        cg.setFillColor(NSColor.black.cgColor); cg.fill(bg)
        cg.setFillColor(NSColor.white.cgColor)
        cg.addPath(starPath(cx: S * 0.5, cy: S * 0.5, scale: S / 100 * inset)); cg.fillPath()
        cg.setFillColor(NSColor(white: 1, alpha: 0.75).cgColor)
        let k = S / 100 * inset
        cg.addPath(starPath(cx: S * 0.5 + 28 * k, cy: S * 0.5 - 24 * k, scale: k * 0.2)); cg.fillPath()
    }
}

let fm = FileManager.default
try? fm.createDirectory(atPath: root + "/images/og", withIntermediateDirectories: true)
save(icon(32, rounded: true), "icons/favicon-32.png")
save(icon(180, rounded: false), "icons/apple-touch-icon.png")   // iOS rounds the corners itself
save(icon(192, rounded: true), "icons/icon-192.png")
save(icon(512, rounded: true), "icons/icon-512.png")
save(icon(512, rounded: false, inset: 0.72), "icons/icon-maskable-512.png")

// ---------- Link-preview image, 1200 x 630 ----------
func font(_ family: String, _ size: CGFloat, weight: NSFont.Weight) -> NSFont {
    let d = NSFontDescriptor(fontAttributes: [.family: family, .traits: [NSFontDescriptor.TraitKey.weight: weight]])
    if let f = NSFont(descriptor: d, size: size), f.familyName == family { return f }
    print("note: \(family) not found, using the system font")
    return NSFont.systemFont(ofSize: size, weight: weight)
}

func og(title: String, subtitle: String, photo: String, out: String) {
    let W = 1200, H = 630
    let rep = bitmap(W, H) { cg in
        cg.setFillColor(NSColor.black.cgColor); cg.fill(CGRect(x: 0, y: 0, width: W, height: H))
        // Photo on the right, fading into black on its left edge.
        if let img = NSImage(contentsOfFile: root + "/" + photo),
           let cgImg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) {
            let side = CGFloat(H)
            let r = CGRect(x: CGFloat(W) - side, y: 0, width: side, height: side)
            cg.saveGState()
            cg.translateBy(x: 0, y: CGFloat(H)); cg.scaleBy(x: 1, y: -1) // images draw upright
            let iw = CGFloat(cgImg.width), ih = CGFloat(cgImg.height), m = min(iw, ih)
            let crop = cgImg.cropping(to: CGRect(x: (iw - m) / 2, y: (ih - m) / 2, width: m, height: m))!
            cg.draw(crop, in: r)
            cg.restoreGState()
            let grad = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
                                  colors: [NSColor.black.cgColor, NSColor.black.withAlphaComponent(0).cgColor] as CFArray,
                                  locations: [0, 1])!
            cg.drawLinearGradient(grad, start: CGPoint(x: CGFloat(W) - side, y: 0),
                                  end: CGPoint(x: CGFloat(W) - side + 260, y: 0), options: [.drawsBeforeStartLocation])
        }
        // Star + name
        cg.setFillColor(NSColor.white.cgColor)
        cg.addPath(starPath(cx: 96, cy: 112, scale: 0.56)); cg.fillPath()
        NSGraphicsContext.current = NSGraphicsContext(cgContext: cg, flipped: true)
        let brand: [NSAttributedString.Key: Any] = [.font: font("Funnel Display", 34, weight: .medium), .foregroundColor: NSColor.white]
        NSAttributedString(string: "Night Archive", attributes: brand).draw(at: CGPoint(x: 136, y: 92))
        let t: [NSAttributedString.Key: Any] = [.font: font("Funnel Display", 72, weight: .medium), .foregroundColor: NSColor.white, .kern: -1.5]
        NSAttributedString(string: title, attributes: t).draw(in: CGRect(x: 72, y: 250, width: 620, height: 200))
        let s: [NSAttributedString.Key: Any] = [.font: font("Funnel Sans", 30, weight: .regular), .foregroundColor: NSColor(white: 0.64, alpha: 1)]
        NSAttributedString(string: subtitle, attributes: s).draw(in: CGRect(x: 72, y: 470, width: 680, height: 100))
    }
    save(rep, out, jpeg: true)
}

og(title: "What's in your sky tonight?", subtitle: "Ranked for your telescope, sky and weather.",
   photo: "images/photos/m42.jpg", out: "images/og/night-archive.jpg")
