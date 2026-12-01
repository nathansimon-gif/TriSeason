// Petit serveur ORKA (Cloudflare Workers, offre gratuite).
//
// Rôle : garder la clé secrète de l'appli Strava hors du site. Il échange le
// code d'autorisation contre des jetons, les renouvelle et retire l'accès.
// Il relaie aussi la recherche d'aliments Open Food Facts (leur nouvelle
// recherche n'accepte pas les appels directs depuis un navigateur).
// Il envoie aussi les rappels facultatifs (notifications sur le téléphone) :
// il garde, par appareil, un identifiant aléatoire, l'adresse de notification
// donnée par le téléphone, les heures choisies et deux faits sans contenu
// (dates des séances prévues, dernier jour où un repas a été noté).
// Il ne lit aucune séance ni aucun repas.
//
// Réglages (Cloudflare → le Worker → Paramètres → Variables et secrets) :
//   STRAVA_CLIENT_ID      texte  : l'ID client de l'appli Strava
//   STRAVA_CLIENT_SECRET  secret : le secret client (jamais ailleurs)
//   ALLOWED_ORIGIN        texte  : l'adresse du site, ex. https://nathansimon-gif.github.io
//                                  (plusieurs possibles, séparées par des virgules)
// Rappels (voir README, « Rappels sur le téléphone ») :
//   NOTIF                 espace de stockage KV relié au Worker (Paramètres → Liaisons)
//   VAPID_PUBLIC_KEY      texte  : clé publique d'envoi (page cles-rappels.html)
//   VAPID_PRIVATE_KEY     secret : clé privée d'envoi (jamais ailleurs)
//   VAPID_SUBJECT         texte  : mailto:tri.season.tracker@gmail.com
//   + un déclencheur Cron « */15 * * * * » (Paramètres → Déclencheurs)

const OFF_FIELDS = 'code,product_name,product_name_fr,brands,nutriments,serving_quantity';

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = okOrigin ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    } : {};
    const json = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: { 'Content-Type': 'application/json', ...cors },
    });

    if (request.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    if (!okOrigin) return json({ error: 'Site non autorisé.' }, 403);

    const path = new URL(request.url).pathname;
    try {
      if (request.method === 'GET' && path === '/off/search') {
        return json(await offSearch(new URL(request.url).searchParams.get('q') || ''));
      }
      if (request.method === 'GET' && path === '/push/key') {
        if (!pushReady(env)) return json({ error: 'Les rappels ne sont pas encore disponibles.', code: 'push_off' }, 503);
        return json({ key: env.VAPID_PUBLIC_KEY });
      }
      if (request.method !== 'POST') return json({ error: 'Adresse inconnue.' }, 404);
      const body = await request.json().catch(() => ({}));

      if (path.startsWith('/push/')) {
        const r = await pushRoute(path, body, env);
        return json(r.body, r.status);
      }

      if (path === '/strava/token' || path === '/strava/refresh') {
        if (!env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET) return json({ error: 'Serveur ORKA pas encore configuré (clés Strava).' }, 500);
        const isCode = path === '/strava/token';
        const value = isCode ? body.code : body.refresh_token;
        if (!value || typeof value !== 'string') return json({ error: 'Demande incomplète.' }, 400);
        const res = await fetch('https://www.strava.com/oauth/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET,
            grant_type: isCode ? 'authorization_code' : 'refresh_token',
            [isCode ? 'code' : 'refresh_token']: value,
          }),
        });
        const t = await res.json().catch(() => ({}));
        // Limite d'athlètes connectés atteinte (10 tant que Strava n'a pas validé l'appli)
        if (res.status === 403 && /limit of connected athletes/i.test(JSON.stringify(t))) {
          return json({ error: 'Limite d’athlètes connectés atteinte chez Strava.', code: 'athlete_limit' }, 403);
        }
        if (!res.ok || !t.access_token) return json({ error: 'Strava a refusé la connexion (' + res.status + '). Réessaie.' }, 502);
        const a = t.athlete || {};
        return json({
          access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at,
          ...(isCode ? { athlete: { id: a.id, firstname: a.firstname, lastname: a.lastname } } : {}),
        });
      }

      if (path === '/strava/deauthorize') {
        if (!body.access_token) return json({ error: 'Demande incomplète.' }, 400);
        const res = await fetch('https://www.strava.com/oauth/deauthorize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ access_token: body.access_token }),
        });
        return json({ ok: res.ok });
      }
      return json({ error: 'Adresse inconnue.' }, 404);
    } catch (err) {
      return json({ error: 'Erreur du serveur ORKA.' }, 500);
    }
  },

  // Déclencheur Cron (toutes les 15 minutes) : envoie les rappels qui sont dus.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runReminders(env));
  },
};

