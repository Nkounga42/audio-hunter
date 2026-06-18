// ─── Audio Hunter · Injected Script (page context) ──────────────────────────
// Runs in the actual page context (not extension sandbox) to intercept
// blob URLs created by the page's own JS (MediaSource, URL.createObjectURL, etc.)

(function () {
  'use strict';

  const audioMimeRx = /audio\/(mpeg|mp3|mp4|ogg|wav|webm|aac|flac|x-m4a|x-wav|opus|aiff|amr)|video\/(mp4|webm)/i;

  // ── Intercept URL.createObjectURL ─────────────────────────────────────────
  const _createObjectURL = URL.createObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    const url = _createObjectURL(obj);

    let mimeType = '';
    let isAudio = false;

    if (obj instanceof Blob || obj instanceof File) {
      mimeType = obj.type || '';
      isAudio = audioMimeRx.test(mimeType);
    } else if (obj instanceof MediaSource) {
      // MediaSource blobs are often audio/video streams
      isAudio = true;
      mimeType = 'audio/blob-mediasource';
    }

    if (isAudio || url) {
      // Post to content script via postMessage
      window.postMessage({
        source: '__audioHunter_injected',
        url, mimeType, audioSource: 'createObjectURL'
      }, '*');
    }

    return url;
  };

  // ── Intercept HTMLMediaElement.src setter ─────────────────────────────────
  const mediaProto = HTMLMediaElement.prototype;
  const _srcDescriptor = Object.getOwnPropertyDescriptor(mediaProto, 'src');

  if (_srcDescriptor && _srcDescriptor.set) {
    Object.defineProperty(mediaProto, 'src', {
      get: _srcDescriptor.get,
      set(val) {
        _srcDescriptor.set.call(this, val);
        if (val && (val.startsWith('blob:') || /\.(mp3|wav|ogg|aac|flac|m4a|webm|opus)/i.test(val))) {
          window.postMessage({
            source: '__audioHunter_injected',
            url: val,
            tagName: this.tagName,
            title: this.title || this.getAttribute('aria-label') || '',
            mimeType: this.type || '',
            audioSource: 'media-src'
          }, '*');
        }
      },
      configurable: true
    });
  }

  // ── Intercept fetch() for audio responses ────────────────────────────────
  const _fetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await _fetch.apply(this, args);

    try {
      const ct = response.headers.get('content-type') || '';
      if (audioMimeRx.test(ct)) {
        const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        window.postMessage({
          source: '__audioHunter_injected',
          url, mimeType: ct, audioSource: 'fetch'
        }, '*');
      }
    } catch (_) {}

    return response;
  };

  // ── Intercept XMLHttpRequest for audio ───────────────────────────────────
  const _XHROpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__ahUrl = url;
    return _XHROpen.apply(this, arguments);
  };

  const _XHRSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener('load', function () {
      const ct = this.getResponseHeader('content-type') || '';
      if (audioMimeRx.test(ct) && this.__ahUrl) {
        window.postMessage({
          source: '__audioHunter_injected',
          url: this.__ahUrl, mimeType: ct, audioSource: 'xhr'
        }, '*');
      }
    });
    return _XHRSend.apply(this, arguments);
  };

})();
