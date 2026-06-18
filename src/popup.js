// ─── Audio Hunter · Popup Script ─────────────────────────────────────────────

const $ = id => document.getElementById(id);

let allAudio = [];
let currentFilter = 'all';
let searchQuery = '';
let currentTabId = null;
let activeAudio = null; // currently playing HTMLAudioElement

// ── Type helpers ──────────────────────────────────────────────────────────────

function mimeToExt(mime) {
  if (!mime) return 'audio';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('aac')) return 'aac';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('opus')) return 'opus';
  return 'audio';
}

function typeClass(mimeType, url) {
  if (url?.startsWith('blob:')) return 'type-blob';
  if (!mimeType || mimeType === 'audio/unknown') return 'type-unknown';
  const m = mimeType.toLowerCase();
  if (m.includes('mp3') || m.includes('mpeg')) return 'type-mp3';
  if (m.includes('wav')) return 'type-wav';
  if (m.includes('ogg') || m.includes('opus')) return 'type-ogg';
  if (m.includes('webm') || m.includes('mp4')) return 'type-webm';
  return 'type-unknown';
}

function typeEmoji(mimeType, url) {
  if (url?.startsWith('blob:')) {
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18" aria-hidden="true">
        <path d="M21 8v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8" />
        <polyline points="3 8 12 3 21 8" />
        <rect x="7" y="13" width="10" height="6" rx="2" />
      </svg>`;
  }
  return `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18" aria-hidden="true">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>`;
}

function sourceTag(item) {
  const src = item.source || '';
  if (item.url?.startsWith('blob:')) return { cls: 'tag-blob', label: 'BLOB' };
  if (src === 'network') return { cls: 'tag-net', label: 'RÉSEAU' };
  if (src.startsWith('data-attr')) return {
    cls:
      'tag-dom', label: 'data-*'
  };
  if (src === 'audio-tag') return { cls: 'tag-dom', label: '<audio>' };
  if (src === 'audio-source') return { cls: 'tag-dom', label: '<source>' };
  if (src === 'video-tag') return { cls: 'tag-dom', label: '<video>' };
  if (src === 'script-inline') return { cls: 'tag-dom', label: 'JS' };
  return { cls: 'tag-source', label: src || 'DOM' };
}

function shortUrl(url) {
  if (!url) return '';
  if (url.startsWith('blob:')) {
    const id = url.replace('blob:', '').split('/').pop();
    return `blob: …/${id.slice(0, 16)}…`;
  }
  try {
    const u = new URL(url);
    return (u.hostname + u.pathname).slice(0, 55);
  } catch {
    return url.slice(0, 55);
  }
}

function buildFilename(item, index) {
  const ext = mimeToExt(item.mimeType);
  // Prefer explicit titleText then label, include author if present
  const title = (item.titleText || item.label || '').trim();
  const author = (item.author || '').trim();
  if (title && !title.includes('blob:')) {
    const safeTitle = title.replace(/[^a-z0-9_\-. ]/gi, '_');
    if (author) {
      const safeAuthor = author.replace(/[^a-z0-9_\-. ]/gi, '_');
      return `${safeTitle} - ${safeAuthor}.${ext}`;
    }
    return `${safeTitle}.${ext}`;
  }
  if (!item.url?.startsWith('blob:')) {
    try {
      const u = new URL(item.url);
      const name = u.pathname.split('/').pop();
      if (name && name.includes('.')) return name;
    } catch (_) { }
  }
  return `audio-${index + 1}.${ext}`;
}

// ── Filter ────────────────────────────────────────────────────────────────────

function filteredList() {
  let list = allAudio;

  if (currentFilter === 'blob') {
    list = list.filter(a => a.url?.startsWith('blob:'));
  } else if (currentFilter === 'dom') {
    list = list.filter(a => a.source && a.source !== 'network' && !a.url?.startsWith('blob:'));
  } else if (currentFilter === 'network') {
    list = list.filter(a => a.source === 'network');
  }

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(a =>
      a.url?.toLowerCase().includes(q) ||
      a.label?.toLowerCase().includes(q) ||
      a.mimeType?.toLowerCase().includes(q) ||
      a.source?.toLowerCase().includes(q)
    );
  }

  return list;
}

