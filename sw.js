// Nihongo Lab service worker: the whole site works offline (installed to the home screen or not).
// - Precaches the app shell below on install, each URL with the exact ?v= string index.html uses.
// - Same-origin GET requests: network first (a new deploy is picked up on the next online load),
//   successful responses update the cache; offline, the cached copy is served.
// - Page loads (navigations) are always revalidated (no-cache), so a new release's index.html is seen at once.
// - Cross-origin requests and non-GET requests are passed through untouched (never cached).
// - Nothing under match/ (Kanji Match is a separate project).
// - The Firebase SDK (vendor/firebase/) is not precached: it is cached on first use (signed-in users only).
// - Kanji Course data (course/): meta.json is fetched network-first and always revalidated (no-cache); course/index.json and the
//   level files course/N*.json are DATA_PATH files (cache first per ?v=, kept in DATA_CACHE), never precached.
// - Vocab Size (package 10): vocab_test.json?v=<build> is a DATA_PATH file (cache first per ?v=); vocab_test.js is precached.
// - Study time (round 39): usage.js is precached; its cloud calls go through the Firebase SDK (never cached here).
// - Kanji cards for Verbs/Adjectives/Nouns (kanji_info.json?v=<build>, package 9): a DATA_PATH file too (cache first per ?v=,
//   kept in DATA_CACHE), never precached; it works offline after the first typed Verbs/Adjectives/Nouns session online.
// - Verbs/Adjectives/Nouns words (package 7): data.json?v=<VOCAB_V> (N5–N4) is precached; the N3–N1 files vocab/N3.json,
//   N2.json and N1.json (?v=<VOCAB_V>) are DATA_PATH files (cache first per ?v=), loaded only when their level is ticked.
// - The JLPT word data (jlpt_words.json, jlpt_beyond.json) is not precached either (its adapter srs_content_jlpt.js is): it lives in its own cache
//   DATA_CACHE, which shell-cache cleanup never touches. Cache first for the exact URL including ?v= (a file
//   never changes under one ?v=); network on a miss; storing a new ?v= deletes the older ones of that file.
//   A data ?v= change needs no CACHE_VERSION bump.
// Bump CACHE_VERSION whenever a precached file's ?v= changes (test_srs.js checks the list against index.html).
'use strict';

const CACHE_VERSION = 31;
const CACHE = 'nl-shell-' + CACHE_VERSION;
const DATA_CACHE = 'nl-data';
const DATA_PATH = /\/(jlpt_(words|beyond)|kanji_info|vocab_test|course\/(index|N[1-5])|vocab\/N[1-3])\.json$/;
const PRECACHE = [
    './',
    'index.html',
    'style.css?v=1.26',
    'vendor/wanakana.min.js?v=5.3.1',
    'kb1_core.js?v=1.17',
    'kb1.js?v=1.17',
    'srs_core.js?v=2.7',
    'srs_content_kb.js?v=1.1',
    'srs_content_jlpt.js?v=1.1',
    'srs_store.js?v=2.3',
    'srs_sync.js?v=1.0',
    'firebase_config.js?v=1.1',
    'cloud_firebase.js?v=1.1',
    'endless.js?v=2.12',
    'study_flow.js?v=1.0',
    'vocab_test.js?v=1.1',
    'usage.js?v=1.0',
    'app.js?v=1.31',
    'manifest.webmanifest?v=1.0',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/apple-touch-icon.png',
    'data.json?v=a3ab7eba6b',
    'sentence_data.json',
    'kb1.enc',
    'sentences_dev.enc',
];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.startsWith('nl-shell-') && k !== CACHE).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.includes('/match/')) return;
    if (DATA_PATH.test(url.pathname)) { event.respondWith(dataResponse(req, url)); return; }
    const revalidate = req.mode === 'navigate' || url.pathname.endsWith('/course/meta.json');
    const net = revalidate ? fetch(req, { cache: 'no-cache' }) : fetch(req);
    event.respondWith(net.then(res => {
        if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
    }).catch(() => caches.open(CACHE).then(c => c.match(req)).then(hit => {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.open(CACHE).then(c => c.match('./')).then(h => h || Response.error());
        return Response.error();
    })));
});

// JLPT word data, Kanji Course index/level files, kanji_info.json and vocab/N3–N1: cache first per exact URL (with ?v=), then the network; a stored new version replaces the old ones.
async function dataResponse(req, url) {
    const cache = await caches.open(DATA_CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') {
        await cache.put(req, res.clone());
        for (const old of await cache.keys()) {
            const u = new URL(old.url);
            if (u.pathname === url.pathname && old.url !== req.url) await cache.delete(old);
        }
    }
    return res;
}
