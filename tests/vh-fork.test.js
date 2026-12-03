'use strict';
// Tests for the VH large-media fork: per-file downloads instead of a 64 MiB message + in-memory ZIP.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadBg(downloadsImpl) {
  const ev = { addListener() {} };
  const chrome = {
    action: { async setBadgeText() {}, async setBadgeBackgroundColor() {} },
    runtime: { onInstalled: ev, onMessage: { addListener(fn) { this.listener = fn; } }, async sendMessage() {} },
    contextMenus: { removeAll(cb) { cb(); }, create() {}, onClicked: ev },
    tabs: { async query() { return []; }, async sendMessage() {} },
    storage: { local: { async get() { return {}; }, async set() {}, async remove() {} }, session: { async get() { return {}; }, async set() {} } },
    downloads: { onChanged: ev, ...downloadsImpl },
    offscreen: { async hasDocument() { return false; }, async createDocument(o) { chrome._offscreen = o; } }
  };
  const ctx = vm.createContext({ chrome, console, URL, Blob, Uint8Array, TextEncoder, atob, btoa, setTimeout, clearTimeout, encodeURIComponent, unescape, importScripts() {}, navigator: { userAgent: 'Chrome' } });
  const f = path.join(__dirname, '..', 'chrome', 'background.js');
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  return ctx;
}
const send = (ctx, msg) => new Promise(r => { const keep = ctx.chrome.runtime.onMessage.listener(msg, { tab: { id: 1 } }, r); if (!keep) r(undefined); });

test('vhStartDownload only writes under GoogleChatExport/ and only https/extension-blob URLs', async () => {
  const calls = [];
  const ctx = loadBg({ async download(o) { calls.push(o); return 7; } });
  assert.deepEqual({ ...(await send(ctx, { action: 'vhStartDownload', url: 'https://x.googleusercontent.com/a', filename: 'GoogleChatExport/C_1/media/1_a.mp4' })) }, { success: true, downloadId: 7 });
  assert.equal(calls[0].conflictAction, 'uniquify');
  assert.equal((await send(ctx, { action: 'vhStartDownload', url: 'https://x/a', filename: '../evil.exe' })).success, false);
  assert.equal((await send(ctx, { action: 'vhStartDownload', url: 'https://x/a', filename: 'GoogleChatExport/../../evil' })).success, false);
  assert.equal((await send(ctx, { action: 'vhStartDownload', url: 'file:///etc/passwd', filename: 'GoogleChatExport/a/b' })).success, false);
  assert.equal(calls.length, 1);
});

test('vhDownloadState rejects an HTML sign-in page saved under a media name', async () => {
  const removed = [];
  const ctx = loadBg({
    async search({ id }) { return [{ id, state: 'complete', mime: id === 1 ? 'text/html' : 'video/mp4', filename: '/d/1_a.mp4', fileSize: 10 }]; },
    async removeFile(id) { removed.push(id); }, async erase() {}
  });
  assert.equal((await send(ctx, { action: 'vhDownloadState', downloadId: 1 })).state, 'bad_content');
  assert.deepEqual(removed, [1]);
  assert.equal((await send(ctx, { action: 'vhDownloadState', downloadId: 2 })).state, 'complete');
});

test('packageHtml writes index.html + styles.css into the export folder, no ZIP', async () => {
  const calls = [];
  const ctx = loadBg({ download(o, cb) { calls.push(o.filename); cb(calls.length); } });
  const r = await ctx.packageHtml({ conversationName: 'Proj', exportFolder: 'GoogleChatExport/Proj_2026-12-03-02-40-00', mediaSaved: 3,
    exportDate: '2026-12-03T02:40:00Z', messages: [{ sender: 'Alice', text: 'hi', media: [{ type: 'video', name: 'v.mp4', _localPath: 'media/1_v.mp4', mimeType: 'video/mp4' }] }] });
  assert.deepEqual(calls, ['GoogleChatExport/Proj_2026-12-03-02-40-00/styles.css', 'GoogleChatExport/Proj_2026-12-03-02-40-00/index.html']);
  assert.equal(r.downloadId, 2);
  const html = ctx.generateHtml({ conversationName: 'Proj', exportDate: '2026-12-03T02:40:00Z', messages: [{ sender: 'Alice', text: 'hi', media: [{ type: 'video', name: 'v.mp4', _localPath: 'media/1_v.mp4' }] }] });
  assert.match(html, /src="media\/1_v\.mp4"/);
  assert.match(html, /Alice/);
});

