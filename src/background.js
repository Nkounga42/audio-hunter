// ─── Audio Hunter · Background Service Worker ───────────────────────────────
// Intercepte les requêtes réseau pour capturer les URLs audio en temps réel

const audioMimeTypes = [
  'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/ogg', 'audio/wav',
  'audio/webm', 'audio/aac', 'audio/flac', 'audio/x-m4a', 'audio/x-wav',
  'audio/x-aiff', 'audio/opus', 'audio/3gpp', 'audio/amr'
];

const audioExtensions = /\.(mp3|mp4|ogg|wav|webm|aac|flac|m4a|opus|aiff|amr|wma)(\?.*)?$/i;

// Map tabId -> Set of captured audio URLs
const capturedByTab = new Map();

// Intercept network responses to detect audio by Content-Type
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.type === 'xmlhttprequest' || details.type === 'media' || details.type === 'other') {
      const contentType = details.responseHeaders?.find(
        h => h.name.toLowerCase() === 'content-type'
      )?.value || '';

      const isAudio = audioMimeTypes.some(mt => contentType.toLowerCase().includes(mt))
        || audioExtensions.test(details.url);

      if (isAudio) {
        const tabId = details.tabId;
        if (!capturedByTab.has(tabId)) capturedByTab.set(tabId, new Map());

        const audioMap = capturedByTab.get(tabId);
        if (!audioMap.has(details.url)) {
          const entry = {
            url: details.url,
            mimeType: contentType || guessTypeFromUrl(details.url),
            source: 'network',
            timestamp: Date.now(),
            size: null
          };
          audioMap.set(details.url, entry);

          // Notify popup if open
          chrome.runtime.sendMessage({
            type: 'AUDIO_CAPTURED',
            tabId,
            audio: entry
          }).catch(() => {});
        }
      }
    }
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

function guessTypeFromUrl(url) {
  const match = url.match(/\.(mp3|mp4|ogg|wav|webm|aac|flac|m4a|opus|aiff|amr|wma)/i);
  if (match) return `audio/${match[1].toLowerCase()}`;
  return 'audio/unknown';
}

// Listen for messages from content scripts & popup
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

  // Content script found DOM audio sources
  if (msg.type === 'DOM_AUDIO_FOUND') {
    const tabId = sender.tab?.id;
    if (!tabId) return;

    if (!capturedByTab.has(tabId)) capturedByTab.set(tabId, new Map());
    const audioMap = capturedByTab.get(tabId);

    let added = 0;
    for (const item of msg.items) {
      if (!audioMap.has(item.url)) {
        audioMap.set(item.url, item);
        added++;
      }
    }

    if (added > 0) {
      chrome.runtime.sendMessage({ type: 'AUDIO_LIST_UPDATED', tabId }).catch(() => {});
    }

    sendResponse({ ok: true });
    return true;
  }

  // Popup requests the full audio list for a tab
  if (msg.type === 'GET_AUDIO_LIST') {
    const list = capturedByTab.has(msg.tabId)
      ? Array.from(capturedByTab.get(msg.tabId).values())
      : [];
    sendResponse({ list });
    return true;
  }

  // Helper: send message to tab, inject content script if no receiver
  async function sendMessageToTab(tabId, message) {
    return new Promise(async (resolve) => {
      chrome.tabs.sendMessage(tabId, message, async (res) => {
        if (chrome.runtime.lastError) {
          // No receiver — try injecting content script then resend
          try {
            console.warn('[AudioHunter] No content script in tab, injecting...', chrome.runtime.lastError.message);
            await chrome.scripting.executeScript({
              target: { tabId },
              files: ['src/content.js']
            });
            // small delay to let script register listener
            setTimeout(() => {
              chrome.tabs.sendMessage(tabId, message, (res2) => {
                if (chrome.runtime.lastError) {
                  console.error('[AudioHunter] sendMessage failed after inject', chrome.runtime.lastError.message);
                  resolve({ ok: false, error: chrome.runtime.lastError.message });
                } else {
                  resolve(res2 || { ok: true });
                }
              });
            }, 200);
          } catch (e) {
            console.error('[AudioHunter] inject failed', e);
            resolve({ ok: false, error: e.message });
          }
        } else {
          resolve(res || { ok: true });
        }
      });
    });
  }

  // Popup requests a scan (re-inject content script)
  if (msg.type === 'SCAN_TAB') {
    sendMessageToTab(msg.tabId, { type: 'SCAN_NOW' }).then(sendResponse);
    return true;
  }

  // Clear audio list for a tab
  if (msg.type === 'CLEAR_TAB') {
    capturedByTab.delete(msg.tabId);
    sendResponse({ ok: true });
    return true;
  }

  // Download a blob URL: inject downloader into the page
  if (msg.type === 'DOWNLOAD_BLOB') {
    sendMessageToTab(msg.tabId, {
      type: 'FETCH_BLOB',
      url: msg.url,
      filename: msg.filename
    }).then(sendResponse);
    return true;
  }

  // Download a regular URL via chrome.downloads
  if (msg.type === 'DOWNLOAD_URL') {
    chrome.downloads.download({
      url: msg.url,
      filename: msg.filename,
      saveAs: false
    }, (downloadId) => {
      sendResponse({ ok: true, downloadId });
    });
    return true;
  }
});

// Clean up when a tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  capturedByTab.delete(tabId);
});