// Recherche d'aliments : nouvelle recherche Open Food Facts (rapide), sinon
// l'ancienne (souvent saturée). Résultat au format de l'ancienne : { products }.
export async function offSearch(q) {
  q = q.trim().slice(0, 100);
  if (!q) return { products: [] };
  try {
    const url = 'https://search.openfoodfacts.org/search?page_size=20&langs=fr&fields=' + OFF_FIELDS + '&q=' + encodeURIComponent(q);
    const res = await fetchWithTimeout(url, 8000);
    if (res.ok) {
      const data = await res.json();
      const products = (data.hits || []).map(normalizeHit);
      if (products.length) return { products, source: 'search' };
    }
  } catch (e) { /* on passe à l'ancienne recherche */ }
  for (let i = 0; i < 2; i++) {
    try {
      const url = 'https://world.openfoodfacts.org/cgi/search.pl?action=process&json=1&search_simple=1&page_size=20&lc=fr'
        + '&fields=' + OFF_FIELDS + '&search_terms=' + encodeURIComponent(q);
      const res = await fetchWithTimeout(url, 10000);
      if (res.ok) { const data = await res.json(); return { products: data.products || [], source: 'legacy' }; }
    } catch (e) { /* nouvel essai */ }
  }
  throw new Error('Open Food Facts indisponible');
}

// Les champs de la nouvelle recherche peuvent être des listes ou des objets par langue.
function pick(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return v.fr || v.main || Object.values(v)[0] || '';
  return String(v);
}
function normalizeHit(h) {
  return { code: h.code, product_name: pick(h.product_name_fr) || pick(h.product_name), brands: pick(h.brands),
    nutriments: h.nutriments || {}, serving_quantity: h.serving_quantity };
}

async function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'ORKA/1.0 (tri.season.tracker@gmail.com)' } });
  } finally { clearTimeout(timer); }
}


// ── Rappels sur le téléphone (notifications Web Push) ───────────────────────
// L'appli enregistre ici, pour un appareil (identifiant aléatoire « pid »), son
// adresse de notification, ses réglages et deux faits sans contenu : combien de
// séances sont prévues chaque jour, et le dernier jour où un repas a été noté.
// Toutes les 15 minutes, le Cron envoie les rappels dus. Le message est chiffré :
// Apple, Google ou Mozilla le transmettent sans pouvoir le lire.

const PUSH_RECORD_DAYS = 60;   // fiche effacée après 60 jours sans nouvelle de l'appli
const PUSH_WINDOW_H = 3;       // un rappel manqué reste envoyable 3 h après son heure
const PID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Seuls les services de notification des navigateurs sont acceptés comme destination.
const PUSH_HOST_RE = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