test('vhEnsureOffscreen creates a BLOBS offscreen document', async () => {
  const ctx = loadBg({});
  assert.equal((await send(ctx, { action: 'vhEnsureOffscreen' })).success, true);
  assert.deepEqual([...ctx.chrome._offscreen.reasons], ['BLOBS']);
});

function loadContent(sendMessage, fetchImpl) {
  const ev = { addListener() {} };
  const chrome = { storage: { local: { async get() { return {}; } } }, runtime: { getURL: v => v, onMessage: ev, sendMessage, connect() { throw new Error('no port in test'); } } };
  const ctx = vm.createContext({ AbortController, URL, TextEncoder, crypto, console, chrome, fetch: fetchImpl || (async () => ({ ok: false })),
    document: { querySelector() { return null; }, querySelectorAll() { return []; } },
    window: { name: '', addEventListener() {}, dispatchEvent() {} }, location: { href: 'https://chat.google.com/' },
    MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
    setTimeout: (fn) => { fn(); return 0; }, clearTimeout() {}, setInterval() {}, btoa, atob, Blob, DOMException });
  const f = path.join(__dirname, '..', 'chrome', 'content.js');
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  ctx.sleep = async () => {};
  return ctx;
}

test('saveMediaFile prefers a direct browser download and polls until complete', async () => {
  const seen = [];
  let polls = 0;
  const ctx = loadContent(async msg => {
    seen.push(msg.action);
    if (msg.action === 'vhStartDownload') return { success: true, downloadId: 5 };
    if (msg.action === 'vhDownloadState') return { state: ++polls < 3 ? 'in_progress' : 'complete' };
  });
  const r = await ctx.saveMediaFile({ url: 'https://u/big.mp4', name: 'big.mp4' }, 'media/1_big.mp4', 'GoogleChatExport/X_1', null);
  assert.equal(r.via, 'direct');
  assert.equal(polls, 3);
  assert.ok(!seen.includes('vhEnsureOffscreen'));
});

test('saveMediaFile falls back to the offscreen fetch when the direct download is interrupted', async () => {
  const filenames = [];
  const ctx = loadContent(async msg => {
    if (msg.action === 'vhStartDownload') { filenames.push(msg.url); return { success: true, downloadId: filenames.length }; }
    if (msg.action === 'vhDownloadState') return { state: msg.downloadId === 1 ? 'interrupted' : 'complete' };
    if (msg.action === 'vhEnsureOffscreen') return { success: true };
    if (msg.action === 'vhOffscreenFetch') return { success: true, url: 'blob:chrome-extension://id/abc' };
    return {};
  });
  const r = await ctx.saveMediaFile({ url: 'https://u/a.mp4' }, 'media/1_a.mp4', 'GoogleChatExport/X_1', null);
  assert.equal(r.via, 'offscreen');
  assert.deepEqual(filenames, ['https://u/a.mp4', 'blob:chrome-extension://id/abc']);
});

test('export folder name is safe and unique per run', () => {
  const ctx = loadContent(async () => ({}));
  assert.equal(ctx.exportFolderName('Project: Alpha/Beta', '2026-12-03T02:40:05.123Z'), 'GoogleChatExport/Project_Alpha_Beta_2026-12-03-02-40-05');
});
