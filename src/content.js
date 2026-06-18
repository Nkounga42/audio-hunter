// ─── Audio Hunter · Content Script ──────────────────────────────────────────
// S'exécute dans la page, scanne le DOM et intercepte les blobs

(function () {
  'use strict';

  const audioExtRx = /\.(mp3|mp4|ogg|wav|webm|aac|flac|m4a|opus|aiff|amr|wma)(\?.*)?$/i;
  const audioMimeRx = /audio\/(mpeg|mp3|mp4|ogg|wav|webm|aac|flac|x-m4a|x-wav|opus|aiff|amr|3gpp)/i;

  // ── Blob URL interception via XMLHttpRequest override ──────────────────────
  // Injected script runs in page context to access blob object URLs
  function injectBlobInterceptor() {
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('src/injected.js');
    script.onload = () => script.remove();
    (document.head || document.documentElement).appendChild(script);
  }

  // ── DOM Scanner ────────────────────────────────────────────────────────────
  function scanDOM() {
    const items = [];
    const seen = new Set();

    function addItem(url, source, label, mimeType, dataAttrs, meta) {
      if (!url || seen.has(url)) return;
      seen.add(url);

      const isBlob = url.startsWith('blob:');
      const isData = url.startsWith('data:audio');

      if (!isBlob && !isData && !audioExtRx.test(url) && !audioMimeRx.test(mimeType || '')) return;

      items.push({
        url,
        source,
        label: label || extractLabel(url),
        mimeType: mimeType || guessType(url),
        dataAttrs: dataAttrs || {},
        // meta: thumbnail, titleText, author
        thumbnail: (meta && meta.thumbnail) || null,
        titleText: (meta && meta.titleText) || null,
        author: (meta && meta.author) || null,
        timestamp: Date.now(),
        size: null
      });
    }

    // 1. <audio> elements and their <source> children
    document.querySelectorAll('audio').forEach(el => {
      const src = el.src || el.currentSrc;
      const label = el.title || el.getAttribute('aria-label') || el.id || null;
      const mimeType = el.type || null;
      const dataAttrs = extractDataAttrs(el);
      const meta = extractMetadata(el);

      if (src) addItem(src, 'audio-tag', label, mimeType, dataAttrs, meta);

      el.querySelectorAll('source').forEach(s => {
        if (s.src) addItem(s.src, 'audio-source', label, s.type, dataAttrs, meta);
      });
    });

    // 2. <video> that carries audio streams
    document.querySelectorAll('video').forEach(el => {
      const src = el.src || el.currentSrc;
      const dataAttrs = extractDataAttrs(el);
      const meta = extractMetadata(el);
      if (src && (audioExtRx.test(src) || src.startsWith('blob:'))) {
        addItem(src, 'video-tag', el.title || el.id || null, el.type, dataAttrs, meta);
      }
      el.querySelectorAll('source').forEach(s => {
        if (s.src && (audioExtRx.test(s.src) || s.src.startsWith('blob:'))) {
          addItem(s.src, 'video-source', null, s.type, meta);
        }
      });
    });

    // 3. Any element with data-* attributes pointing to audio
    document.querySelectorAll('[data-src],[data-url],[data-audio],[data-file],[data-mp3],[data-stream],[data-media]').forEach(el => {
      const meta = extractMetadata(el);
      ['data-src', 'data-url', 'data-audio', 'data-file', 'data-mp3', 'data-stream', 'data-media'].forEach(attr => {
        const val = el.getAttribute(attr);
        if (val) addItem(val, `data-attr:${attr}`, el.title || el.textContent?.trim().slice(0, 40) || null, null, extractDataAttrs(el), meta);
      });
    });

    // 4. Scan all elements for blob: URLs in data-* attributes (e.g. data-v-*)
    document.querySelectorAll('*').forEach(el => {
      const meta = extractMetadata(el);
      for (const attr of el.attributes) {
        if (attr.name.startsWith('data-') && attr.value?.startsWith('blob:')) {
          addItem(attr.value, `data-attr:${attr.name}`, null, null, extractDataAttrs(el), meta);
        }
      }
    });

    // 5. <a> links pointing to audio files
    document.querySelectorAll('a[href]').forEach(el => {
      const href = el.href;
      if (audioExtRx.test(href)) {
        addItem(href, 'link', el.textContent?.trim().slice(0, 60) || null, null, {});
      }
    });

    // 6. Scan inline scripts for blob URL strings (heuristic)
    document.querySelectorAll('script:not([src])').forEach(script => {
      const blobMatches = script.textContent?.matchAll(/blob:https?:\/\/[^\s"'`,)]+/g) || [];
      for (const m of blobMatches) {
        addItem(m[0], 'script-inline', null, null, {});
      }
    });

    return items;
  }

  function extractDataAttrs(el) {
    const result = {};
    for (const attr of el.attributes) {
      if (attr.name.startsWith('data-')) {
        result[attr.name] = attr.value;
      }
    }
    return result;
  }

  // Extract nearby metadata: thumbnail image, title text, author
  function extractMetadata(el) {
    try {
      const meta = { thumbnail: null, titleText: null, author: null };

      // Prefer nearest row/entry ancestor
      const container = el.closest('tr, article, li, .item, .card') || el.parentElement;

      if (container) {
        const img = container.querySelector('img');
        if (img && img.src) meta.thumbnail = img.src;

        // Title heuristics: elements often in p, h1-3, .title
        const titleEl = container.querySelector('h1,h2,h3,.title,.name,p');
        if (titleEl && titleEl.textContent) meta.titleText = titleEl.textContent.trim();

        // Author heuristics: link to profile or first small link
        const authorEl = container.querySelector('a[rel="author"], a[href*="/user"], a[href*="/author"], a[href^="/"], .author');
        if (authorEl && authorEl.textContent) meta.author = authorEl.textContent.trim();
      }

      // Fallbacks: check element itself
      if (!meta.titleText) {
        const t = el.getAttribute('data-title') || el.getAttribute('title') || el.getAttribute('aria-label') || el.textContent;
        if (t) meta.titleText = t.trim().slice(0, 200);
      }

      return meta;
    } catch (e) {
      return { thumbnail: null, titleText: null, author: null };
    }
  }

  function extractLabel(url) {
    try {
      const u = new URL(url);
      const parts = u.pathname.split('/').filter(Boolean);
      return parts[parts.length - 1] || url.slice(0, 40);
    } catch {
      return url.slice(0, 40);
    }
  }

  function guessType(url) {
    const m = url.match(/\.(mp3|mp4|ogg|wav|webm|aac|flac|m4a|opus|aiff|amr|wma)/i);
    if (m) return `audio/${m[1].toLowerCase()}`;
    if (url.startsWith('blob:')) return 'audio/blob';
    return 'audio/unknown';
  }

  // ── Blob downloader (called by background when popup clicks download) ──────
  async function fetchAndDownloadBlob(url, filename) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const dataUrl = await blobToDataUrl(blob);
      return { ok: true, dataUrl, mimeType: blob.type };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  // ── Mutation Observer: watch for dynamic DOM changes ──────────────────────
  let scanTimeout = null;
  const observer = new MutationObserver(() => {
    clearTimeout(scanTimeout);
    scanTimeout = setTimeout(runScan, 800);
  });
  observer.observe(document.body || document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['src', 'data-src', 'data-url', 'data-audio']
  });

  function runScan() {
    const items = scanDOM();
    if (items.length > 0) {
      chrome.runtime.sendMessage({ type: 'DOM_AUDIO_FOUND', items });
    }
  }

  // ── Listen for injected script via postMessage ────────────────────────────
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== '__audioHunter_injected') return;
    
    const { url, mimeType, audioSource } = e.data;
    if (url) {
      const items = [{
        url,
        source: audioSource || 'blob',
        label: e.data.title || url.slice(0, 40),
        mimeType: mimeType || 'audio/unknown',
        dataAttrs: {},
        thumbnail: null,
        titleText: null,
        author: null,
        timestamp: Date.now(),
        size: null
      }];
      chrome.runtime.sendMessage({ type: 'DOM_AUDIO_FOUND', items }).catch(() => {});
    }
  });

  // ── Listen for background messages ────────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === 'SCAN_NOW') {
      runScan();
      sendResponse({ ok: true });
      return true;
    }

    if (msg.type === 'FETCH_BLOB') {
      fetchAndDownloadBlob(msg.url, msg.filename).then(sendResponse);
      return true; // async
    }
  });

  // ── Initial scan after page load ─────────────────────────────────────────
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(runScan, 500);
  } else {
    window.addEventListener('DOMContentLoaded', () => setTimeout(runScan, 500));
  }
  // Also scan after full load (media elements may appear later)
  window.addEventListener('load', () => setTimeout(runScan, 1200));

  injectBlobInterceptor();
})();
