/**
 * Zoom + pan for a photo.
 *  - Mouse wheel / two-finger scroll: zoom toward the pointer
 *  - Trackpad pinch (Chrome, Arc, Edge send it as ctrl+wheel; Safari as gesture events)
 *  - Touch pinch with two fingers on phones
 *  - Drag to move when zoomed, double-click to zoom in / reset
 * Usage: const z = NAZoom.attach(stageEl, imgEl, { onChange(scale) {} });
 */
(function () {
  const MIN = 1;
  const MAX = 8;

  function attach(stage, img, opts) {
    opts = opts || {};
    let s = 1, tx = 0, ty = 0;
    let drag = null;
    let moved = false;
    const pointers = new Map();
    let pinch = null;

    function clamp() {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      s = Math.min(MAX, Math.max(MIN, s));
      tx = Math.min(0, Math.max(w - w * s, tx));
      ty = Math.min(0, Math.max(h - h * s, ty));
    }

    function apply(animate) {
      clamp();
      img.style.transition = animate ? "transform 0.18s ease-out" : "none";
      img.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + s + ")";
      stage.classList.toggle("is-zoomed-in", s > 1.001);
      if (opts.onChange) opts.onChange(s);
    }

    // Zoom so the point (px, py) inside the stage stays under the pointer
    function zoomAt(factor, px, py, animate) {
      const ns = Math.min(MAX, Math.max(MIN, s * factor));
      tx = px - (px - tx) * (ns / s);
      ty = py - (py - ty) * (ns / s);
      s = ns;
      apply(animate);
    }

    function local(e) {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    function center() {
      return { x: stage.clientWidth / 2, y: stage.clientHeight / 2 };
    }

    /* Wheel: mouse wheel, two-finger scroll, and trackpad pinch (ctrlKey) */
    stage.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        let dy = e.deltaY;
        if (e.deltaMode === 1) dy *= 16; // lines → pixels
        if (e.deltaMode === 2) dy *= stage.clientHeight;
        const k = e.ctrlKey ? 0.012 : 0.0025; // pinch is gentler per event
        const p = local(e);
        zoomAt(Math.exp(-dy * k), p.x, p.y, false);
      },
      { passive: false }
    );

    /* Safari trackpad pinch */
    let gStart = 1;
    stage.addEventListener("gesturestart", (e) => {
      e.preventDefault();
      gStart = s;
    });
    stage.addEventListener("gesturechange", (e) => {
      e.preventDefault();
      const p = local(e);
      zoomAt((gStart * e.scale) / s, p.x, p.y, false);
    });
    stage.addEventListener("gestureend", (e) => e.preventDefault());

    /* Pointer: drag to pan, two fingers to pinch */
    stage.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      moved = false;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), s };
        drag = null;
      } else if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, tx, ty };
      }
    });

    stage.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, local(e));
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        zoomAt((pinch.s * dist) / pinch.dist / s, mid.x, mid.y, false);
        moved = true;
      } else if (drag) {
        const dx = e.clientX - drag.x;
        const dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        if (s > 1) {
          tx = drag.tx + dx;
          ty = drag.ty + dy;
          stage.classList.add("is-dragging");
          apply(false);
        }
      }
    });

    function end(e) {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        drag = null;
        stage.classList.remove("is-dragging");
      }
    }
    stage.addEventListener("pointerup", end);
    stage.addEventListener("pointercancel", end);

    /* Double-click: zoom in where you clicked, or back out */
    stage.addEventListener("dblclick", (e) => {
      e.preventDefault();
      const p = local(e);
      if (s > 1.05) reset();
      else zoomAt(2.5, p.x, p.y, true);
    });

    function reset() {
      s = 1;
      tx = 0;
      ty = 0;
      apply(true);
    }

    window.addEventListener("resize", () => apply(false));
    apply(false);

    return {
      zoomIn: () => zoomAt(1.5, center().x, center().y, true),
      zoomOut: () => zoomAt(1 / 1.5, center().x, center().y, true),
      reset,
      wasDragged: () => moved,
      scale: () => s,
    };
  }

  window.NAZoom = { attach };
})();