const b64u = {
  enc(bytes) {
    let s = '';
    new Uint8Array(bytes).forEach(b => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(str) {
    str = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    return Uint8Array.from(atob(str), c => c.charCodeAt(0));
  },
};
const concatBytes = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  parts.forEach(p => { out.set(p, o); o += p.length; });
  return out;
};

export function pushReady(env) { return !!(env.NOTIF && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY); }

function clampInt(v, lo, hi, dflt) {
  v = Math.round(Number(v));
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt;
}
// Les six rappels : [heure minimum, heure maximum, heure par défaut]
const PUSH_TYPES = { seances: [5, 12, 8], repas: [16, 23, 21], courses: [5, 12, 8], ressenti: [8, 20, 10], materiel: [8, 20, 9], resume: [5, 12, 8] };
function cleanPrefs(p) {
  p = p || {};
  const out = {};
  Object.entries(PUSH_TYPES).forEach(([k, [lo, hi, dflt]]) => { out[k] = { on: !!(p[k] && p[k].on), h: clampInt(p[k] && p[k].h, lo, hi, dflt) }; });
  return out;
}
function cleanPlans(p) {
  const out = {};
  Object.entries(p && typeof p === 'object' ? p : {}).slice(0, 40).forEach(([d, n]) => {
    if (DATE_RE.test(d)) out[d] = clampInt(n, 0, 9, 0);
  });
  return out;
}
const GEAR_RE = /^[A-Za-z0-9_-]{1,40}:(near|over):(run|velo|nat)$/;
const listOf = (a, ok, max) => (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && ok.test(x)).slice(0, max);
// Les faits sans contenu envoyés par l'appli (seuls ceux présents dans la demande sont remplacés)
function cleanFacts(b) {
  const out = {};
  if ('plans' in b) out.plans = cleanPlans(b.plans);
  if (typeof b.mealDay === 'string') out.mealDay = DATE_RE.test(b.mealDay) ? b.mealDay : '';
  if ('races' in b) out.races = listOf(b.races, DATE_RE, 8);
  if ('unfelt' in b) { const u = b.unfelt || {}; out.unfelt = { n: clampInt(u.n, 0, 99, 0), day: DATE_RE.test(u.day) ? u.day : '' }; }
  if ('gear' in b) out.gear = listOf(b.gear, GEAR_RE, 12);
  if ('months' in b) out.months = listOf(b.months, /^\d{4}-\d{2}$/, 4);
  return out;
}
function cleanTz(tz) {
  try { new Intl.DateTimeFormat('fr-FR', { timeZone: tz }); return String(tz); } catch { return 'Europe/Paris'; }
}
function cleanSub(sub) {
  if (!sub || typeof sub.endpoint !== 'string' || sub.endpoint.length > 700 || !PUSH_HOST_RE.test(sub.endpoint)) return null;
  const k = sub.keys || {};
  try {
    if (b64u.dec(k.p256dh).length !== 65 || b64u.dec(k.auth).length !== 16) return null;
  } catch { return null; }
  return { endpoint: sub.endpoint, keys: { p256dh: String(k.p256dh), auth: String(k.auth) } };
}

async function pushRoute(path, body, env) {
  if (!pushReady(env)) return { status: 503, body: { error: 'Les rappels ne sont pas encore disponibles.', code: 'push_off' } };
  const pid = String(body.pid || '');
  if (!PID_RE.test(pid)) return { status: 400, body: { error: 'Demande incomplète.' } };
  const key = 'sub:' + pid;
  const save = rec => env.NOTIF.put(key, JSON.stringify(rec), { expirationTtl: PUSH_RECORD_DAYS * 86400 });

  if (path === '/push/subscribe') {
    const sub = cleanSub(body.sub);
    if (!sub) return { status: 400, body: { error: 'Adresse de notification refusée.' } };
    const old = JSON.parse((await env.NOTIF.get(key)) || 'null');
    const same = old && old.sub && old.sub.endpoint === sub.endpoint;
    const facts = { plans: {}, mealDay: '', races: [], unfelt: { n: 0, day: '' }, gear: [], months: [], ...cleanFacts(body) };
    await save({
      sub, tz: cleanTz(body.tz), prefs: cleanPrefs(body.prefs), ...facts,
      // le matériel déjà proche de son seuil à l'activation ne déclenche pas de rappel : seulement les nouveaux passages
      sent: same ? old.sent || {} : {}, sentGear: same && old.sentGear ? old.sentGear : facts.gear, at: Date.now(),
    });
    return { status: 200, body: { ok: true } };
  }
  if (path === '/push/state') {
    const rec = JSON.parse((await env.NOTIF.get(key)) || 'null');
    if (!rec) return { status: 404, body: { error: 'Appareil inconnu.', code: 'unknown' } };
    if (body.prefs) rec.prefs = cleanPrefs(body.prefs);
    if (body.tz) rec.tz = cleanTz(body.tz);
    Object.assign(rec, cleanFacts(body));
    rec.at = Date.now();
    await save(rec);
    return { status: 200, body: { ok: true } };
  }
  if (path === '/push/unsubscribe') {
    await env.NOTIF.delete(key);
    return { status: 200, body: { ok: true } };
  }
  if (path === '/push/test') {
    const rec = JSON.parse((await env.NOTIF.get(key)) || 'null');
    if (!rec) return { status: 404, body: { error: 'Appareil inconnu.', code: 'unknown' } };
    if (rec.testAt && Date.now() - rec.testAt < 30000) return { status: 429, body: { error: 'Un test à la fois : réessaie dans quelques secondes.' } };
    rec.testAt = Date.now();
    await save(rec);
    const r = await sendPush(env, rec.sub, { title: 'ORKA', body: 'Test réussi : tes rappels fonctionnent.', url: 'profile.html#rappels', tag: 'test' });
    if (r.gone) await env.NOTIF.delete(key);
    return { status: r.ok ? 200 : 502, body: r.ok ? { ok: true } : { error: 'Le téléphone n’a pas reçu le test (' + r.status + ').', code: r.gone ? 'unknown' : null } };
  }
  return { status: 404, body: { error: 'Adresse inconnue.' } };
}

// Date et heure locales d'un fuseau (gère seul l'heure d'été).
export function localParts(now, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, h: +p.hour, m: +p.minute };
}