// ── Render list ───────────────────────────────────────────────────────────────

function render() {
  const list = filteredList();
  const container = $('list');

  // B 
  $('status-count').textContent = `${allAudio.length} fichier(s)`;
  $('btn-dl-all-top').disabled = allAudio.length === 0;

  if (list.length === 0) {
    container.innerHTML = `<div class="empty" id="empty-state">

      <div class="empty-icon"><svg xmlns="http://www.w3.org/2000/svg" width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-headphone-off-icon lucide-headphone-off"><path d="M21 14h-1.343"/><path d="M9.128 3.47A9 9 0 0 1 21 12v3.343"/><path d="m2 2 20 20"/><path d="M20.414 20.414A2 2 0 0 1 19 21h-1a2 2 0 0 1-2-2v-3"/><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 2.636-6.364"/></svg></div>
      <h2>${allAudio.length === 0 ? 'Aucun audio détecté' : 'Aucun résultat'}</h2>
      <a href="/https://wavs.com/" ><svg width="78" height="24" viewBox="0 0 78 24" fill="none" xmlns="http://www.w3.org/2000/svg" width="w-14" height="w-14" ><g clip-path="url(#clip0_14793_515)"><path fill-rule="evenodd" clip-rule="evenodd" d="M75.119 0.790244V2.72898H75.5201V1.99668H75.7418L76.2802 2.72898H76.7341L76.1641 1.944C76.2978 1.90537 76.3981 1.85444 76.4649 1.79122C76.5318 1.728 76.5758 1.66127 76.5969 1.59102C76.618 1.51727 76.6285 1.45405 76.6285 1.40137C76.6285 1.22927 76.5916 1.10107 76.5177 1.01678C76.4438 0.928976 76.3382 0.869268 76.201 0.837659C76.0673 0.806049 75.9037 0.790244 75.7101 0.790244H75.119ZM75.7999 1.69112H75.5201V1.11161H75.7735C75.9072 1.11161 76.0163 1.13093 76.1007 1.16956C76.1852 1.2082 76.2274 1.28722 76.2274 1.40663C76.2274 1.49795 76.194 1.5682 76.1271 1.61737C76.0602 1.66654 75.9512 1.69112 75.7999 1.69112Z" fill="currentColor"></path> <path fill-rule="evenodd" clip-rule="evenodd" d="M75.119 3.50341C75.3407 3.59824 75.5782 3.64566 75.8315 3.64566C76.0849 3.64566 76.3206 3.59824 76.5388 3.50341C76.7605 3.40859 76.954 3.27863 77.1194 3.11356C77.2883 2.94498 77.4203 2.75181 77.5153 2.53405C77.6103 2.31278 77.6578 2.07746 77.6578 1.8281C77.6578 1.57522 77.6103 1.33815 77.5153 1.11688C77.4203 0.89561 77.2883 0.702439 77.1194 0.537366C76.954 0.368781 76.7605 0.237073 76.5388 0.142244C76.3206 0.0474146 76.0849 0 75.8315 0C75.5782 0 75.3407 0.0474146 75.119 0.142244C74.9008 0.237073 74.7073 0.368781 74.5384 0.537366C74.373 0.702439 74.2428 0.89561 74.1478 1.11688C74.0528 1.33815 74.0053 1.57522 74.0053 1.8281C74.0053 2.07746 74.0528 2.31278 74.1478 2.53405C74.2428 2.75181 74.373 2.94498 74.5384 3.11356C74.7073 3.27863 74.9008 3.40859 75.119 3.50341ZM76.4121 3.20839C76.2327 3.28566 76.0391 3.32429 75.8315 3.32429C75.6239 3.32429 75.4286 3.28566 75.2456 3.20839C75.0662 3.13112 74.9078 3.024 74.7706 2.88702C74.6334 2.74654 74.5261 2.58673 74.4486 2.40761C74.3712 2.22498 74.3325 2.03181 74.3325 1.8281C74.3325 1.62088 74.3712 1.42771 74.4486 1.24859C74.5261 1.06595 74.6334 0.906146 74.7706 0.769171C74.9078 0.628683 75.0662 0.519805 75.2456 0.442537C75.4286 0.361756 75.6239 0.321366 75.8315 0.321366C76.0391 0.321366 76.2327 0.361756 76.4121 0.442537C76.5951 0.519805 76.7552 0.628683 76.8924 0.769171C77.0297 0.906146 77.137 1.06595 77.2144 1.24859C77.2918 1.42771 77.3305 1.62088 77.3305 1.8281C77.3305 2.03181 77.2918 2.22498 77.2144 2.40761C77.137 2.58673 77.0297 2.74654 76.8924 2.88702C76.7552 3.024 76.5951 3.13112 76.4121 3.20839Z" fill="currentColor"></path> <path d="M74.1223 7.57084C74.5974 3.24487 71.0856 0.655723 66.0555 0.655723C65.1734 0.653463 64.2931 0.737768 63.4275 0.907407L58.0695 11.1496C59.2244 12.71 61.1919 13.5441 62.9182 14.2759C64.7675 15.0599 66.3399 15.7266 66.3399 17.0429C66.3399 18.0852 65.486 18.6221 64.3166 18.6221C62.7959 18.6221 62.1015 17.7697 62.2276 16.3483H55.6788C55.1403 21.1475 58.8748 23.4849 64.1876 23.4849C69.7262 23.4849 73.0462 20.4851 73.0462 16.506C73.0462 12.6639 69.7912 11.1473 67.1459 9.9147C65.3351 9.07097 63.8099 8.36033 63.8099 7.12795C63.8099 6.1179 64.601 5.51796 65.7083 5.51796C66.9733 5.51796 67.6694 6.30651 67.4489 7.57084H74.1223Z" fill="currentColor"></path> <path d="M38.2452 1.0041H44.8553L47.0714 17.045L54.9489 1.0041H61.5614L49.9182 23.2649H42.0097L38.2452 1.0041Z" fill="currentColor"></path> <path d="M35.5924 1.0041H36.6577L40.3926 23.2649H34.2842L33.7167 19.6335H25.8062L25.7621 19.6296L28.2383 14.929H32.9885L31.918 7.94156L35.5924 1.0041Z" fill="currentColor"></path> <path d="M0 1.0041H6.70624L6.64302 16.2236L12.8108 1.0041H19.6131L20.2992 15.2904L27.4452 1.0041H33.8644L22.0768 23.2649H15.3119L14.6463 9.59299L9.07902 23.2649H1.45437L0 1.0041Z" fill="currentColor"></path></g> <defs><clipPath id="clip0_14793_515"><rect width="78" height="24" fill="white"></rect></clipPath></defs></svg></a>
      <p>${allAudio.length === 0
        ? 'Cliquez sur <strong>Scanner</strong> pour analyser la page,<br>ou lancez la lecture d\'un audio sur le site.'
        : 'Essayez un autre filtre ou effacez la recherche.'
      }</p>
    </div>`;
    return;
  }

  container.innerHTML = '';

  list.forEach((item, idx) => {
    const tag = sourceTag(item);
    const tc = typeClass(item.mimeType, item.url);
    const emoji = typeEmoji(item.mimeType, item.url);
    const filename = buildFilename(item, idx);
    const isBlob = item.url?.startsWith('blob:');

    const hasAttrs = item.dataAttrs && Object.keys(item.dataAttrs).length > 0;

    const card = document.createElement('div');
    card.className = 'audio-card';
    card.dataset.index = idx;
    const hasThumb = Boolean(item.thumbnail);
    const thumbHtml = hasThumb ? `<img class="card-thumb" src="${item.thumbnail}" alt="thumb"/>` : '';
    const iconHtml = hasThumb ? '' : `<div class="card-type-icon ${tc}">${emoji}</div>`;
    const displayTitle = item.titleText || item.label || filename;
    const authorHtml = item.author ? `<span class="meta-author">${item.author}</span>` : '';

    card.innerHTML = `
    <div class="card-top${hasThumb ? '' : ' card-no-thumb'}">
        <button class="action-btn action-play" id="play-${idx}" title="Écouter"> 
          ${iconHtml}
          ${thumbHtml}
        </button>
        <div class="card-info">
          <div class="card-name" title="${displayTitle}">${displayTitle}</div>
          <div class="card-meta">
            <span class="tag tag-source">${mimeToExt(item.mimeType).toUpperCase()}</span>
            <span class="tag ${tag.cls}">${tag.label}</span>
            ${authorHtml}
            ${item.size ? `<span style="font-size:10px;color:var(--muted)">${formatSize(item.size)}</span>` : ''}
          </div>
        </div>
        
          <div class="card-actions">
          <button class="action-btn action-download" id="dl-${idx}" title="Télécharger">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
          </svg> 
          </button>
          <button class="action-btn action-copy" id="copy-${idx}" title="Copier l'URL">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-copy-icon lucide-copy"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg></button>
        </div>
        
        <div class="prog-wrap" id="prog-wrap-${idx}" style="display:none;margin-top:8px">
          <div class="prog" id="prog-${idx}" style="width:0%;height:6px;background:var(--accent);border-radius:4px"></div>
        </div>
      </div> 
    `;

    container.appendChild(card);

    // Play button
    $(`play-${idx}`).addEventListener('click', () => togglePlay(item, idx));

    // Download button
    $(`dl-${idx}`).addEventListener('click', () => downloadItem(item, idx, filename));

    // Copy button
    $(`copy-${idx}`).addEventListener('click', () => {
      navigator.clipboard.writeText(item.url).then(() => {
        const btn = $(`copy-${idx}`);
        btn.textContent = '✓';
        btn.classList.add('done');
        setTimeout(() => {
          btn.textContent = '⎘';
          btn.classList.remove('done');
        }, 1500);
      });
    });
  });
}

