#!/usr/bin/env node
/**
 * Tipsport Monitor Server
 *
 * Spuštění:
 *   cd monitor-server && npm install && node index.js
 *
 * Vyžaduje soubor firebase-service-account.json (stáhni z Firebase Console →
 * Project Settings → Service Accounts → Generate new private key)
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

// ─── CONFIG ──────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3847;
const POLL_MS = 1500; // ms mezi pollováním jednoho zápasu
const SA_PATH = path.join(__dirname, 'firebase-service-account.json');
// ─────────────────────────────────────────────────────────────────────────────

// Načti service account — nejdřív z env proměnné (cloud), pak ze souboru (lokálně)
let firebaseApp;
let messaging;
try {
  const { initializeApp, cert } = require('firebase-admin/app');
  const { getMessaging } = require('firebase-admin/messaging');

  let serviceAccount;
  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    console.log('✅ Firebase: načteno z env proměnné FIREBASE_SERVICE_ACCOUNT');
  } else if (fs.existsSync(SA_PATH)) {
    serviceAccount = JSON.parse(fs.readFileSync(SA_PATH, 'utf8'));
    console.log('✅ Firebase: načteno z firebase-service-account.json');
  } else {
    throw new Error('Není k dispozici ani env proměnná ani soubor');
  }

  firebaseApp = initializeApp({ credential: cert(serviceAccount) });
  messaging = getMessaging(firebaseApp);
  console.log('✅ Firebase Admin SDK inicializován');
} catch (e) {
  console.warn('⚠️  Firebase Admin SDK se nepodařilo inicializovat:', e.message);
}

// Znám typy sázek (stejný seznam jako v aplikaci)
const KNOWN_BET_TYPES = [
  'Bude vstřelen hattrick v zápasu',
  'Bude vstřelen vlastní gól v zápasu',
  'Handicap 1. poločas',
  'Handicap fauly v zápasu',
  'Handicap rohy v zápasu',
  'Handicap střely na branku v zápasu',
  'Handicap v zápasu',
  'Hráč (základní sestava) obdrží červenou kartu v zápasu',
  'Hráč (základní sestava) obdrží žlutou kartu v zápasu',
  'Hráči (základní sestava) dají dohromady gólů v zápasu (2 hráči)',
  'Jaký bude gólový náskok vítěze zápasu',
  'Každý tým bude mít střel na branku v zápasu',
  'Každý tým dá gól v obou poločasech',
  'Každý tým dá v 1. poločasu',
  'Každý tým dá v zápasu',
  'Každý tým obdrží žlutých karet v zápasu (bez členů realizačního týmu)',
  'Každý tým zahraje v zápasu',
  'Kdo bude kopat v zápasu',
  'Kdo bude mít více střel na branku v zápasu',
  'Kdo dá v zápasu',
  'Kdo obdrží více žlutých karet v zápasu (bez členů realizačních týmů)',
  'Kdo udělá více faulů v zápasu',
  'Kdy bude vstřelen 1. gól v zápasu',
  'Některý z hráčů týmu vstřelí hattrick v zápasu',
  'Padne gól hlavou v zápasu (bez vlastních gólů)',
  'Počet asistencí hráče v zápasu (základní sestava)',
  'Počet červených karet v zápasu (bez členů realizačních týmů)',
  'Počet faulů týmu v zápasu',
  'Počet faulů v zápasu',
  'Počet gólů mezi minutami',
  'Počet gólů týmu v 1. poločasu',
  'Počet gólů týmu v zápasu',
  'Počet gólů týmu ve 2. poločasu',
  'Počet gólů v 1. poločasu',
  'Počet gólů v 1. poločasu (přesně)',
  'Počet gólů v zápasu',
  'Počet gólů v zápasu (přesně)',
  'Počet gólů v zápasu a góly týmů',
  'Počet gólů ve 2. poločasu',
  'Počet penalt v zápasu',
  'Počet rohů týmu v 1. poločasu',
  'Počet rohů týmu v zápasu',
  'Počet rohů týmu ve 2. poločasu',
  'Počet rohů v 1. poločasu',
  'Počet rohů v 2. poločasu',
  'Počet rohů v zápasu',
  'Počet střel hráče (základní sestava) na branku v zápasu',
  'Počet střel na branku v zápasu',
  'Počet střel týmu na branku v zápasu',
  'Počet žlutých karet týmu v 1. poločasu (bez členů realizačního týmu)',
  'Počet žlutých karet týmu v zápasu (bez členů realizačního týmu)',
  'Počet žlutých karet v 1. poločasu (bez členů realizačních týmů)',
  'Počet žlutých karet v zápasu (bez členů realizačních týmů)',
  'Počet žlutých karet ve 2. poločasu (bez členů realizačních týmů)',
  'Procento držení míče týmu v zápasu',
  'Přesný výsledek 1. poločasu',
  'Přesný výsledek zápasu',
  'Střelec (základní sestava) a počet gólů v zápasu bude',
  'Střelec (základní sestava) a výsledek zápasu bude',
  'Střelec v zápasu (základní sestava)',
  'Sudý/lichý počet gólů v zápasu',
  'Sudý/lichý počet rohů v zápasu',
  'Sudý/lichý počet žlutých karet v zápasu (bez členů realizačních týmů)',
  'Tým bude prohrávat a vyhraje v zápasu',
  'Tým dá gól v obou poločasech',
  'Tým vyhraje alespoň jeden poločas',
  'Tým vyhraje oba poločasy',
  'V každém poločase padne 1 a více gólů',
  'Ve kterém poločase bude zahráváno více rohových kopů',
  'Ve kterém poločasu padne nejvíce gólů',
  'Více rohů v zápasu',
  'Vyhraje zápas nebo povede o 2 góly',
  'Výsledek 1. poločasu',
  'Výsledek 1. poločasu a výsledek zápasu',
  'Výsledek 1. poločasu bez remízy',
  'Výsledek 1. poločasu nebo výsledek zápasu',
  'Výsledek 2. poločasu',
  'Výsledek 2. poločasu bez remízy',
  'Výsledek v čase',
  'Výsledek zápasu',
  'Výsledek zápasu a góly týmů',
  'Výsledek zápasu a počet gólů v zápasu',
  'Výsledek zápasu a první gól',
  'Výsledek zápasu bez remízy',
];

// Stav: matchUrl → { matchName, selectedBetTypes, fcmToken, foundBetTypes }
const monitors = new Map();

// ─── HTTP server (přijímá watchlist z aplikace) ───────────────────────────────
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

  if (req.method === 'POST' && req.url === '/watchlist') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      try {
        const { matches, fcmToken } = JSON.parse(body);
        // Zachováme foundBetTypes z aktuálního stavu, pokud existují
        const prev = new Map(monitors);
        monitors.clear();
        for (const m of matches) {
          if (m.status !== 'monitoring') continue;
          const existing = prev.get(m.matchUrl);
          monitors.set(m.matchUrl, {
            matchName: m.matchName,
            selectedBetTypes: m.selectedBetTypes,
            fcmToken: fcmToken,
            foundBetTypes: existing ? existing.foundBetTypes : (m.foundBetTypes || []),
          });
        }
        const active = monitors.size;
        console.log(`[${ts()}] Watchlist aktualizován — ${active} aktivních zápasů`);
        monitors.forEach((v, k) =>
          console.log(`  • ${v.matchName} (${v.selectedBetTypes.length} typů sázek)`)
        );
        res.writeHead(200);
        res.end(JSON.stringify({ ok: true, monitoring: active }));
      } catch (e) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  if (req.method === 'GET' && req.url === '/status') {
    res.writeHead(200);
    res.end(JSON.stringify({
      ok: true,
      monitoring: monitors.size,
      matches: [...monitors.entries()].map(([url, m]) => ({
        name: m.matchName,
        found: m.foundBetTypes.length,
        watching: m.selectedBetTypes.length,
      })),
    }));
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'not found' }));
});

// ─── Tipsport scraping ────────────────────────────────────────────────────────
function fetchBetTypes(matchUrl) {
  return new Promise(resolve => {
    const url = new URL(matchUrl);
    const options = {
      hostname: url.hostname,
      path: url.pathname + (url.search || ''),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'cs-CZ,cs;q=0.9,en;q=0.8',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache',
      },
    };
    const req = https.get(options, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const html = Buffer.concat(chunks).toString('utf8');
        if (html.length < 10000) { resolve([]); return; }
        resolve(KNOWN_BET_TYPES.filter(bt => html.includes(bt)));
      });
    });
    req.on('error', () => resolve([]));
    req.setTimeout(8000, () => { req.destroy(); resolve([]); });
  });
}

// ─── FCM push ────────────────────────────────────────────────────────────────
async function sendPush(fcmToken, matchName, betType, matchUrl) {
  if (!messaging) {
    console.warn(`[${ts()}] FCM neinicializováno – nemohu odeslat notifikaci`);
    return;
  }
  try {
    await messaging.send({
      token: fcmToken,
      notification: {
        title: 'Nova sazka vypsana!',
        body: `${matchName}: ${betType}`,
      },
      data: { matchUrl, betType },
      android: {
        priority: 'high',
        notification: { sound: 'default', channelId: 'betting-alerts' },
      },
    });
    console.log(`[${ts()}] 📲 FCM odesláno: ${matchName} – ${betType}`);
  } catch (e) {
    console.error(`[${ts()}] FCM chyba:`, e.message);
  }
}

// ─── Hlavní polling smyčka ────────────────────────────────────────────────────
let polling = false;
async function poll() {
  if (polling || monitors.size === 0) return;
  polling = true;
  try {
    for (const [matchUrl, m] of monitors) {
      const found = await fetchBetTypes(matchUrl);
      if (found.length === 0) continue;

      let i = 0;
      for (const betType of m.selectedBetTypes) {
        if (found.includes(betType) && !m.foundBetTypes.includes(betType)) {
          m.foundBetTypes.push(betType);
          console.log(`[${ts()}] ✅ NOVÁ SÁZKA: ${m.matchName} → ${betType}`);
          if (m.fcmToken) {
            // offset 2s pro každý další typ aby iOS/Android neslilo do jedné notifikace
            setTimeout(() => sendPush(m.fcmToken, m.matchName, betType, matchUrl), i * 2000);
            i++;
          }
        }
      }
    }
  } finally {
    polling = false;
  }
}

function ts() {
  return new Date().toLocaleTimeString('cs-CZ');
}

// ─── Start ────────────────────────────────────────────────────────────────────
server.listen(PORT, () => {
  console.log(`\n🚀 Tipsport Monitor Server běží na http://localhost:${PORT}`);
  console.log(`   Poll interval: ${POLL_MS}ms\n`);
});

setInterval(poll, POLL_MS);