const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function addDays(date, n) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
const GEAR_NEAR = { run: 'Tes chaussures approchent de leur seuil de kilomètres.', velo: 'Ton vélo approche de son seuil de kilomètres.', nat: 'Ta combinaison approche de son seuil de kilomètres.', many: 'Ton matériel approche de son seuil de kilomètres.' };
const GEAR_OVER = { run: 'Tes chaussures ont atteint leur seuil de kilomètres.', velo: 'Ton vélo a atteint son seuil de kilomètres.', nat: 'Ta combinaison a atteint son seuil de kilomètres.', many: 'Ton matériel a atteint son seuil de kilomètres.' };

// Un rappel dû : { msg, done(rec) } (jamais de contenu de santé dans le message), ou null s'il n'y a rien à rappeler.
// done() note ce qui a été envoyé pour ne pas le renvoyer.
function reminderFor(type, rec, date) {
  const msg = (body, url, tag) => ({ title: 'ORKA', body, url, tag });
  const daily = r => { r.sent[type] = date; };
  if (type === 'seances') {
    const n = (rec.plans || {})[date] || 0;
    if (!n) return null;
    return { msg: msg(n === 1 ? 'Tu as une séance prévue aujourd’hui.' : `Tu as ${n} séances prévues aujourd’hui.`, 'index.html', 'seances'), done: daily };
  }
  if (type === 'repas') {
    if (rec.mealDay === date) return null;
    return { msg: msg('Pense à noter tes repas d’aujourd’hui.', 'nutrition.html', 'repas'), done: daily };
  }
  if (type === 'courses') {   // 7 jours avant une course
    const n = (rec.races || []).filter(d => d === addDays(date, 7)).length;
    if (!n) return null;
    return { msg: msg(n === 1 ? 'Ta course est dans 7 jours.' : 'Tes courses sont dans 7 jours.', 'competitions.html', 'courses'), done: daily };
  }
  if (type === 'ressenti') {  // le lendemain de la 5e séance sans ressenti, au plus tous les 14 jours
    const u = rec.unfelt || {};
    if (!(u.n >= 5) || !u.day || u.day >= date) return null;
    if (rec.sent.ressenti && daysBetween(rec.sent.ressenti, date) < 14) return null;
    return { msg: msg(`${u.n} séances n’ont pas de ressenti : note-les en une minute.`, 'sessions.html', 'ressenti'), done: daily };
  }
  if (type === 'materiel') {  // au moment où un équipement approche de son seuil ou l'atteint
    const sent = rec.sentGear || [];
    const fresh = (rec.gear || []).filter(k => !sent.includes(k));
    if (!fresh.length) return null;
    const kinds = [...new Set(fresh.map(k => k.split(':')[2]))];
    const text = (fresh.some(k => k.includes(':over:')) ? GEAR_OVER : GEAR_NEAR)[kinds.length === 1 ? kinds[0] : 'many'];
    return { msg: msg(text, 'profile.html', 'materiel'), done: r => { r.sentGear = [...(r.sentGear || []), ...fresh].slice(-60); } };
  }
  if (type === 'resume') {    // le 1er du mois, si le mois écoulé a des séances
    if (date.slice(8) !== '01') return null;
    const prev = addDays(date, -1).slice(0, 7);
    if (!(rec.months || []).includes(prev) || rec.sent.resume === prev) return null;
    return { msg: msg(`Ton résumé de ${MONTHS_FR[Number(prev.slice(5)) - 1]} est prêt.`, 'profile.html#resumes', 'resume'), done: r => { r.sent.resume = prev; } };
  }
  return null;
}