// ── Audio preview ─────────────────────────────────────────────────────────────

let currentPlayingIdx = null;

function togglePlay(item, idx) {
  const btn = $(`play-${idx}`);
  const card = document.querySelector(`.audio-card[data-index="${idx}"]`);

  if (activeAudio && !activeAudio.paused) {
    activeAudio.pause();
    // Remove playing class from all cards
    document.querySelectorAll('.audio-card.playing').forEach(c => c.classList.remove('playing'));
    // Restore previous button text
    if (currentPlayingIdx !== null) {
      const prevBtn = $(`play-${currentPlayingIdx}`);
    }
    if (activeAudio._src === item.url) {
      activeAudio = null;
      currentPlayingIdx = null;
      return;
    }
  }

  const audio = new Audio(item.url);
  audio._src = item.url;
  activeAudio = audio;
  currentPlayingIdx = idx;

  // Add playing class to current card
  if (card) card.classList.add('playing');

  audio.play().catch(() => {
    if (card) card.classList.remove('playing');
    setStatus('Lecture impossible (blob expiré ou CORS)', true);
  });

  audio.onended = () => { 
    if (card) card.classList.remove('playing');
  };
}

// ── Download ──────────────────────────────────────────────────────────────────

async function downloadItem(item, idx, filename) {
  const btn = $(`dl-${idx}`);
  const progWrap = $(`prog-wrap-${idx}`)  ;
  const progFill = $(`prog-${idx}`);

  btn.disabled = true;
  btn.innerHTML = '<span id="scan-icon" ><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-refresh-cw-icon lucide-refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg></span> ';
  progWrap.style.display = 'block';
  progFill.style.width = '10%';
  setStatus(`Téléchargement: ${filename}…`);

  try {
    if (item.url.startsWith('blob:')) {
      // Ask content script to fetch the blob
      progFill.style.width = '40%';
      const res = await sendToBackground({ type: 'DOWNLOAD_BLOB', tabId: currentTabId, url: item.url, filename });

      if (res?.ok && res.dataUrl) {
        progFill.style.width = '80%';
        // Trigger download from data URL
        const a = document.createElement('a');
        a.href = res.dataUrl;
        a.download = filename;
        a.click();
        progFill.style.width = '100%';
        btn.textContent = '✓ Fait';
        btn.classList.add('done');
        setStatus(`✓ ${filename} téléchargé`);
      } else {
        throw new Error(res?.error || 'Blob inaccessible');
      }
    } else {
      progFill.style.width = '50%';
      await sendToBackground({ type: 'DOWNLOAD_URL', tabId: currentTabId, url: item.url, filename });
      progFill.style.width = '100%';
      btn.textContent = '✓ Fait';
      btn.classList.add('done');
      setStatus(`✓ ${filename} téléchargé`);
    }
  } catch (err) {
    btn.textContent = '⬇ Réessayer';
    btn.disabled = false;
    btn.classList.remove('done');
    progFill.style.width = '0%';
    setStatus(`Erreur: ${err.message}`, true);
    console.error('[AudioHunter] Download failed', err);
  } finally {
    setTimeout(() => { progWrap.style.display = 'none'; }, 1500);
  }
}

