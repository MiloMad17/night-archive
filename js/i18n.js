/**
 * Interface language. When Observatory → My sky → Language is "Español", every piece of
 * interface text on the page is swapped for its Spanish version (data/i18n-es.js),
 * including text the scripts draw later (a MutationObserver keeps watching).
 *
 * - Phrases of two or more words are replaced wherever they appear.
 * - Single words are replaced only when they are the whole text of an element
 *   ("Moon", "Clear"), so they never turn an English sentence into a mix.
 * - Wikipedia descriptions, object names and the Post-processing guide stay in English.
 */
(function () {
  let lang = "en";
  try {
    const s = JSON.parse(localStorage.getItem("nightArchive.settings")) || {};
    lang = s.lang || ((navigator.language || "").toLowerCase().startsWith("es") ? "es" : "en");
  } catch (e) {}
  window.NA_LANG = lang;
  const DICT = window.NIGHT_ARCHIVE_I18N_ES;
  if (lang !== "es" || !DICT) return;
  document.documentElement.lang = "es";

  const RULES = window.NIGHT_ARCHIVE_I18N_ES_RULES || [];
  const DATE_WORDS = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|June|July|August|September|October|November|December)$/;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exact = new Map();
  const phrases = [];
  Object.keys(DICT).forEach((k) => {
    if (/\s/.test(k.trim()) || DATE_WORDS.test(k)) phrases.push(k);
    else exact.set(k, DICT[k]);
    exact.set(k, DICT[k]);
  });
  phrases.sort((a, b) => b.length - a.length);
  const L = "A-Za-zÀ-ÿ";
  const big = new RegExp(
    phrases.map((p) => (/^[A-Za-z]/.test(p) ? "(?<![" + L + "])" : "") + esc(p) + (/[A-Za-z]$/.test(p) ? "(?![" + L + "])" : "")).join("|"),
    "g"
  );

  function tr(text) {
    const t = text.trim();
    if (!t || !/[A-Za-z]/.test(t)) return text;
    if (exact.has(t)) return text.replace(t, exact.get(t));
    let out = text.replace(big, (m) => DICT[m] || m);
    RULES.forEach(([re, to]) => (out = out.replace(re, to)));
    return out;
  }

  const SKIP = "script, style, textarea, code, pre, .d-text, .obj-text, .card-title, .d-title, .feature-title, .session-name, .proj-name, .obj-title, [data-no-i18n]";
  const guideMain = () => document.querySelector('[data-site-header][data-page="guide"]') && document.querySelector("main");
  function skip(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest(SKIP)) return true;
    const gm = guideMain();
    return !!(gm && gm.contains(el));
  }
  const ATTRS = ["aria-label", "title", "placeholder", "alt"];

  function translateTree(root) {
    if (root.nodeType === 3) {
      if (!skip(root.parentElement)) {
        const v = tr(root.nodeValue);
        if (v !== root.nodeValue) root.nodeValue = v;
      }
      return;
    }
    if (root.nodeType !== 1 || skip(root)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === 1 && skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    let n = root;
    do {
      if (n.nodeType === 3) {
        const v = tr(n.nodeValue);
        if (v !== n.nodeValue) n.nodeValue = v;
      } else {
        ATTRS.forEach((a) => {
          const old = n.getAttribute(a);
          if (old) {
            const v = tr(old);
            if (v !== old) n.setAttribute(a, v);
          }
        });
      }
    } while ((n = walker.nextNode()));
  }

  function start() {
    translateTree(document.body);
    document.title = tr(document.title);
    new MutationObserver((list) => {
      list.forEach((m) => {
        if (m.type === "characterData") translateTree(m.target);
        else if (m.type === "attributes") translateTree(m.target);
        else m.addedNodes.forEach(translateTree);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);

  window.NAi18n = { tr };
})();