// Envoie les rappels dus à cet instant (appelé par le Cron toutes les 15 minutes).
export async function runReminders(env, now = new Date()) {
  if (!pushReady(env)) return { sent: 0, devices: 0 };
  let sent = 0, devices = 0, cursor;
  do {
    const page = await env.NOTIF.list({ prefix: 'sub:', cursor });
    for (const k of page.keys) {
      let rec;
      try { rec = JSON.parse(await env.NOTIF.get(k.name)); } catch { rec = null; }
      if (!rec || !rec.sub) continue;
      if (now.getTime() - (rec.at || 0) > PUSH_RECORD_DAYS * 86400000) { await env.NOTIF.delete(k.name); continue; }
      devices++;
      const lp = localParts(now, rec.tz || 'Europe/Paris');
      let dirty = false;
      rec.sent = rec.sent || {};
      for (const type of Object.keys(PUSH_TYPES)) {
        const pref = (rec.prefs || {})[type];
        if (!pref || !pref.on || rec.sent[type] === lp.date) continue;
        const mins = lp.h * 60 + lp.m;
        if (mins < pref.h * 60 || mins >= (pref.h + PUSH_WINDOW_H) * 60) continue;
        const due = reminderFor(type, rec, lp.date);
        if (!due) continue;
        const r = await sendPush(env, rec.sub, due.msg);
        if (r.gone) { await env.NOTIF.delete(k.name); dirty = false; break; }
        if (r.ok) { due.done(rec); dirty = true; sent++; }
      }
      if (dirty) await env.NOTIF.put(k.name, JSON.stringify(rec), { expirationTtl: PUSH_RECORD_DAYS * 86400 });
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return { sent, devices };
}

// Envoi d'une notification : message chiffré (RFC 8291) + identification de
// l'expéditeur (VAPID, RFC 8292). Réponse 404 ou 410 : le téléphone ne la veut plus.
export async function sendPush(env, sub, msg) {
  try {
    const body = await encryptPayload(sub.keys, new TextEncoder().encode(JSON.stringify(msg)));
    const jwt = await vapidJwt(env, new URL(sub.endpoint).origin);
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
        'TTL': '43200', 'Urgency': 'normal', 'Authorization': `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
      },
      body,
    });
    return { ok: res.status >= 200 && res.status < 300, gone: res.status === 404 || res.status === 410, status: res.status };
  } catch (e) {
    return { ok: false, gone: false, status: 0 };
  }
}

async function vapidJwt(env, aud) {
  const pub = b64u.dec(env.VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey('jwk',
    { kty: 'EC', crv: 'P-256', x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33, 65)), d: env.VAPID_PRIVATE_KEY, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const enc = new TextEncoder();
  const head = b64u.enc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u.enc(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:tri.season.tracker@gmail.com' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + claims));
  return head + '.' + claims + '.' + b64u.enc(sig);
}

// Chiffrement « aes128gcm » des notifications (RFC 8291 et 8188).
export async function encryptPayload(keys, plaintext) {
  const enc = new TextEncoder();
  const uaPub = b64u.dec(keys.p256dh), auth = b64u.dec(keys.auth);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const hkdf = async (salt, ikm, info, len) => {
    const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
  };
  const ikm = await hkdf(auth, secret, concatBytes(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concatBytes(plaintext, new Uint8Array([2]))));
  return concatBytes(salt, new Uint8Array([0, 0, 0x10, 0]), new Uint8Array([asPub.length]), asPub, data);
}
