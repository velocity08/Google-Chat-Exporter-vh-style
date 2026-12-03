// VH fork — offscreen document.
// Holds large attachments as Blobs and hands chrome.downloads a blob: URL,
// so file bytes never travel in a single runtime message (64 MiB cap).

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Strategy C: content script streams chunks over a Port.
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'vh-gce-file') return;
  let parts = [];
  let mime = 'application/octet-stream';
  port.onMessage.addListener(msg => {
    if (msg.type === 'begin') {
      parts = [];
      mime = msg.mime || mime;
      port.postMessage({ type: 'ack' });
    } else if (msg.type === 'chunk') {
      parts.push(b64ToBytes(msg.data));
      port.postMessage({ type: 'ack' });
    } else if (msg.type === 'end') {
      const url = URL.createObjectURL(new Blob(parts, { type: mime }));
      parts = [];
      port.postMessage({ type: 'done', url });
    }
  });
  port.onDisconnect.addListener(() => { parts = []; });
});

// Strategy B (fetch with extension host permissions) and blob cleanup.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'vhOffscreenFetch') {
    (async () => {
      for (const credentials of ['include', 'omit']) {
        try {
          const resp = await fetch(msg.url, { credentials });
          if (!resp.ok) continue;
          const blob = await resp.blob();
          if (blob.size === 0 || /^text\/html/i.test(blob.type)) continue;
          sendResponse({ success: true, url: URL.createObjectURL(blob), size: blob.size });
          return;
        } catch { /* try next */ }
      }
      sendResponse({ success: false });
    })();
    return true;
  }
  if (msg.action === 'vhRevokeBlob') {
    // Delay so an in-progress download can finish reading the blob.
    setTimeout(() => { try { URL.revokeObjectURL(msg.url); } catch {} }, 60000);
    sendResponse({ success: true });
    return false;
  }
  return false;
});
