/**
 * "Share tonight": draws one picture of tonight (top pick, two more, Moon, darkness and,
 * if it loads in time, the weather) for WhatsApp or an Instagram story, then opens the
 * phone's share sheet or downloads it. Only the place name is shown, never coordinates.
 */
(function () {
  const S = window.NAStore;
  const U = window.NAUI;
  const W = 1080, H = 1350;
  const es = window.NA_LANG === "es";
  const T = (x) => (window.NAi18n ? window.NAi18n.tr(x) : x); // Spanish when the site is in Spanish

  const loadImg = (src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  /** Draw an image cropped to fill the box (like CSS object-fit: cover), with rounded corners. */
  function cover(ctx, img, x, y, w, h, r) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = "#0b0b0d";
    ctx.fillRect(x, y, w, h);
    if (img) {
      const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
      ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    }
    ctx.restore();
  }

  function star(ctx, cx, cy, s) {
    const p = (x, y) => [cx + (x - 50) * s, cy + (y - 50) * s];
    ctx.beginPath();
    ctx.moveTo(...p(50, 12));
    ctx.quadraticCurveTo(...p(55, 45), ...p(84, 50));
    ctx.quadraticCurveTo(...p(55, 55), ...p(50, 88));
    ctx.quadraticCurveTo(...p(45, 55), ...p(16, 50));
    ctx.quadraticCurveTo(...p(45, 45), ...p(50, 12));
    ctx.fill();
  }

  function fit(ctx, text, max) {
    if (ctx.measureText(text).width <= max) return text;
    while (text.length > 3 && ctx.measureText(text + "…").width > max) text = text.slice(0, -1);
    return text + "…";
  }

  async function weatherTonight(st) {
    if (!window.NAWeather) return null;
    try {
      const list = await Promise.race([window.NAWeather.week(st.lat, st.lon, 1), new Promise((_, no) => setTimeout(() => no(), 4000))]);
      return list && list[0] && list[0].dateStr === st.date ? list[0] : null;
    } catch (e) {
      return null;
    }
  }

  async function draw() {
    const sky = S.sky();
    const st = S.get();
    const night = sky.night;
    const list = sky.results.filter((r) => !r.target.nophoto).slice(0, 3);
    if (night.level === "none" || !list.length) return null;
    await document.fonts.ready;
    const [wx, ...imgs] = await Promise.all([weatherTonight(st), ...list.map((r) => loadImg("images/photos/" + r.target.id + ".jpg"))]);

    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    const PAD = 72;
    const muted = "#a3a3a3";

    // brand
    ctx.fillStyle = "#fff";
    star(ctx, PAD + 18, 96, 0.42);
    ctx.font = '500 32px "Funnel Display", sans-serif';
    ctx.textBaseline = "middle";
    ctx.fillText("Night Archive", PAD + 52, 98);

    // title
    const place = /\d°/.test(st.place) ? "" : st.place;
    const when = T(U.fmtNight(st.date));
    ctx.textBaseline = "alphabetic";
    ctx.font = '500 76px "Funnel Display", sans-serif';
    ctx.fillText(fit(ctx, when + (place ? (es ? " desde " : " from ") + place : ""), W - 2 * PAD), PAD, 236);
    ctx.font = '400 34px "Funnel Sans", sans-serif';
    ctx.fillStyle = muted;
    const facts = [
      new Date(st.date + "T12:00:00").toLocaleDateString(window.NA_LANG === "es" ? "es-ES" : "en-GB", { weekday: "long", day: "numeric", month: "long" }),
      (es ? "Oscuro " : "Dark ") + U.fmtTime(night.darkStart) + "–" + U.fmtTime(night.darkEnd),
      (es ? "Luna " : "Moon ") + Math.round(night.moonFraction * 100) + "%",
    ];
    ctx.fillText(fit(ctx, facts.join(" · "), W - 2 * PAD), PAD, 292);
    if (wx) {
      ctx.fillStyle = "#fff";
      ctx.font = '500 34px "Funnel Sans", sans-serif';
      const dew = wx.dew && wx.dew.firstWet ? " · " + (es ? (wx.dew.worst === 3 ? "escarcha" : "rocío") + " desde las " : (wx.dew.worst === 3 ? "frost" : "dew") + " from ") + U.fmtTime(wx.dew.firstWet) : "";
      ctx.fillText(fit(ctx, (es ? "Tiempo " : "Weather ") + wx.rating + "/10 · " + T(wx.verdict.label) + dew, W - 2 * PAD), PAD, 344);
    }

    // top pick
    const top = list[0];
    const y0 = 396;
    cover(ctx, imgs[0], PAD, y0, W - 2 * PAD, 520, 28);
    const grad = ctx.createLinearGradient(0, y0 + 320, 0, y0 + 520);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.85)");
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(PAD, y0, W - 2 * PAD, 520, 28);
    ctx.clip();
    ctx.fillStyle = grad;
    ctx.fillRect(PAD, y0 + 320, W - 2 * PAD, 200);
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.font = '500 52px "Funnel Display", sans-serif';
    ctx.fillText(fit(ctx, top.target.name, W - 2 * PAD - 64), PAD + 32, y0 + 450);
    ctx.font = '400 32px "Funnel Sans", sans-serif';
    ctx.fillStyle = "#e2e2e2";
    const win = (r) => (r.winStart >= 0 ? U.fmtTime(night.samples[r.winStart].t) + "–" + U.fmtTime(night.samples[r.winEnd].t) : "");
    ctx.fillText((es ? "La mejor · " : "Top pick · ") + win(top), PAD + 32, y0 + 494);

    // two more
    let y = y0 + 520 + 40;
    list.slice(1).forEach((r, i) => {
      cover(ctx, imgs[i + 1], PAD, y, 168, 126, 18);
      ctx.fillStyle = "#fff";
      ctx.font = '500 40px "Funnel Display", sans-serif';
      ctx.fillText(fit(ctx, r.target.name, W - 2 * PAD - 200), PAD + 200, y + 56);
      ctx.font = '400 30px "Funnel Sans", sans-serif';
      ctx.fillStyle = muted;
      ctx.fillText(win(r), PAD + 200, y + 100);
      y += 126 + 24;
    });

    return new Promise((resolve) => c.toBlob(resolve, "image/png"));
  }

  async function share(btn) {
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = "Making the picture…";
    try {
      const blob = await draw();
      if (!blob) {
        U.toast("Nothing to share: no darkness tonight here");
        return;
      }
      const file = new File([blob], "night-archive-" + S.get().date + ".png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Tonight's sky" });
          return;
        } catch (e) {
          if (e && e.name === "AbortError") return;
        }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 500);
      U.toast("Picture saved. Send it on WhatsApp or post it as a story");
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-share-night]");
    if (b) share(b);
  });

  window.NAShareCard = { draw };
})();