async function downloadAll() {
  const list = filteredList();
  setStatus(`Téléchargement de ${list.length} fichiers…`);
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const filename = buildFilename(item, i);
    try {
      if (item.url.startsWith('blob:')) {
        const res = await sendToBackground({ type: 'DOWNLOAD_BLOB', tabId: currentTabId, url: item.url, filename });
        if (res?.ok && res.dataUrl) {
          const a = document.createElement('a');
          a.href = res.dataUrl;
          a.download = filename;
          a.click();
          await delay(300);
        }
      } else {
        await sendToBackground({ type: 'DOWNLOAD_URL', tabId: currentTabId, url: item.url, filename });
        await delay(300);
      }
    } catch (e) {
      console.warn('[AudioHunter] Skipped', item.url, e);
    }
  }
  setStatus(`✓ ${list.length} téléchargements lancés`);
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function sendToBackground(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, resolve);
  });
}

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

function setStatus(msg, isError = false) {
  const dot = $('status-dot');
  const txt = $('status-text');
  txt.textContent = msg;
  if (!isError) {
    setTimeout(() => {
      txt.textContent = 'En écoute…';
    }, 3000);
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  currentTabId = tab.id;

  // Show current tab URL
  try {
    const u = new URL(tab.url);
    $('page-url').textContent = u.hostname;
  } catch {
    console.log(tab.url?.slice(0, 30) || '…');
  }

  // Load existing captured audio
  const res = await sendToBackground({ type: 'GET_AUDIO_LIST', tabId: currentTabId });
  allAudio = res?.list || [];
  render();
  setStatus(allAudio.length > 0 ? 'En écoute…' : 'Scan en cours…');

  // Auto-scan on load
  await performScan();
}

// ── Auto scan function ───────────────────────────────────────────────────────

async function performScan() {
  const btn = $('btn-scan');
  const icon = $('scan-icon');
  btn.disabled = true;
  icon.classList.add('spin');
  setStatus('Scan en cours…');

  await sendToBackground({ type: 'SCAN_TAB', tabId: currentTabId });
  await delay(800);

  const res = await sendToBackground({ type: 'GET_AUDIO_LIST', tabId: currentTabId });
  allAudio = res?.list || [];
  render();

  btn.disabled = false;
  icon.classList.remove('spin');
  setStatus(allAudio.length > 0 ? `${allAudio.length} audio(s) détecté(s)` : 'Aucun audio trouvé');
}

// ── Event listeners ───────────────────────────────────────────────────────────

$('btn-scan').addEventListener('click', performScan);

$('btn-dl-all-top').addEventListener('click', downloadAll);

$('btn-clear').addEventListener('click', async () => {
  await sendToBackground({ type: 'CLEAR_TAB', tabId: currentTabId });
  allAudio = [];
  render();
  setStatus('Liste vidée');
});

// Filters
document.querySelectorAll('.filter-pill').forEach(pill => {
  pill.addEventListener('click', () => {
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
    pill.classList.add('active');
    currentFilter = pill.dataset.filter;
    render();
  });
});

// Search
$('search').addEventListener('input', e => {
  searchQuery = e.target.value.trim();
  render();
});

// Live updates from background
chrome.runtime.onMessage.addListener((msg) => {
  if (!currentTabId) return;
  if (msg.type === 'AUDIO_CAPTURED' && msg.tabId === currentTabId) {
    if (!allAudio.find(a => a.url === msg.audio.url)) {
      allAudio.push(msg.audio);
      render();
      setStatus(`Nouveau: ${shortUrl(msg.audio.url)}`);
    }
  }
  if (msg.type === 'AUDIO_LIST_UPDATED' && msg.tabId === currentTabId) {
    sendToBackground({ type: 'GET_AUDIO_LIST', tabId: currentTabId }).then(res => {
      allAudio = res?.list || [];
      render();
    });
  }
});

init();
