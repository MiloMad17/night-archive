/**
 * Small line icons for the Weather page: night sky, clouds, rain, wind,
 * humidity, temperature. Drawn by hand on a 24×24 grid, single colour
 * (currentColor), so they follow night and day mode like the text.
 *
 *   NAWxIcon.svg("partly", 20)        -> SVG string
 *   NAWxIcon.kind(clouds%, rain%)     -> "clear" | "mostlyClear" | "partly" | "cloudy" | "overcast" | "rain"
 *   <span data-wx-icon="wind"></span> -> filled in automatically
 */
(function () {
  // Shapes
  const CLOUD = "M6.5 19a4.5 4.5 0 0 1-.42-8.98 6 6 0 0 1 11.6 1.48A3.75 3.75 0 0 1 17.25 19H6.5z";
  const MOON = "M14.6 4.1A8 8 0 1 0 19.9 14.6 6.4 6.4 0 0 1 14.6 4.1z";
  const spark = (x, y, r) => "M" + x + " " + (y - r) + "v" + 2 * r + "M" + (x - r) + " " + y + "h" + 2 * r;

  // A cloud drawn over something else hides what's behind it
  // (stroke width is divided by the scale so every line stays equally thick)
  const place = (t) => {
    if (!t) return "";
    const m = /scale\(([\d.]+)\)/.exec(t);
    return ' transform="' + t + '"' + (m ? ' stroke-width="' + (1.5 / +m[1]).toFixed(2) + '"' : "");
  };
  const cloud = (t) => '<path d="' + CLOUD + '" class="wx-i-fill"' + place(t) + "/>";
  const moon = (t) => '<path d="' + MOON + '"' + place(t) + "/>";

  const SHAPES = {
    clear: moon("translate(-1 1)") + '<path d="' + spark(19, 4.5, 1.6) + spark(21, 10, 1) + '"/>',
    mostlyClear: moon("translate(6 -1) scale(.62)") + cloud("translate(1 6.5) scale(.68)"),
    partly: moon("translate(9.5 -1.5) scale(.55)") + cloud("translate(-.5 2.5) scale(.9)"),
    cloudy: cloud(),
    overcast: cloud("translate(8 -2.5) scale(.62)") + cloud("translate(-1 2) scale(.92)"),
    rain: cloud("translate(0 -3)") + '<path d="M8 18.5l-1 2.5M12 18.5l-1 2.5M16 18.5l-1 2.5"/>',
    wind: '<path d="M3 8.5h10.5A2.5 2.5 0 1 0 11 6M3 12.5h15a3 3 0 1 1-3 3M3 16.5h6"/>',
    drop: '<path d="M12 3.5S6 10 6 14.5a6 6 0 0 0 12 0C18 10 12 3.5 12 3.5z"/><path d="M9.3 15a2.8 2.8 0 0 0 2.2 2.6"/>',
    temp: '<path d="M10 14.2V5.5a2 2 0 0 1 4 0v8.7a4 4 0 1 1-4 0z"/><path d="M12 9v6.5"/>',
    haze: '<path d="M4 8.5c2-1.3 4-1.3 6 0s4 1.3 6 0 3-1 4-.6M4 12.5c2-1.3 4-1.3 6 0s4 1.3 6 0 3-1 4-.6M4 16.5c2-1.3 4-1.3 6 0s4 1.3 6 0 3-1 4-.6"/>',
    seeing: '<path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M7 7l1.8 1.8M15.2 15.2 17 17M7 17l1.8-1.8M15.2 8.8 17 7"/>',
    aurora: '<path d="M3.5 18c3-6 5-10 8.5-10s5.5 4 8.5 10"/><path d="M6.5 18c2-3.6 3.5-6 5.5-6s3.5 2.4 5.5 6"/>',
    umbrella: '<path d="M3.5 12a8.5 8.5 0 0 1 17 0zM12 12v6.5a2 2 0 0 1-4 0M12 3.5V2.5"/>',
  };

  function svg(name, size) {
    const s = size || 20;
    return (
      '<svg class="wx-i wx-i-' + name + '" viewBox="0 0 24 24" width="' + s + '" height="' + s + '" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      (SHAPES[name] || SHAPES.cloudy) +
      "</svg>"
    );
  }

  function kind(clouds, rain) {
    if (rain >= 50) return "rain";
    if (clouds < 15) return "clear";
    if (clouds < 35) return "mostlyClear";
    if (clouds < 60) return "partly";
    if (clouds < 85) return "cloudy";
    return "overcast";
  }

  /** Fill every <span data-wx-icon="name" data-size="20"> on the page. */
  function fill(root) {
    (root || document).querySelectorAll("[data-wx-icon]").forEach((el) => {
      if (!el.firstChild) el.innerHTML = svg(el.dataset.wxIcon, +el.dataset.size || 20);
    });
  }

  window.NAWxIcon = { svg, kind, fill };
  fill();
})();
