// Ospalek – webový prototyp. Bez buildu, data v localStorage tohoto prohlížeče.
// Je-li vyplněný ../config.js, posílá sync.js rodinu a poslechy do databáze (Supabase) pro administraci.
// (cap a listCz pochází ze stories.cs.js)

const APP_NAME = 'Ospalek';
// Server s hlasem ElevenLabs (složka tts-worker/). Prázdné = čte hlas prohlížeče.
// Nasazený Worker; hlas Jany nastavuje tts-worker/wrangler.toml (VOICES).
const TTS_URL_DEFAULT = 'https://ospalek-tts.jan-patek.workers.dev';
// lokální zkouška: ?tts=http://localhost:8787 (jen localhost, aby odkaz nemohl poslat pohádku jinam)
const TTS_URL = (() => {
  const q = new URLSearchParams(location.search).get('tts');
  return q && /^http:\/\/localhost(:\d+)?$/.test(q) ? q : TTS_URL_DEFAULT;
})();
// Limity formulářů: brání tomu, aby rodina (nebo skript) zbytečně pálila kredity za hlas. Worker má vlastní pojistky.
const LIMIT = { children: 2, freeChildren: 1, parents: 6, heroes: 2, changes: 10, name: 20, cases: 24, item: 30, place: 40, spots: 10 };
// jméno: jen písmena, mezera, spojovník a apostrof
// zdarma jde přidat jedno dítě, s předplatným Plus dvě (kdo už má víc dětí z dřívějška, o ně nepřijde)
const kidsMax = () => (S.premium ? LIMIT.children : LIMIT.freeChildren);
const cleanName = (s, max = LIMIT.name) => String(s || '').replace(/[^\p{L}\s'’-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanText = (s, max) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
// Změny údajů, které mění text pohádek (jméno, jídlo, zvíře, obec, nové dítě…), po dokončení úvodního nastavení:
// nejvýš LIMIT.changes za kalendářní měsíc. Každá změna znamená nové věty k namluvení.
function changesLeft() {
  const m = new Date().toISOString().slice(0, 7);
  if (!S.changes || S.changes.m !== m) S.changes = { m, n: 0 };
  return Math.max(0, LIMIT.changes - S.changes.n);
}
function useChange() {
  if (!S.onboarded) return true;
  if (!changesLeft()) return false;
  S.changes.n++;
  return true;
}
const changesNote = () => (S.onboarded ? `<p class="note" id="changesMsg">Změny jmen, jídla, zvířat a míst: tento měsíc zbývá ${changesLeft()} z ${LIMIT.changes}.</p>` : '');
const changesOut = 'Tento měsíc už další změny udělat nejde. Nové budou možné od začátku příštího měsíce.';
const LS_KEY = 'lumi.v1'; // klíč z doby pracovního názvu, ať se neztratí uložené rodiny
const store = {
  get() { try { return JSON.parse(localStorage.getItem(LS_KEY)); } catch (e) { return null; } },
  set(v) { try { localStorage.setItem(LS_KEY, JSON.stringify(v)); } catch (e) { /* prototyp běží i bez úložiště */ } },
  clear() { try { localStorage.removeItem(LS_KEY); } catch (e) {} },
};
const blank = () => ({ user: null, onboarded: false, premium: false, heroIds: [], family: { children: [], parents: [], home: { town: '', inTown: '', near: [], attr: [], nearOpts: [], attrOpts: [] } } });
let S = store.get() || blank();
if (!S.heroIds) S.heroIds = S.heroId ? [S.heroId] : []; // starší uložená data měla jen jednoho hrdinu
// shelf: otevřená polička knihovny (id kategorie, 'fav', 'unheard', 'all'), null = všechny poličky
let ui = { screen: S.user ? (S.onboarded ? 'lib' : 'onb') : 'login', step: 0, shelf: null, ageOnly: false, unheard: false };
// nová rodina nejdřív uvidí krátkou prohlídku „Jak Ospalek funguje“ (screens.intro)
if (!S.user && !S.introSeen) { ui.screen = 'intro'; ui.intro = 0; }
// SYNC: app/sync.js, odešle do databáze, je-li nastavená. Po změně rodiny se přepočítá, co je stažené na cestu,
// a věty se starými jmény se ze zařízení smažou (pruneOffline).
let pruneT = null;
const save = () => { store.set(S); SYNC.family(S); offlineMemo.clear(); clearTimeout(pruneT); pruneT = setTimeout(pruneOffline, 2000); };
const $app = document.getElementById('app');
const $modal = document.getElementById('modal');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const uid = () => Math.random().toString(36).slice(2, 9);

// ---------- Značka: ikony, maskot, barvy kategorií ----------
const ico = (d, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  gear: ico('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  close: ico('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: ico('<path d="M15 5l-7 7 7 7"/>'),
  lock: ico('<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  book: ico('<path d="M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 0-2 2zM20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z"/>'),
  home: ico('<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>'),
  star: ico('<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z"/>'),
  music: ico('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  down: ico('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  check: ico('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  hist: ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  bell: ico('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  mic: ico('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
  replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
};
const MASCOT = { mark: '../brand/maskot-3d/web/ospalek-mark.webp', head: '../brand/maskot-3d/web/ospalek-hlava.webp', sleep: '../brand/maskot-3d/web/ospalek-spi.webp', trip: '../brand/maskot-3d/web/ospalek-vyprava.webp' };
// každá kategorie má svou pastelovou barvu (brand manuál)
const CAT_COLOR = { noc: 'var(--lavender)', auto: 'var(--sky)', dobro: 'var(--peach)', zivot: 'var(--mint)', sranda: 'var(--honey)', lidove: 'var(--peach)', hrdinove: 'var(--sky)', zvirata: 'var(--mint)', svatky: 'var(--peach)', vanoce: 'var(--honey)', zvidave: 'var(--sky)' };
const catColor = (st) => CAT_COLOR[st.cats[0]] || 'var(--lavender)';
// plyšové ikonky kategorií (brand/ikony)
const CAT_ICONS = new Set(['noc', 'auto', 'dobro', 'zivot', 'sranda', 'lidove', 'hrdinove', 'zvirata', 'svatky', 'vanoce', 'zvidave']);
const catIcon = (id, cls = 'cat-ico') => (CAT_ICONS.has(id) ? `<img class="${cls}" src="../brand/ikony/kat-${id}.webp" alt="">` : '');
// Pořadí polic v knihovně: Na dobrou noc vždy první, hned za ní kategorie, které mají právě sezónu
// (season: { from: 'MM-DD', to: 'MM-DD' } u kategorie v stories.cs.js, každý rok znovu; přes Nový rok taky),
// pak ostatní a na konci sezónní kategorie mimo sezónu. Vánoce mají sezónu od 15. 11. do Tří králů (6. 1.).
const SEASONS = { vanoce: { from: '11-15', to: '01-06' } }; // záloha, kdyby kategorie přišla bez season (katalog z webu)
const seasonOf = (k) => k.season || SEASONS[k.id] || null;
const inSeason = (sz, d = new Date()) => {
  const md = String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return sz.from <= sz.to ? md >= sz.from && md <= sz.to : md >= sz.from || md <= sz.to;
};
const shelfCats = (d = new Date()) => {
  const cats = CATEGORIES.filter((k) => k.id !== 'all');
  const first = cats.filter((k) => k.id === 'noc');
  const now = cats.filter((k) => k.id !== 'noc' && seasonOf(k) && inSeason(seasonOf(k), d));
  const off = cats.filter((k) => k.id !== 'noc' && seasonOf(k) && !inSeason(seasonOf(k), d));
  return [...first, ...now, ...cats.filter((k) => k.id !== 'noc' && !seasonOf(k)), ...off];
};
const catLabel = (st) => (CATEGORIES.find((k) => k.id === st.cats[0]) || {}).label || '';
// avatar: plyšová ilustrace v pastelovém kolečku – u dětí podle věku a pohlaví (brand/ikony/deti),
// u blízkých podle role (brand/ikony/rodina)
const AV_TONES = { child: ['peach', 'mint', 'sky', 'honey'] };
// 1–2, 3–5, 6–9 let; ve školce dvě varianty, ať sourozenci stejného věku nevypadají stejně
const kidImg = (k, i) => {
  const g = k.gender === 'f' ? 'holka' : 'kluk', a = Number(k.age) || 0;
  const band = a <= 2 ? '1-2' : a <= 5 ? '3-5' : '6-9';
  return `../brand/ikony/deti/${g}-${band}${band === '3-5' ? (i % 2 ? 'b' : 'a') : ''}.webp`;
};
const roleImg = (role) => `../brand/ikony/rodina/${ROLES[role] ? role : 'mama'}.webp`;
const avatar = (p, kind, i = 0) => kind === 'child'
  ? `<div class="av kid ${AV_TONES.child[i % 4]}" aria-hidden="true"><img src="${kidImg(p, i)}" alt=""></div>`
  : `<div class="av kid" aria-hidden="true"><img src="${roleImg(p.role)}" alt=""></div>`;

// ---------- Skloňování ----------
const CASES = [['nom', '1. pád – kdo'], ['gen', '2. pád – bez koho'], ['dat', '3. pád – komu'], ['acc', '4. pád – koho vidím'], ['voc', '5. pád – oslovení'], ['ins', '7. pád – s kým']];
const SOFT = 'žščřcjďťň';

function decline(name, gender) {
  const n = name.trim();
  const f = (gen, dat, acc, voc, ins) => ({ nom: n, gen, dat, acc, voc, ins });
  if (!n) return f('', '', '', '', '');
  const last = n.slice(-1).toLowerCase();
  const stem = n.slice(0, -1);
  if (gender === 'f') {
    if (last === 'a') {
      const s = stem.slice(-1).toLowerCase();
      if (SOFT.includes(s)) return f(stem + 'i', stem + 'e', stem + 'u', stem + 'o', stem + 'ou');
      const dat = { k: stem.slice(0, -1) + 'ce', h: stem.slice(0, -1) + 'ze', g: stem.slice(0, -1) + 'ze', r: stem.slice(0, -1) + 'ře' }[s]
        || ('lsz'.includes(s) ? stem + 'e' : stem + 'ě');
      return f(stem + 'y', dat, stem + 'u', stem + 'o', stem + 'ou');
    }
    if (last === 'e') return f(n, stem + 'i', stem + 'i', n, stem + 'í');
    return f(n, n, n, n, n); // Ester, Nikol – nesklonné
  }
  if (last === 'a') {
    const soft = SOFT.includes(stem.slice(-1).toLowerCase());
    return f(stem + (soft ? 'i' : 'y'), stem + 'ovi', stem + 'u', stem + 'o', stem + 'ou');
  }
  if (last === 'í') return f(n + 'ho', n + 'mu', n + 'ho', n, n + 'm');
  if (last === 'o') return f(stem + 'a', stem + 'ovi', stem + 'a', n, stem + 'em');
  let base = n;
  if (/ek$/i.test(n)) base = n.slice(0, -2) + 'k';
  if (/^(pavel|karel)$/i.test(n)) base = n.slice(0, -2) + 'l';
  const b = base.slice(-1).toLowerCase();
  if (SOFT.includes(b) || b === 'x') return f(base + 'e', base + 'ovi', base + 'e', base + 'i', base + 'em');
  let voc = base + 'e';
  if ('khg'.includes(b) || /ch$/i.test(base)) voc = base + 'u';
  else if (/[^aeiouyáéíóúůý]r$/i.test(base)) voc = base.slice(0, -1) + 'ře';
  return f(base + 'a', base + 'ovi', base + 'a', voc, base + 'em');
}

const ROLES = {
  mama: { label: 'Maminka', g: 'f', forms: { nom: 'maminka', gen: 'maminky', dat: 'mamince', acc: 'maminku', voc: 'maminko', ins: 'maminkou' } },
  tata: { label: 'Tatínek', g: 'm', forms: { nom: 'tatínek', gen: 'tatínka', dat: 'tatínkovi', acc: 'tatínka', voc: 'tatínku', ins: 'tatínkem' } },
  babi: { label: 'Babička', g: 'f', forms: { nom: 'babička', gen: 'babičky', dat: 'babičce', acc: 'babičku', voc: 'babičko', ins: 'babičkou' } },
  deda: { label: 'Dědeček', g: 'm', forms: { nom: 'dědeček', gen: 'dědečka', dat: 'dědečkovi', acc: 'dědečka', voc: 'dědečku', ins: 'dědečkem' } },
  teta: { label: 'Teta', g: 'f', forms: { nom: 'teta', gen: 'tety', dat: 'tetě', acc: 'tetu', voc: 'teto', ins: 'tetou' } },
  strejda: { label: 'Strýček', g: 'm', forms: { nom: 'strýček', gen: 'strýčka', dat: 'strýčkovi', acc: 'strýčka', voc: 'strýčku', ins: 'strýčkem' } },
  // sourozenci a mazlíčci: nejsou c.p1/c.p2 (šablony počítají s dospělým, který řídí, vaří, ukládá ke spaní).
  // Do pohádek jdou zvlášť: bratr/sestra jako c.sib (když chybí druhé dítě v profilu), pejsek/kočička jako c.pet.
  bratr: { label: 'Bratr', g: 'm', only: 'family', forms: { nom: 'bratr', gen: 'bratra', dat: 'bratrovi', acc: 'bratra', voc: 'bratře', ins: 'bratrem' } },
  sestra: { label: 'Sestra', g: 'f', only: 'family', forms: { nom: 'sestra', gen: 'sestry', dat: 'sestře', acc: 'sestru', voc: 'sestro', ins: 'sestrou' } },
  pes: { label: 'Pejsek', g: 'm', only: 'family', forms: { nom: 'pejsek', gen: 'pejska', dat: 'pejskovi', acc: 'pejska', voc: 'pejsku', ins: 'pejskem' } },
  kocka: { label: 'Kočička', g: 'f', only: 'family', forms: { nom: 'kočička', gen: 'kočičky', dat: 'kočičce', acc: 'kočičku', voc: 'kočičko', ins: 'kočičkou' } },
};
const inStories = (p) => ROLES[p.role] && !ROLES[p.role].only;

function inTownGuess(town) {
  const t = town.trim();
  if (!t) return '';
  const special = { praha: 'v Praze', brno: 'v Brně', plzeň: 'v Plzni', olomouc: 'v Olomouci', liberec: 'v Liberci', ostrava: 'v Ostravě', 'české budějovice': 'v Českých Budějovicích', 'hradec králové': 'v Hradci Králové', bratislava: 'v Bratislavě', košice: 'v Košicích', kladno: 'na Kladně' };
  if (special[t.toLowerCase()]) return special[t.toLowerCase()];
  const v = /^[vVfF]/.test(t) ? 've ' : 'v ';
  if (/ov$|ín$|ýn$/.test(t)) return v + t + 'ě';
  if (/ice$/.test(t)) return v + t.slice(0, -1) + 'ích';
  if (/any$/.test(t)) return v + t.slice(0, -1) + 'ech';
  if (/[dtnvbpm]a$/.test(t)) return v + t.slice(0, -1) + 'ě';
  return 've městě ' + t;
}

// ---------- Kontext pro pohádku ----------
// hrdinů může být víc – pády se spojí ("Toníkovi a Elišce"), slovesa přejdou do množného čísla
function ctx(heroes) {
  const fam = S.family;
  const one = heroes.length === 1;
  const allF = heroes.every((k) => k.gender === 'f');
  const sibRaw = fam.children.find((k) => !heroes.includes(k));
  const h = {};
  CASES.forEach(([k]) => { h[k] = listCz(heroes.map((x) => x.forms[k])); });
  const uniq = (a) => [...new Set(a.map((x) => x.toLowerCase()))];
  const mkParent = (p) => {
    const r = ROLES[p.role];
    const name = p.name ? p.forms : null;
    const full = r.forms.nom + (name ? ' ' + name.nom : '');
    return { ...r.forms, full, name, g: (m, f) => (r.g === 'f' ? f : m) };
  };
  const ps = fam.parents.filter(inStories).map(mkParent);
  // bratr nebo sestra z Rodiny zastoupí sourozence, když v profilu není druhé dítě (bez jména „bratr“, „sestra“)
  const sibM = sibRaw ? null : fam.parents.find((p) => p.role === 'bratr' || p.role === 'sestra');
  const sibG = sibRaw ? sibRaw.gender : sibM ? ROLES[sibM.role].g : null;
  const member = (roles) => { const p = fam.parents.find((x) => roles.includes(x.role)); return p ? { ...mkParent(p), kind: p.role } : null; };
  return {
    H: h.nom,
    h,
    // šablona může volat g() i ve větvi pro jedno dítě, která se pak nepoužije – proto náhrada za chybějící mpl
    g: (m, f, mpl = m, fpl) => (one ? (allF ? f : m) : allF ? fpl ?? mpl.replace(/li\b/g, 'ly') : mpl),
    n: (sg, pl) => (one ? sg : pl),
    sib: sibRaw ? sibRaw.forms : sibM ? (sibM.name ? sibM.forms : ROLES[sibM.role].forms) : null,
    sg: (m, f) => (sibG === 'f' ? f : m),
    // mazlíček a další příbuzní (kdekoli v Rodině, i když nejsou c.p1/c.p2), jinak null; tvary jako u rodičů
    pet: member(['pes', 'kocka']),
    babi: member(['babi']),
    deda: member(['deda']),
    teta: member(['teta']),
    strejda: member(['strejda']),
    p1: ps[0] || mkParent({ role: 'mama' }),
    p2: ps[1] || null,
    town: fam.home.town,
    inTown: fam.home.inTown || 'v jednom malém městečku',
    near: fam.home.near,
    attr: fam.home.attr,
    food: listCz(uniq(heroes.map((k) => k.food || 'palačinky'))),
    animal: listCz(uniq(heroes.map((k) => k.animal || 'pejsek'))),
  };
}
const heroes = () => {
  const sel = S.family.children.filter((k) => S.heroIds.includes(k.id)).slice(0, LIMIT.heroes);
  return sel.length ? sel : S.family.children.slice(0, 1);
};
const minutes = (segs) => Math.max(1, Math.round(segs.reduce((a, s) => a + s.t.split(/\s+/).length / 2 + (s.pause || 0) + 1, 0) / 60));
const coverImg = (st, ks) => (ks.every((k) => k.gender === 'f') && st.cover.imgF) || st.cover.img;
const unlocked = (st) => st.free || S.premium;
// Plus odemčený kódem (recenzenti obchodů, dárky): do kdy platí, ověřuje server (app_redeem_code)
const codeOn = () => !!(S.codeUntil && S.codeUntil > Date.now());
// Aplikace pro iPhone: kód „Mám kód“ tu není. App Store nedovoluje odemykat obsah vlastním kódem mimo nákup v aplikaci
// (pravidlo 3.1.1); kupóny pro iPhone jsou nabídkové kódy App Storu, které se uplatňují v App Storu.
const IOS_APP = !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios');
const yrs = (n) => `${n} ${n >= 2 && n <= 4 ? 'roky' : 'let'}`;

// úvodní prohlídka „Jak Ospalek funguje“ (první spuštění, od 1.31): krátká filmová animace místo vysvětlování –
// každý večer nová pohádka → hrdinou je vaše dítě → ve vašem městě s blízkými → teta Terezka čte → přes 100 pohádek.
// Celou prohlídku podkresluje jedna zvuková stopa (audio/prohlidka.mp3, 32 s: ukolébavka, třpyt, kouzlo, pejsek,
// hlas Jana přes tts-worker s ukázkou pohádky, cinknutí, harfa). Scény se řídí časem zvuku (INTRO_AT), bez zvuku
// (web bez klepnutí blokuje přehrávání) hodinami. Klepnutí přeskočí na další scénu, nahoře jde zvuk ztlumit.
// Po poslední scéně (i po Přeskočit) přijde přihlašovací stránka (screens.login), která rovnou vyzve k akci.
// Ukázková rodina je stejná jako na landingu: Toník z Benešova.
const INTRO_SRC = '../audio/prohlidka.mp3';
const INTRO_AT = [0, 4.3, 8.6, 12.9, 26, 31.6]; // začátky scén v sekundách, poslední číslo = konec
const INTRO_CC = [
  [13.6, 'Bylo nebylo, v <b>Benešově</b> stál jeden docela obyčejný dům.'],
  [18.3, 'A v tom domě bydlel <b>Toník</b>.'],
  [20.7, 'Jednoho večera uslyšel <b>Toník</b> za oknem tiché cinknutí.'],
];
const intro = { a: null, url: null, tick: null, base: 0, t0: 0, muted: false, blocked: false };
const introScene = (t) => { let i = 0; while (i < INTRO_AT.length - 2 && t >= INTRO_AT[i + 1]) i++; return i; };
function introClock() {
  const a = intro.a;
  return a && !a.paused && a.currentTime > 0 ? a.currentTime : intro.base + (performance.now() - intro.t0) / 1000;
}
function introStop() {
  clearInterval(intro.tick); intro.tick = null;
  if (intro.a) { intro.a.pause(); intro.a = null; }
  if (intro.url) { URL.revokeObjectURL(intro.url); intro.url = null; }
}
function introPlay() {
  const a = intro.a;
  if (!a || !a.src) return;
  a.play().then(() => { intro.blocked = false; introMuteBtn(); MERENI.once('intro_zvuk'); }).catch(() => { intro.blocked = true; introMuteBtn(); });
}
// spustí se při vstupu na obrazovku prohlídky (render), hodiny a zvuk běží přes všechny scény
function introStart() {
  introStop();
  intro.base = INTRO_AT[ui.intro || 0]; intro.t0 = performance.now();
  MERENI.once('intro_start');
  // nahrávku načteme celou do paměti (320 kB): posun při klepnutí pak funguje i tam, kde server neumí části souboru
  const a = intro.a = new Audio();
  a.muted = intro.muted;
  a.addEventListener('loadedmetadata', () => { if (intro.a === a) a.currentTime = introClock(); }, { once: true });
  fetch(INTRO_SRC).then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
    .then((b) => { if (intro.a === a) { a.src = intro.url = URL.createObjectURL(b); introPlay(); } })
    .catch(() => { if (intro.a === a) { a.src = INTRO_SRC; introPlay(); } });
  intro.tick = setInterval(introTick, 120);
}
function introTick() {
  if (ui.screen !== 'intro') return introStop();
  const a = intro.a;
  if (a && !a.paused && a.currentTime > 0) { intro.base = a.currentTime; intro.t0 = performance.now(); }
  const t = introClock();
  if (t >= INTRO_AT[INTRO_AT.length - 1]) return introFinish();
  const sc = introScene(t);
  if (sc !== (ui.intro || 0)) { ui.intro = sc; render(); }
  const cc = document.querySelector('.intro .in-cc');
  if (cc) {
    const line = INTRO_CC.filter(([x]) => t >= x).pop();
    const html = line ? line[1] : '&nbsp;';
    if (cc.dataset.html !== html) { cc.dataset.html = html; cc.innerHTML = html; cc.classList.remove('in-fade'); void cc.offsetWidth; cc.classList.add('in-fade'); }
  }
}
function introGoTo(n) {
  ui.intro = Math.max(0, Math.min(n, INTRO_AT.length - 2));
  intro.base = INTRO_AT[ui.intro]; intro.t0 = performance.now();
  if (intro.a) { try { intro.a.currentTime = intro.base; } catch (e) { /* zvuk ještě není načtený */ } if (intro.a.paused) introPlay(); }
  render();
}
function introDone() { introStop(); S.introSeen = Date.now(); store.set(S); }
function introFinish() { MERENI.once('intro_dokonceno'); introDone(); go('login'); }
const introNext = (st) => (st + 1 >= INTRO_AT.length - 1 ? introFinish() : introGoTo(st + 1));
const SPK = '<path d="M4 9v6h4l5 4V5L8 9H4z"/>';
function introMuteBtn() {
  const b = document.querySelector('.intro .in-mute');
  if (!b) return;
  const off = intro.muted || intro.blocked;
  b.classList.toggle('off', off);
  b.setAttribute('aria-label', off ? 'Zapnout zvuk' : 'Ztlumit zvuk');
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SPK}${off ? '<path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>' : '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>'}</svg>${intro.blocked && !intro.muted ? '<span>Zapnout zvuk</span>' : ''}`;
}
function introMute() {
  if (intro.blocked && !intro.muted) { introPlay(); return; }
  intro.muted = !intro.muted;
  if (intro.a) { intro.a.muted = intro.muted; if (!intro.muted && intro.a.paused) introPlay(); }
  introMuteBtn();
}
// scény: ilustrace přes celou obrazovku se pomalu přibližuje, nad ní plšík / jméno / město, dole věta slovo po slovu
const inWords = (t, d0 = 350) => t.split(' ').map((w, i) => `<span class="in-w" style="--d:${d0 + i * 130}ms">${w}</span>`).join(' ');
const inScene = (img, over, h, below = '') => `
    <div class="in-bg"><img src="../covers/${img}" alt=""></div>
    <div class="in-over">${over}</div>
    <div class="in-txt"><h2 class="in-h">${inWords(h)}</h2>${below}</div>`;
const inShelf = () => {
  const covers = STORIES.map((x) => x.cover && x.cover.img).filter(Boolean);
  const row = (k) => { const list = covers.filter((_, i) => i % 3 === k).slice(0, 10).map((src) => `<img src="${src}" alt="" loading="lazy" decoding="async">`).join(''); return list + list; };
  return [0, 1, 2].map((k) => `<div class="in-row"><div class="in-track ${k % 2 ? 'r' : 'l'}">${row(k)}</div></div>`).join('');
};
const INTRO_SLIDES = [
  () => inScene('mesicni-lodka.jpg', `<img class="in-mascot" src="${MASCOT.sleep}" alt="">`,
    'Každý večer nová pohádka', '<p class="in-p in-late">Na dobrou noc, s hudbou a zvuky.</p>'),
  () => inScene('jednorozci-hvezdna-louka.jpg', `
      <div class="in-name"><small>Pohádka o</small><b>Toníkovi</b>${Array.from({ length: 9 }, (_, i) => `<i class="in-spark" style="--i:${i}"></i>`).join('')}</div>`,
    'Hlavním hrdinou je vaše dítě'),
  () => inScene('mesto-usina.jpg', `
      <div class="in-pin"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>Benešov</div>
      <div class="in-fam">${['babi', 'pes', 'deda'].map((i, k) => `<img src="../brand/ikony/rodina/${i}.webp" alt="" style="--d:${1300 + k * 300}ms">`).join('')}</div>`,
    'Ve vašem městě, s babičkou i pejskem'),
  () => inScene('kapitan-nocni-svetlo.jpg', `
      <div class="in-rings"><i></i><i></i><i></i><img src="${MASCOT.head}" alt=""></div>`,
    'A teta Terezka ji přečte', '<p class="in-cc" aria-live="polite">&nbsp;</p>'),
  () => `
    <div class="in-shelf" aria-hidden="true">${inShelf()}</div>
    <div class="in-txt"><h2 class="in-h">${inWords('Přes 100 pohádek na dobrou noc')}</h2>
      <p class="in-p in-late">Klasické pohádky, dobrodružství i příběhy ze života.</p></div>`,
];

// přihlašovací stránka: tři řady obálek (každá řada dvakrát za sebou, aby posun navazoval)
const entRows = () => {
  const covers = STORIES.map((x) => x.cover && x.cover.img).filter(Boolean);
  return [0, 1, 2].map((k) => { const l = covers.filter((_, i) => i % 3 === k).slice(0, 9).map((src) => `<img src="${src}" alt="" decoding="async">`).join(''); return `<div class="ent-track ${k % 2 ? 'r' : 'l'}">${l}${l}</div>`; }).join('');
};

// ---------- Obrazovky ----------
const screens = {
  intro: () => {
    const st = ui.intro || 0;
    return `
    <div class="intro" data-step="${st}">
      <div class="in-top">
        <div class="in-bars">${INTRO_SLIDES.map((_, i) => `<i class="${i < st ? 'done' : i === st ? 'now' : ''}" style="--ms:${Math.round((INTRO_AT[i + 1] - INTRO_AT[i]) * 1000)}ms"></i>`).join('')}</div>
        <button class="in-mute" data-a="introMute"></button>
        <button class="in-skip" data-a="introSkip">Přeskočit</button>
      </div>
      <div class="in-stage" data-a="introNext">${INTRO_SLIDES[st]()}</div>
      <div class="in-stars" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--y:${(i * 53) % 60}%;--i:${i}"></i>`).join('')}</div>
    </div>`;
  },
  // přihlašovací stránka (od 1.32, po úvodní prohlídce, styl Readmio, varianta A „Stěna pohádek“ z koncepty/prihlaseni):
  // nahoře se pomalu posouvají tři šikmé řady obálek, plšík stojí na okraji panelu, pod ním jedna věta, přihlášení,
  // „Pokračovat bez přihlášení“ a odkazy na dokumenty. Noční jako prohlídka. Po přihlášení následuje průvodce první pohádkou (onb).
  login: () => {
    const auth = AUTH.can.google || AUTH.can.apple;
    return `
    <div class="login ent">
      <div class="ent-top" aria-hidden="true"><div class="ent-rows">${entRows()}</div></div>
      <div class="ent-body">
        <img class="ent-mascot" src="${MASCOT.trip}" alt="">
        <h1 class="ent-h">Pohádky, ve kterých hraje hlavní roli vaše dítě</h1>
        <p class="ent-sub">Přihlaste se a pohádky budete mít uložené i v novém telefonu.</p>
        <div class="ent-foot">
          ${auth ? `${loginButtons({ news: false })}<button class="linkbtn" data-a="start">Pokračovat bez přihlášení</button>` : '<button class="btn" data-a="start">Začít</button>'}
          <p class="fine">Pokračováním souhlasíte s <a href="../obchodni-podminky/" target="_blank" rel="noopener">obchodními podmínkami</a><br>a <a href="../ochrana-osobnich-udaju/" target="_blank" rel="noopener">zásadami ochrany osobních údajů</a>.</p>
        </div>
      </div>
    </div>`;
  },

  onb: () => {
    const steps = onbSteps();
    ui.step = Math.min(ui.step, steps.length - 1);
    return `
      ${steps.length > 1 ? `<div class="step-label">Krok ${ui.step + 1} ze ${steps.length}</div>
      <div class="progress"><div style="width:${((ui.step + 1) / steps.length) * 100}%"></div></div>` : ''}
      ${steps[ui.step]()}`;
  },

  lib: () => {
    const hs = heroes();
    const c = ctx(hs);
    const fits = (s) => hs.every((k) => k.age >= s.ages[0] && k.age <= s.ages[1]);
    // pořadí na poličce: nejdřív pohádky pro věk vybraných dětí, z nich ty ještě neslyšené
    const rank = (list) => list.map((s, i) => [s, (fits(s) ? 0 : 2) + (heardCount(s.id) ? 1 : 0), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map((x) => x[0]);
    const favs = favList();
    const banners = `
      ${navigator.onLine ? '' : `<div class="netnote">${I.down}<span><b>Jste bez internetu.</b> Pustit jdou stažené pohádky a ty, které jste už poslouchali.</span></div>`}`;
    // stránka jedné poličky („vše ›“): mřížka se dvěma filtry
    if (ui.shelf) {
      const base = ui.shelf === 'fav' ? favs : ui.shelf === 'all' ? STORIES : ui.shelf === 'free' ? STORIES.filter((s) => s.free) : ui.shelf === 'unheard' ? STORIES.filter((s) => !heardCount(s.id)) : STORIES.filter((s) => s.cats.includes(ui.shelf));
      const list = (ui.shelf === 'fav' ? base : rank(base)).filter((s) => (!ui.ageOnly || fits(s)) && (!ui.unheard || !heardCount(s.id)));
      const title = { fav: 'Oblíbené', all: 'Všechny pohádky', unheard: 'Ještě neslyšené', free: 'Pohádky zdarma' }[ui.shelf] || (CATEGORIES.find((k) => k.id === ui.shelf) || {}).label || '';
      const empty = ui.shelf === 'fav' && !base.length ? 'Zatím tu nic není. Hvězdičkou u pohádky si ji uložíte sem.'
        : ui.unheard ? 'Všechny pohádky z výběru už jste slyšeli.' : 'Pro tenhle výběr tu zatím nic není.';
      return `
      <div class="top">
        <button class="icon-btn" data-a="shelfBack" aria-label="Zpět na všechny poličky">${I.back}</button>
        <h1 class="grow">${catIcon(ui.shelf)}${esc(title)}</h1>
      </div>
      ${banners}
      ${base.length ? `<div class="hscroll">
        <button class="chip ${ui.ageOnly ? 'on' : ''}" data-a="age" aria-pressed="${ui.ageOnly}">${hs.length === 1 ? `Pro ${hs[0].age}leté` : 'Podle věku'}</button>
        ${ui.shelf === 'unheard' ? '' : `<button class="chip ${ui.unheard ? 'on' : ''}" data-a="unheard" aria-pressed="${ui.unheard}">Ještě neslyšené</button>`}
      </div>` : ''}
      <div class="grid">${list.map((s) => storyCard(s, c, hs)).join('') || `<div class="empty"><img src="${MASCOT.trip}" alt="">${empty}</div>`}</div>`;
    }
    const shelf = (key, label, list, ico = '') => list.length ? `
      <section class="shelf">
        <button class="shelf-h" data-a="shelf" data-id="${key}"><span class="shelf-t">${ico}${esc(label)}</span><span class="shelf-all">vše<span aria-hidden="true"> ›</span></span></button>
        <div class="shelf-row" data-k="${key}">${list.map((s) => storyCard(s, c, hs, true)).join('')}</div>
      </section>` : '';
    const heardAny = (S.history || []).some((x) => x.done);
    return `
      <div class="top lib-top">
        <h1>Pohádky pro ${esc(c.h.acc)}</h1>
      </div>
      <div class="lib-bar">
        <button class="fam-pill" data-a="family" aria-label="Rodina: děti, rodiče a bydliště"><span class="fam-avs">${S.family.children.slice(0, 3).map((k, i) => avatar(k, 'child', i)).join('')}</span>Rodina</button>
        <div class="top-btns"><button class="icon-btn" data-a="history" aria-label="Co jsme už slyšeli">${I.hist}</button><button class="icon-btn" data-a="settings" aria-label="Nastavení">${I.gear}</button></div>
      </div>
      ${banners}
      ${S.premium ? '' : shelf('free', 'Pohádky zdarma', rank(STORIES.filter((s) => s.free)))}
      ${todayCard(hs, c)}
      ${S.onboarded && S.notify === undefined && DAILY.supported() && doneCount() >= 3 ? `<div class="person remind-ask"><div class="av lavender">${I.bell}</div><div class="nm"><b>Připomenout vám večer pohádku?</b><span>Každý den v ${DAILY.hour()}:00 přijde upozornění s pohádkou dne. Vypnout to jde kdykoli v nastavení.</span><span class="err" id="remindMsg"></span></div><button class="btn small" data-a="remindYes">Ano</button><button class="btn small ghost" data-a="remindNo">Ne, díky</button></div>` : ''}
      ${S.family.children.length > 1 ? `
        <div class="section-t">Hlavní hrdinové <span class="hint">– vyberte jednoho nebo víc</span></div>
        <div class="chips">${S.family.children.map((k) => `<button class="chip ${hs.includes(k) ? 'on' : ''}" data-a="hero" data-id="${k.id}" aria-pressed="${hs.includes(k)}">${hs.includes(k) ? '✓ ' : ''}${esc(k.forms.nom)}</button>`).join('')}</div>` : ''}
      ${S.premium && ui.trial && ui.trial.renews ? `<div class="person" style="margin-bottom:12px"><div class="nm"><b>Zkušební doba končí ${trialWhen(ui.trial.end)}</b><span>Pak ${PRICE.text} měsíčně. Když nechcete pokračovat, zrušte předplatné nejpozději ${trialWhen(new Date(ui.trial.end - 24 * 3600e3))}.</span></div><button class="btn small ghost" data-a="unsub">Spravovat</button></div>` : ''}
      ${S.premium ? '' : `<button class="promo" data-a="paywall"><img src="${MASCOT.mark}" alt=""><div><b>Odemkněte všechny pohádky</b><span>${PRICE.trial ? `${dny(PRICE.days)} zdarma, pak ${PRICE.text} měsíčně` : `${PRICE.text} měsíčně, zrušit můžete kdykoli`}</span></div></button>`}
      ${SYNC.on && S.analytics === undefined ? `<div class="person" style="margin-bottom:12px"><div class="nm"><b>Pomůžete nám zlepšovat pohádky?</b><span>Uvidíme, které pohádky posloucháte a jak dlouho. Bez souhlasu jen anonymně. Změnit to můžete kdykoli v nastavení.</span></div><button class="btn small" data-a="analytics" data-v="1">Ano</button><button class="btn small ghost" data-a="analytics" data-v="0">Ne, díky</button></div>` : ''}
      ${shelf('fav', 'Oblíbené', favs, `<span class="shelf-star">${I.star}</span>`)}
      ${heardAny ? shelf('unheard', 'Ještě neslyšené', rank(STORIES.filter((s) => !heardCount(s.id)))) : ''}
      ${shelfCats().map((k) => shelf(k.id, k.label, rank(STORIES.filter((s) => s.cats.includes(k.id))), catIcon(k.id))).join('')}
      <button class="btn ghost all-btn" data-a="shelf" data-id="all">Všechny pohádky (${STORIES.length})</button>`;
  },

  more: () => (moreSteps[ui.more] || moreSteps.parents)(),

  history: () => {
    const h = S.history || [];
    const done = h.filter((x) => x.done);
    const kinds = new Set(done.map((x) => x.id)).size;
    const when = (t) => new Date(t).toLocaleString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    return `
    <div class="top">
      <h1>Co jsme už slyšeli</h1>
      <button class="icon-btn" data-a="back" aria-label="Zpět">${I.close}</button>
    </div>
    ${h.length ? `
      <p class="note">Dohráno ${done.length}× · ${kinds} z ${STORIES.length} pohádek. Ukládá se jen v tomhle zařízení.</p>
      <div class="hist">${h.slice(0, 50).map((x) => {
        const st = STORIES.find((s) => s.id === x.id);
        return `<button class="person" data-a="open" data-id="${x.id}"${st ? '' : ' disabled'}>
          <div class="av" style="background:${st ? catColor(st) : 'var(--line)'}">${st ? catIcon(st.cats[0], 'cat-ico') : ''}</div>
          <div class="nm"><b>${esc(x.title)}</b><span>${when(x.at)} · ${esc(x.who)} · ${x.done ? 'celá' : `rozposlechnutá (${Math.round(x.part * 100)} %)`}</span></div>
        </button>`;
      }).join('')}</div>
      <div class="footer-actions"><button class="btn ghost" data-a="clearHistory">Smazat historii poslechu</button></div>`
    : `<div class="empty"><img src="${MASCOT.head}" alt="">Zatím jste žádnou pohádku neposlouchali. Až nějakou pustíte, objeví se tady.</div>`}`;
  },

  // Rodina: všechno, co Ospalek používá v pohádkách (děti, rodiče a blízcí, bydliště)
  family: () => `
    <div class="top">
      <h1>Rodina</h1>
      <button class="icon-btn" data-a="back" aria-label="Zpět">${I.close}</button>
    </div>
    <p class="note" style="margin:-8px 0 4px">Tohle všechno Ospalek používá v pohádkách.</p>
    <div class="section-t">Hlavní hrdinové <span class="hint">– děti, o kterých pohádky jsou</span></div>${peopleList('child')}
    <div class="section-t">Další postavy <span class="hint">– rodina a mazlíčci, kteří v pohádkách hrdinům pomáhají</span></div>${peopleList('parent')}
    <div class="section-t">Kde bydlíte</div>
    <div class="person"><div class="av mint">${I.home}</div><div class="nm"><b>${esc(S.family.home.town || 'Nevyplněno')}</b><span>${esc([...S.family.home.near, ...S.family.home.attr].join(', ') || 'Bez míst v okolí')}</span></div><button class="btn small ghost" data-a="editHome">Upravit</button></div>`,

  // Nastavení: účet, předplatné a technické věci (rodina má vlastní obrazovku)
  settings: () => `
    <div class="top">
      <h1>Nastavení</h1>
      <button class="icon-btn" data-a="back" aria-label="Zpět">${I.close}</button>
    </div>
    ${accountSettings()}
    <div class="section-t">Předplatné</div>
    <div class="person"><div class="av ${S.premium ? 'honey' : ''}">${S.premium ? I.star : I.lock}</div><div class="nm"><b>${S.premium ? `${APP_NAME} Plus${BILLING.native || codeOn() ? '' : ' (demo)'}` : 'Zdarma – 3 pohádky'}</b><span>${S.premium && codeOn() ? `Odemčeno kódem do ${new Date(S.codeUntil).toLocaleDateString('cs-CZ')}.` : BILLING.native ? (S.premium ? 'Spravujete ho v nastavení předplatných App Store nebo Google Play.' : 'Koupili jste ho už na jiném zařízení? Klepněte na Odemknout → Obnovit nákupy.') : 'Předplatné se kupuje v mobilní aplikaci.'}</span></div>
      ${S.premium ? (codeOn() ? '' : `<button class="btn small ghost" data-a="unsub">${BILLING.native ? 'Spravovat' : 'Zrušit'}</button>`) : '<button class="btn small" data-a="paywall">Odemknout</button>'}</div>
    ${SYNC.on && !IOS_APP ? '<p class="note" style="margin-top:6px">Máte kód nebo kupón? <a href="#" data-a="codeSheet">Uplatnit kód</a></p>' : ''}
    ${remindSettings()}
    <div class="section-t">Poslech bez internetu</div>
    <div class="person"><div class="av mint">${I.check}</div><div class="nm"><b id="offStat">Zjišťuji, co je staženo…</b><span>Vyberte pohádky, které chcete pustit i v autě nebo na chalupě bez signálu. V knihovně je poznáte podle zelené fajfky.</span></div></div>
    <div class="row-btns"><button class="btn small" data-a="offlinePick">${I.down} Vybrat pohádky</button><button class="btn small ghost" data-a="clearOffline">Smazat stažené</button></div>
    ${SYNC.on ? `<div class="section-t">Statistiky</div>
    <div class="person"><div class="nm"><b>Sdílet statistiky poslechu</b><span>${S.analytics ? 'Zapnuto: vidíme, které pohádky vaše rodina poslouchá a jak dlouho.' : 'Vypnuto: poslechy posíláme jen anonymně, bez vazby na vaši rodinu.'}</span></div><button class="btn small ${S.analytics ? 'ghost' : ''}" data-a="analytics" data-v="${S.analytics ? 0 : 1}">${S.analytics ? 'Vypnout' : 'Zapnout'}</button></div>` : ''}
    ${MERENI.on ? `<div class="person"><div class="nm"><b>Měření reklam</b><span>${S.ads ? 'Zapnuto: Google nám měří, ze které reklamy jste přišli a jestli jste se dostali k pohádkám.' : 'Vypnuto: Google dostává jen anonymní signály bez vazby na vaše zařízení.'}</span></div><button class="btn small ${S.ads ? 'ghost' : ''}" data-a="adsToggle" data-v="${S.ads ? 0 : 1}">${S.ads ? 'Vypnout' : 'Zapnout'}</button></div>` : ''}
    <p class="note" style="margin-top:6px"><a href="../obchodni-podminky/" target="_blank" rel="noopener">Obchodní podmínky</a> · <a href="../ochrana-osobnich-udaju/" target="_blank" rel="noopener">Ochrana osobních údajů</a></p>
    <div class="section-t">Vzhled</div>
    <div class="seg">${[['auto', 'Podle času'], ['light', 'Den'], ['dark', 'Noc']].map(([v, l]) => `<button data-a="theme" data-v="${v}" class="${(S.theme || 'auto') === v ? 'on' : ''}">${l}</button>`).join('')}</div>
    <p class="note" style="margin-top:6px">Podle času: od 19 do 7 hodin je zapnutý noční režim.</p>
    <div class="footer-actions"><button class="btn ghost" data-a="reset">Smazat účet a všechna data</button></div>`,
};

// krátká zpráva dole na obrazovce (stejný vzhled jako oznámení o nových pohádkách)
function toast(msg) {
  document.querySelector('.fresh-toast')?.remove();
  const t = document.createElement('div');
  t.className = 'fresh-toast';
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.classList.add('out'), 5000);
  setTimeout(() => t.remove(), 5600);
}

// ---------- přihlášení (auth.js) ----------
const signedIn = () => !!(S.user && (S.user.provider === 'google' || S.user.provider === 'apple') && S.user.email);
const GLOGO = '<svg viewBox="0 0 48 48" aria-hidden="true" class="glogo"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.5z"/></svg>';
const ALOGO = '<svg viewBox="0 0 24 24" aria-hidden="true" class="alogo"><path fill="currentColor" d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7-1.1-1.7-2.9-1.9-3.5-1.9-1.5-.2-2.9.9-3.7.9-.8 0-1.9-.9-3.2-.8-1.6 0-3.1 1-4 2.4-1.7 3-.4 7.3 1.2 9.7.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.5-1-2.5-3.8zM14 5.5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z"/></svg>';
function loginButtons({ news = true } = {}) {
  return `<div class="login-btns">
    ${AUTH.can.apple ? `<button class="btn apple" data-a="login" data-p="apple">${ALOGO} Pokračovat s Apple</button>` : ''}
    ${AUTH.can.google ? `<button class="btn google" data-a="login" data-p="google">${GLOGO} Pokračovat s Googlem</button>` : ''}
    ${news ? `<label class="news"><input type="checkbox" id="newsOpt"${S.news ? ' checked' : ''}> Pošlete mi e-mail, když přibydou nové pohádky nebo bude nějaká akce (jde kdykoli zrušit)</label>` : ''}
    <p class="err" id="loginErr" role="alert"></p>
  </div>`;
}
function accountSettings() {
  if (!AUTH.can.google && !AUTH.can.apple && !signedIn()) return '';
  if (signedIn()) {
    const via = S.user.provider === 'apple' ? 'Apple' : 'Google';
    return `<div class="section-t">Účet</div>
    <div class="person"><div class="av sky">${S.user.provider === 'apple' ? ALOGO : GLOGO}</div><div class="nm"><b>${esc(S.user.email)}</b><span>Přihlášeno přes ${via}. Podle e-mailu vám pomůžeme, když bude něco potřeba, a účet si obnovíte na jiném telefonu.</span></div><button class="btn small ghost" data-a="logout">Odhlásit</button></div>
    <div class="person"><div class="nm"><b>Novinky a akce e-mailem</b><span>${S.news ? 'Zapnuto: občas pošleme novinky, nové pohádky a akce.' : 'Vypnuto: posíláme jen to, co se týká vašeho účtu a předplatného.'}</span></div><button class="btn small ${S.news ? 'ghost' : ''}" data-a="news">${S.news ? 'Vypnout' : 'Zapnout'}</button></div>`;
  }
  return `<div class="section-t">Účet</div>
    <div class="person"><div class="nm"><b>Bez přihlášení</b><span>Přihlaste se, když chcete mít účet uložený i pro jiný telefon a abychom vám mohli pomoct, kdyby něco nefungovalo.</span></div></div>
    ${loginButtons()}`;
}
async function login(el) {
  if (el.disabled) return;
  const err = document.getElementById('loginErr');
  const news = document.getElementById('newsOpt');
  document.querySelectorAll('[data-a=login]').forEach((b) => { b.disabled = true; });
  if (err) err.textContent = '';
  try {
    let r = await AUTH.signIn(el.dataset.p);
    if (!r) return; // okno přihlášení zavřené
    if (r.exists) {
      // Google / Apple účet už u Ospalka má účet (jiný telefon, nebo stejný e-mail): nabídnout sloučení
      const who = r.email || 'tímto e-mailem';
      if (!confirm(`Účet ${who} už u Ospalka máte.\n\nSpojit ho s tímto telefonem? Účet ${who} bude hlavní a přenesou se do něj děti, poslechy, hodnocení i předplatné z tohoto telefonu.`)) return;
      S.news = !!(news && news.checked);
      r = await AUTH.merge(r, { ...S, user: { provider: r.provider, email: r.email || '' } });
      r.merged = true;
    }
    S.user = { provider: r.provider, email: r.email || '', name: r.name || '' };
    S.news = !!(news && news.checked);
    save();
    if (ui.screen === 'login') go(S.onboarded ? 'lib' : 'onb'); else render();
    toast(r.merged ? `Účty jsou spojené. Přihlášeno jako ${r.email}.` : `Přihlášeno jako ${r.email}.`);
  } catch (e) {
    if (err) err.textContent = e.message || 'Přihlášení se nepovedlo.';
  } finally {
    document.querySelectorAll('[data-a=login]').forEach((b) => { b.disabled = false; });
  }
}

function peopleList(kind) {
  const arr = kind === 'child' ? S.family.children : S.family.parents;
  return `<div class="people">${arr.map((p, i) => `
    <div class="person">
      ${avatar(p, kind, i)}
      <div class="nm"><b>${esc(kind === 'child' ? p.forms.nom : ROLES[p.role].label + (p.name ? ' ' + p.forms.nom : ''))}</b>
      <span>${kind === 'child' ? `${yrs(p.age)} · ${esc(p.food || '—')} · ${esc(p.animal || '—')}` : (inStories(p) ? 'v pohádkách: „' : 'v některých pohádkách: „') + esc(ROLES[p.role].forms.nom + (p.name ? ' ' + p.forms.nom : '')) + '“'}</span></div>
      <button class="btn small ghost" data-a="editPerson" data-kind="${kind}" data-id="${p.id}">Upravit</button>
    </div>`).join('')}</div>
    ${arr.length < (kind === 'child' ? kidsMax() : LIMIT.parents)
      ? `<button class="add" data-a="addPerson" data-kind="${kind}">+ Přidat ${kind === 'child' ? 'dítě' : 'člena rodiny nebo mazlíčka'}</button>`
      : kind === 'child' && arr.length < LIMIT.children
        ? `<button class="add plus" data-a="paywall">+ Přidat druhé dítě <span>s ${APP_NAME} Plus</span></button>`
        : `<p class="note">${kind === 'child' ? `Víc než ${LIMIT.children} děti přidat nejde.` : `Víc než ${LIMIT.parents} blízkých přidat nejde.`}</p>`}`;
}

const stepKids = () => `
  <img class="onb-mascot" src="${MASCOT.head}" alt="">
  <h1>Kdo bude hlavní hrdina?</h1>
  <p class="lead">Přidejte své dítě. Pohádky budou o něm – s jeho jménem, oblíbeným jídlem i zvířátkem.${S.premium ? ` Můžete přidat až ${LIMIT.children} děti.` : ` Druhé dítě přidáte s ${APP_NAME} Plus.`}</p>
  ${peopleList('child')}
  <div class="footer-actions"><button class="btn" data-a="finish" ${S.family.children.length ? '' : 'disabled'}>Hotovo – pustit první pohádku</button></div>`;

const stepParents = () => `
  <h1>Kdo s nimi zažije dobrodružství?</h1>
  <p class="lead">Maminka, tatínek, babička… V pohádkách se objeví vedle dětí.</p>
  ${peopleList('parent')}
  <div class="footer-actions">
    <button class="btn" data-a="next">${S.family.parents.length ? 'Pokračovat' : 'Přeskočit'}</button>
    <button class="link" data-a="prev">Zpět</button>
  </div>`;

const stepHome = () => `
  <h1>Kde bydlíte?</h1>
  <p class="lead">Pohádky se pak budou odehrávat na místech, která děti znají. Stačí obec. Přesnou adresu nepotřebujeme.</p>
  ${homeForm()}
  <div class="footer-actions">
    ${onbSteps().length > 3 ? '<button class="btn" data-a="homeNext">Pokračovat</button>' : '<button class="btn" data-a="finish">Hotovo – jdeme na pohádky</button>'}
    <button class="link" data-a="prev">Zpět</button>
  </div>`;

// Poslední krok: svolení k večerní připomínce. Prohlížeč se na povolení zeptá až po klepnutí na „Ano“.
const stepRemind = () => {
  const hs = heroes();
  const st = DAILY.pick(STORIES);
  const name = st ? st.title(ctx(hs)) : 'Hvězdička';
  return `
  <img class="onb-mascot" src="${MASCOT.sleep}" alt="">
  <h1>Připomenout večer pohádku?</h1>
  <p class="lead">Každý den v ${DAILY.hour()}:00 vám Ospalek připomene, že je čas na pohádku, a prozradí, která je pohádkou dne.</p>
  <div class="notif-demo" aria-hidden="true"><img src="icon-192.png" alt=""><div><b>Je čas na pohádku 🌙</b><span>Čeká na vás pohádka „${esc(name)}“.</span></div><small>${DAILY.hour()}:00</small></div>
  ${DAILY.needsInstall() ? `<p class="note">Na iPhonu chodí upozornění jen z Ospalka přidaného na plochu: v Safari klepněte na <b>Sdílet → Přidat na plochu</b>, otevřete Ospalka z plochy a připomínku zapněte v nastavení.</p>
  <div class="footer-actions"><button class="btn" data-a="remindNo">Rozumím, pokračovat</button><button class="link" data-a="prev">Zpět</button></div>` : `
  <div class="footer-actions">
    <button class="btn" data-a="remindYes">Ano, připomínat</button>
    <button class="link" data-a="remindNo">Teď ne</button>
  </div>
  <p class="note" id="remindMsg">Telefon se vás zeptá, jestli může Ospalek posílat upozornění. Vypnout to jde kdykoli v nastavení.</p>`}`;
};
// Nastavení před první pohádkou je jen dítě (7. 12. 2026, cesta k první pohádce co nejkratší). Rodinu, bydliště
// a připomínku nabídneme postupně po dohraných pohádkách (moreAsk), pohádky si zatím poradí bez nich.
const onbSteps = () => [stepKids];

// ---------- doplnění po dohraných pohádkách ----------
// Po zavření přehrávače s dohranou pohádkou se zeptáme na jednu další věc: po 1. dohrané na rodinu, po 2. na bydliště,
// po 3. na večerní připomínku. Na každou jen jednou (S.asked), doplnit jde i později v Rodině a Nastavení.
// první pohádka po nastavení: zdarma (s Plus jakákoli), pro věk vybraných dětí, ještě neslyšená
function firstStory() {
  const hs = heroes();
  const pool = STORIES.filter((s) => s.free || S.premium);
  const fits = (s) => hs.every((k) => k.age >= s.ages[0] && k.age <= s.ages[1]);
  return pool.find((s) => fits(s) && !heardCount(s.id)) || pool.find((s) => !heardCount(s.id)) || pool[0] || null;
}
const doneCount = () => (S.history || []).filter((x) => x.done).length;
function moreAsk() {
  const n = doneCount(), a = S.asked || {};
  if (n >= 1 && !a.parents && !S.family.parents.length) return 'parents';
  if (n >= 2 && !a.home && !S.family.home.town) return 'home';
  if (n >= 3 && !a.remind && S.notify === undefined && (DAILY.supported() || DAILY.needsInstall())) return 'remind';
  return null;
}
const moreFoot = (main) => `<div class="footer-actions">${main ? `<button class="btn" data-a="moreDone">${main}</button>` : ''}<button class="link" data-a="moreDone">Teď ne</button></div>`;
const moreSteps = {
  parents: () => {
    const c = ctx(heroes());
    return `
  <img class="onb-mascot" src="${MASCOT.head}" alt="">
  <h1>Kdo s ${esc(c.h.ins)} zažije dobrodružství?</h1>
  <p class="lead">Přidejte maminku, tatínka, babičku nebo mazlíčka. V dalších pohádkách se objeví vedle ${esc(c.h.gen)}.</p>
  ${peopleList('parent')}
  ${moreFoot(S.family.parents.length ? 'Hotovo – zpět na pohádky' : '')}`;
  },
  home: () => `
  <h1>Kde bydlíte?</h1>
  <p class="lead">Další pohádky se pak budou odehrávat na místech, která děti znají. Stačí obec. Přesnou adresu nepotřebujeme.</p>
  ${homeForm()}
  ${moreFoot('Uložit – zpět na pohádky')}`,
  remind: () => stepRemind(),
};

// ---------- Oblíbené a karta pohádky ----------
// Oblíbené jsou jen v zařízení (localStorage spolu s rodinou), na server se neposílají. Nově přidané jsou první.
const isFav = (id) => (S.favs || []).includes(id);
const favList = () => (S.favs || []).map((id) => STORIES.find((s) => s.id === id)).filter(Boolean);
const favBtn = (id, cls = 'fav') => `<button class="${cls}${isFav(id) ? ' on' : ''}" data-a="fav" data-id="${id}" aria-pressed="${isFav(id)}" aria-label="${isFav(id) ? 'Odebrat z oblíbených' : 'Přidat do oblíbených'}">${I.star}</button>`;
function storyCard(s, c, hs, small = false) {
  const n = heardCount(s.id);
  return `
    <div class="card-w">
      <button class="card" data-a="open" data-id="${s.id}">
        <div class="cover" style="--g1:${s.cover.g1};--g2:${s.cover.g2}">
          ${s.cover.img ? `<img src="${coverImg(s, hs)}" alt="" loading="lazy">` : s.cover.emoji}
          ${s.free && !S.premium ? '<span class="badge free">Zdarma</span>' : ''}
          ${unlocked(s) ? '' : `<span class="badge lock">${I.lock}${small ? '<span class="sr-only">Zamčeno</span>' : 'Zamčeno'}</span>`}
          <span class="badge off" hidden>${I.check}<span class="sr-only">Staženo</span></span>
          ${n ? `<span class="badge heard">✓${small ? `${n > 1 ? ` ${n}×` : ''}<span class="sr-only"> poslechnuto</span>` : ` Poslechnuto${n > 1 ? ` ${n}×` : ''}`}</span>` : ''}
        </div>
        <h3>${esc(s.title(c))}</h3>
        <div class="meta">${catIcon(s.cats[0], 'cat-ico sm')}${minutes(s.text(c))} min · ${s.ages[0]}–${s.ages[1]} let</div>
      </button>
      ${favBtn(s.id)}
    </div>`;
}

// ---------- Pohádka dne ----------
function todayCard(hs, c) {
  const st = DAILY.pick(STORIES);
  if (!st) return '';
  return `
    <button class="today" data-a="open" data-id="${st.id}" style="--g1:${st.cover.g1};--g2:${st.cover.g2};--cat:${catColor(st)}">
      <div class="today-cover">${st.cover.img ? `<img src="${coverImg(st, hs)}" alt="">` : st.cover.emoji}</div>
      <div class="today-txt">
        <span class="today-tag">${I.star} Pohádka dne</span>
        <h2>${esc(st.title(c))}</h2>
        <span class="meta">${catIcon(st.cats[0], 'cat-ico sm')}${minutes(st.text(c))} min · ${esc(catLabel(st))}${heardCount(st.id) ? ' · ✓ poslechnuto' : ''}</span>
      </div>
      <span class="today-play" aria-hidden="true">${unlocked(st) ? I.play : I.lock}</span>
    </button>`;
}

// Názvy pohádek se jménem dětí pro upozornění (doplní je sw.js, na server nejdou). Jen se zapnutou připomínkou.
function saveTitles(force) {
  if (!force && S.notify !== true) return;
  const c = ctx(heroes());
  const map = {};
  STORIES.forEach((st) => { try { map[st.id] = st.title(c); } catch (e) { /* šablona bez dat */ } });
  DAILY.titles(map);
}

// Nastavení: večerní připomínka
function remindSettings() {
  if (!DAILY.supported() && !DAILY.needsInstall()) return '';
  const h = `${DAILY.hour()}:00`;
  if (DAILY.needsInstall()) return `<div class="section-t">Večerní připomínka</div>
    <div class="person"><div class="av lavender">${I.bell}</div><div class="nm"><b>Jen z aplikace na ploše</b><span>Na iPhonu v Safari klepněte na Sdílet → Přidat na plochu, otevřete Ospalka z plochy a připomínku zapněte tady.</span></div></div>`;
  const blocked = DAILY.permission() === 'denied';
  const on = S.notify === true && !blocked;
  return `<div class="section-t">Večerní připomínka</div>
    <div class="person"><div class="av lavender">${I.bell}</div><div class="nm"><b>${on ? `Zapnuto: každý den v ${h}` : blocked ? 'Upozornění jsou zakázaná' : 'Vypnuto'}</b><span id="remindMsg">${on ? 'Upozornění „Je čas na pohádku“ s pohádkou dne.' : blocked ? 'Povolte je v nastavení prohlížeče nebo telefonu u webu Ospalek, pak tady připomínku zapněte.' : `Každý den v ${h} připomeneme, že je čas na pohádku, a prozradíme pohádku dne.`}</span></div>
    ${on ? '<button class="btn small ghost" data-a="remindOff">Vypnout</button>' : `<button class="btn small" data-a="remindYes"${blocked ? ' disabled' : ''}>Zapnout</button>`}</div>`;
}

// Obec podle polohy: na iPhonu a na webu ano, v aplikaci pro Android ne (Google Play u aplikací pro děti polohu nepovolí,
// manifest ji od verze 1.25 nemá, viz mobile/android/app/src/main/AndroidManifest.xml)
const LOCATION_ON = !(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android');

function homeForm() {
  const h = S.family.home;
  const chips = (opts, sel, kind) => opts.map((o, i) => `<button class="chip ${sel.includes(o) ? 'on' : ''}" data-a="toggleSpot" data-kind="${kind}" data-i="${i}">${esc(o)}</button>`).join('');
  return `
    <label for="town">Obec nebo město</label>
    ${LOCATION_ON ? `<div class="row"><input id="town" maxlength="${LIMIT.place}" placeholder="např. Benešov" value="${esc(h.town)}" autocomplete="address-level2"><button class="btn small ghost" style="flex:0 0 auto" data-a="useLocation">${I.home} Podle polohy</button></div>` : `<input id="town" maxlength="${LIMIT.place}" placeholder="např. Benešov" value="${esc(h.town)}" autocomplete="address-level2">`}
    <label for="inTown">Jak doma říkáte: „bydlíme …“</label>
    <input id="inTown" maxlength="${LIMIT.place + 4}" placeholder="v Benešově" value="${esc(h.inTown)}">
    <div id="spotsMsg" class="note" style="margin-top:8px"></div>
    ${h.nearOpts.length ? `<div class="section-t">Obce v okolí</div><div class="chips">${chips(h.nearOpts, h.near, 'near')}</div>` : ''}
    ${h.attrOpts.length ? `<div class="section-t">Výletní místa</div><div class="chips">${chips(h.attrOpts, h.attr, 'attr')}</div>` : ''}
    <label for="addSpot">Přidat vlastní oblíbené místo</label>
    <div class="row"><input id="addSpot" maxlength="${LIMIT.place}" placeholder="např. Zoo Dvůr Králové"><button class="btn small ghost" style="flex:0 0 auto" data-a="addSpot">Přidat</button></div>`;
}

// ---------- Obec podle polohy telefonu ----------
// Rodič si může obec nechat najít podle polohy. Poloha se zaokrouhlí na ~100 m (u menších přesnost obec netrefí) a jen jednou se pošle
// OpenStreetMap (Nominatim), který vrátí název obce. Souřadnice nikam neukládáme, zůstane jen obec.
// (Dřívější „Najít okolí“ přes Overpass bylo nespolehlivé: veřejné servery v aplikaci neodpovídaly.)
async function useLocation(el) {
  const msg = document.getElementById('spotsMsg');
  const say = (t, err) => { if (msg) msg.innerHTML = err ? `<span class="err">${esc(t)}</span>` : esc(t); };
  // v mobilní aplikaci doplněk @capacitor/geolocation (poloha ze služeb telefonu, stačí přibližná),
  // na webu poloha prohlížeče
  const G = window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins && Capacitor.Plugins.Geolocation;
  if (!G && !navigator.geolocation) return say('Polohu tady zjistit nejde. Napište obec ručně.', true);
  if (el) el.disabled = true;
  say('Zjišťuji, kde jste…');
  try {
    const opts = { enableHighAccuracy: false, timeout: 20000, maximumAge: 10 * 60 * 1000 };
    let pos;
    if (G) {
      let perm = await G.checkPermissions().catch(() => null);
      if (!perm || (perm.coarseLocation !== 'granted' && perm.location !== 'granted')) perm = await G.requestPermissions({ permissions: ['coarseLocation'] });
      if (perm.coarseLocation !== 'granted' && perm.location !== 'granted') throw Object.assign(new Error('denied'), { code: 1 });
      const fail = (e) => {
        if (/disabled|services/i.test((e && e.message) || '')) throw new Error('V telefonu je vypnutá poloha. Zapněte ji, nebo napište obec ručně.');
        throw Object.assign(new Error('timeout'), { code: 3 });
      };
      // čerstvá poloha nepřišla (vnitřek domu, slabý signál): stačí i poslední známá z dneška
      pos = await G.getCurrentPosition(opts)
        .catch((e) => (/disabled|services/i.test((e && e.message) || '') ? fail(e) : G.getCurrentPosition({ ...opts, timeout: 5000, maximumAge: 24 * 3600 * 1000 })))
        .catch(fail);
    } else {
      pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, opts));
    }
    const lat = pos.coords.latitude.toFixed(3), lon = pos.coords.longitude.toFixed(3);
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=13&accept-language=cs&lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(15000) });
    const a = r.ok ? (await r.json()).address || {} : {};
    const town = a.village || a.town || a.city || a.municipality || '';
    if (!town) throw new Error('Obec podle polohy jsme nenašli. Napište ji ručně.');
    if (a.country_code && !['cz', 'sk'].includes(a.country_code)) throw new Error('Pohádky zatím umí jen obce v Česku a na Slovensku. Napište obec ručně.');
    const t = document.getElementById('town');
    if (!t) return;
    t.value = cleanText(town, LIMIT.place);
    t.dispatchEvent(new Event('input', { bubbles: true })); // doplní „bydlíme v …“
    say(`Našli jsme: ${t.value}. Zkontrolujte, jestli sedí, a případně opravte.`);
  } catch (e) {
    say(e && e.code === 1 ? 'Polohu jste nepovolili. Napište obec ručně.' : e && e.code ? 'Polohu se nepodařilo zjistit. Napište obec ručně.' : (e && e.message) || 'Obec se nepodařilo najít. Napište ji ručně.', true);
  } finally {
    if (el) el.disabled = false;
  }
}
function syncHome() {
  const t = document.getElementById('town'), i = document.getElementById('inTown');
  if (!t) return;
  const h = S.family.home;
  const town = cleanText(t.value, LIMIT.place);
  const inTown = cleanText(i.value, LIMIT.place + 4);
  if ((town !== h.town || (inTown && inTown !== h.inTown)) && !useChange()) {
    t.value = h.town; i.value = h.inTown;
    const msg = document.getElementById('spotsMsg'); if (msg) msg.innerHTML = `<span class="err">${changesOut}</span>`;
    return false;
  }
  if (town !== h.town) { h.town = town; if (!i.value.trim() || i.dataset.auto) i.value = inTownGuess(h.town); }
  h.inTown = cleanText(i.value, LIMIT.place + 4) || inTownGuess(h.town);
  save();
}

// ---------- Formulář osoby ----------
function personSheet(kind, id) {
  const arr = kind === 'child' ? S.family.children : S.family.parents;
  const p = arr.find((x) => x.id === id) || (kind === 'child' ? { gender: 'm', age: 5, forms: decline('', 'm') } : { role: 'mama', forms: decline('', 'f') });
  ui.edit = { kind, id: p.id || null, gender: p.gender, role: p.role };
  const isChild = kind === 'child';
  $modal.innerHTML = `
    <div class="overlay" data-a="closeModal"><div class="sheet" data-stop>
      <h2>${p.id ? 'Upravit' : 'Přidat'} ${isChild ? 'dítě' : 'člena rodiny'}</h2>
      ${isChild ? `
        <label for="pName">Jak dítěti doma říkáte?</label>
        <input id="pName" maxlength="${LIMIT.name}" value="${esc(p.forms.nom)}" placeholder="např. Toník, Ema, Kubík">
        <label>Je to</label>
        <div class="seg" id="gSeg"><button data-a="gender" data-v="m" class="${p.gender !== 'f' ? 'on' : ''}">Kluk</button><button data-a="gender" data-v="f" class="${p.gender === 'f' ? 'on' : ''}">Holka</button></div>
        <div class="row">
          <div><label for="pAge">Věk</label><select id="pAge">${[2, 3, 4, 5, 6, 7, 8, 9, 10].map((a) => `<option ${a === p.age ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
        </div>
        <label for="pFood">Oblíbené jídlo</label>
        <input id="pFood" maxlength="${LIMIT.item}" value="${esc(p.food || '')}" placeholder="např. palačinky">
        <label for="pAnimal">Oblíbené zvíře</label>
        <input id="pAnimal" maxlength="${LIMIT.item}" value="${esc(p.animal || '')}" placeholder="např. liška">
      ` : `
        <label>Kdo to je</label>
        <div class="roles" id="rSeg">${Object.entries(ROLES).map(([k, r]) => `<button data-a="role" data-v="${k}" class="${p.role === k ? 'on' : ''}"><img src="${roleImg(k)}" alt="">${r.label}</button>`).join('')}</div>
        <label for="pName">Jméno (nepovinné)</label>
        <input id="pName" maxlength="${LIMIT.name}" value="${esc(p.name ? p.forms.nom : '')}" placeholder="např. Petra, Rex, Micka">
        <p class="note" id="rNote">${roleNote(p.role)}</p>
      `}
      ${changesNote()}
      <details><summary>Skloňování jména (zkontrolujte)</summary>
        <div class="cases">${CASES.map(([k, l]) => `<div><label for="c_${k}">${l}</label><input id="c_${k}" maxlength="${LIMIT.cases}" value="${esc(p.forms[k])}"></div>`).join('')}</div>
      </details>
      <div class="footer-actions">
        <button class="btn" data-a="savePerson">Uložit</button>
        ${p.id ? '<button class="link" data-a="deletePerson">Odebrat</button>' : '<button class="link" data-a="closeModal">Zrušit</button>'}
      </div>
    </div></div>`;
  const nameInput = document.getElementById('pName');
  nameInput.addEventListener('input', refreshCases);
  if (!p.id) nameInput.focus();
}
function roleNote(role) {
  const r = ROLES[role];
  return r.only
    ? (r.g && (role === 'bratr' || role === 'sestra')
      ? `${r.label} se objeví v pohádkách, kde má hrdina sourozence. Hlavní hrdinové jsou jen děti nahoře v Rodině: když mají být pohádky i o ${role === 'bratr' ? 'něm' : 'ní'}, přidejte ${role === 'bratr' ? 'ho' : 'ji'} tam.`
      : `${r.label} se objeví v pohádkách, kde má rodina zvířátko.`)
    : `V pohádce pak zazní třeba „${r.forms.nom} Petra“. Bez jména jen „${r.forms.nom}“.`.replace('Petra', r.g === 'f' ? 'Petra' : 'Honza');
}
function editGender() { return ui.edit.kind === 'child' ? ui.edit.gender || 'm' : ROLES[ui.edit.role].g; }
function refreshCases() {
  const forms = decline(document.getElementById('pName').value, editGender());
  CASES.forEach(([k]) => { document.getElementById('c_' + k).value = forms[k]; });
}

function savePerson() {
  const name = cleanName(document.getElementById('pName').value);
  const isChild = ui.edit.kind === 'child';
  if (isChild && !name) { document.getElementById('pName').focus(); return; }
  const forms = {};
  CASES.forEach(([k]) => { forms[k] = cleanName(document.getElementById('c_' + k).value, LIMIT.cases) || name; });
  if (name) forms.nom = name;
  const arr = isChild ? S.family.children : S.family.parents;
  let p = arr.find((x) => x.id === ui.edit.id);
  if (!p && arr.length >= (isChild ? kidsMax() : LIMIT.parents)) { closeModal(); if (isChild && arr.length < LIMIT.children) paywall(); return; }
  const next = isChild
    ? { forms, gender: ui.edit.gender || 'm', age: +document.getElementById('pAge').value, food: cleanText(document.getElementById('pFood').value, LIMIT.item), animal: cleanText(document.getElementById('pAnimal').value, LIMIT.item) }
    : { forms, role: ui.edit.role, name: !!name };
  // věk se do textu pohádky nepromítá, ostatní ano
  const story = (o) => o && JSON.stringify([o.forms, o.gender, o.food, o.animal, o.role, o.name]);
  if (story(p) !== story(next) && !useChange()) { document.getElementById('changesMsg').innerHTML = `<span class="err">${changesOut}</span>`; return; }
  if (!p) { p = { id: uid() }; arr.push(p); }
  Object.assign(p, next);
  if (!S.heroIds.length && isChild) S.heroIds = [p.id];
  save(); closeModal(); render();
}

// ---------- Předplatné ----------
// cena předplatného: z obchodu (App Store / Google Play), jinak česká cena; slovenská je v textu u plánu
// trial: má účet nárok na zkušební dobu zdarma? Říká to obchod (kdo ji už vyčerpal, platí hned). Dokud to v aplikaci
// nevíme, zkušební dobu neslibujeme. Na webu se nic nekupuje, tam text jen popisuje nabídku pro nové rodiny.
// uklidnění u zkušební doby: připomínku naplánuje billing.js (remind) po nákupu, pokud rodič povolí upozornění
const TRIAL_REMIND = 'Den před koncem zkušební doby vám připomeneme, že se začne platit, když povolíte upozornění. Zrušit můžete kdykoli.';
const PRICE = { text: '129 Kč', store: false, trial: !BILLING.native, days: 3 };
const WEB_DEMO = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const dny = (n) => `${n} ${n === 1 ? 'den' : n < 5 ? 'dny' : 'dní'}`;
const poDnech = (n) => (n === 1 ? 'Po 1 dni' : `Po ${n} dnech`);
// text chyby nákupu pro rodiče: bez názvů produktů a technických podrobností
function buyError(e) {
  const code = e && e.code, m = (e && e.message) || '';
  if (!code) return m || 'Nákup se nepovedl. Zkuste to prosím znovu.'; // naše vlastní hlášky (platba čeká na schválení)
  if (['NOT_FOUND', 'ITEM_UNAVAILABLE', 'DEVELOPER_ERROR', 'INVALID_ARGUMENT', 'FEATURE_NOT_SUPPORTED'].includes(code)) return 'Předplatné teď v obchodě není k dispozici. Zkuste to prosím později.';
  if (code === 'ITEM_ALREADY_OWNED') return 'Předplatné už máte. Klepněte dole na Obnovit nákupy.';
  if (['SERVICE_TIMEOUT', 'SERVICE_DISCONNECTED', 'SERVICE_UNAVAILABLE', 'NETWORK_ERROR'].includes(code)) return 'Obchod teď neodpovídá. Zkontrolujte připojení k internetu a zkuste to znovu.';
  if (code === 'BILLING_UNAVAILABLE') return 'Platby v obchodě nejsou na tomto zařízení dostupné. Zkontrolujte, že jste v obchodě přihlášeni ke svému účtu.';
  if (code === 'BUSY') return 'Jiný nákup právě probíhá. Chvilku počkejte a zkuste to znovu.';
  return 'Nákup se nepovedl. Zkuste to prosím znovu.';
}
async function loadOffer() {
  const o = await BILLING.offer();
  if (!o) return;
  const was = JSON.stringify(PRICE);
  if (o.price) { PRICE.text = o.price; PRICE.store = true; }
  PRICE.trial = o.trial && o.days > 0; if (PRICE.trial) PRICE.days = o.days;
  if (JSON.stringify(PRICE) === was) return;
  if (document.querySelector('#modal [data-a="subscribe"]')) paywall(); else if (!document.getElementById('modal')?.firstElementChild && !document.getElementById('player')) render();
}
loadOffer();
// zkušební doba 3 dny: v knihovně je vidět její konec a telefon den předem připomene, že se začne platit
const trialWhen = (d) => `${d.getDate()}. ${d.getMonth() + 1}. v ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
async function checkTrial(ask) {
  const t = await BILLING.trial();
  const was = JSON.stringify(ui.trial || null);
  ui.trial = t;
  await BILLING.remind(t, PRICE.text, ask);
  if (JSON.stringify(t) !== was && ui.screen === 'lib' && !document.getElementById('player')) render();
}

// kolik toho předplatné odemkne: počet pohádek a celková délka (stejný výpočet jako minutes, spočítá se jednou)
let libraryStats = null;
function libraryStat() {
  if (!libraryStats || libraryStats.n !== STORIES.length) {
    let sec = 0;
    try {
      const c = ctx(heroes());
      STORIES.forEach((st) => { sec += st.text(c).reduce((a, s) => a + s.t.split(/\s+/).length / 2 + (s.pause || 0) + 1, 0); });
    } catch (e) { /* bez rodiny jen počet */ }
    libraryStats = { n: STORIES.length, hours: Math.floor(sec / 3600) };
  }
  return libraryStats;
}
// dotaz na měření reklam (jen v aplikaci, jednou, po klepnutí na Začít)
function adsAsk() {
  $modal.innerHTML = `
    <div class="overlay"><div class="sheet" data-stop>
      <img class="sheet-mascot" src="${MASCOT.mark}" alt="">
      <h2>Můžeme měřit, odkud jste k nám přišli?</h2>
      <p class="note">Pomůže nám to platit jen za reklamu, která maminkám a tatínkům opravdu ukáže Ospalka. Google uvidí, ze které reklamy jste přišli a jestli jste se dostali k pohádkám. O dětech mu neposíláme nic. Změnit to můžete kdykoli v nastavení.</p>
      <div class="footer-actions"><button class="btn" data-a="adsYes">Ano, klidně</button><button class="btn ghost" data-a="adsNo">Ne, díky</button></div>
      <p class="fine" style="text-align:center">Podrobnosti v <a href="../ochrana-osobnich-udaju/" target="_blank" rel="noopener">zásadách ochrany osobních údajů</a>.</p>
    </div></div>`;
}

function paywall() {
  MERENI.once('paywall');
  if (!document.querySelector('#modal [data-a="subscribe"]')) loadOffer(); // nárok na zkušební dobu se mění (po vyčerpání), při otevření ho ověříme znovu
  const lib = libraryStat();
  const many = lib.n >= 100 ? `více než ${Math.floor(lib.n / 50) * 50} pohádkám` : `${lib.n} pohádkám`;
  $modal.innerHTML = `
    <div class="overlay" data-a="closeModal"><div class="sheet" data-stop>
      <button class="icon-btn sheet-close" data-a="closeModal" aria-label="Zavřít">${I.close}</button>
      <img class="sheet-mascot" src="${MASCOT.mark}" alt="">
      <h2 style="text-align:center">${APP_NAME} Plus</h2>
      <p class="lead" style="text-align:center">Předplatným získáte přístup k ${many}${lib.hours >= 2 ? `, dohromady přes ${lib.hours}&nbsp;hodin poslechu` : ''}.</p>
      <ul class="perks">
        <li>Všechny pohádky a pravidelně nové</li>
        <li>Pohádky na dobrou noc, do auta i ze života</li>
        <li>Až ${LIMIT.children} děti: pohádky o každém zvlášť i o obou spolu (zdarma jedno dítě)</li>
        <li>Jeden účet na všech vašich zařízeních</li>
        <li>Poslech bez internetu: pohádky si stáhnete na cestu</li>
        <li>Brzy i časovač usínání</li>
      </ul>
      <div class="plans">
        <div class="plan on"><div><b>Měsíčně</b><small>${PRICE.text} / měsíc${PRICE.store ? '' : ' (na Slovensku 4,99 €)'} · zrušit můžete kdykoli</small></div></div>
      </div>
      ${PRICE.trial && BILLING.native ? `<p class="fine" style="text-align:center">${TRIAL_REMIND}</p>` : ''}
      <p class="fine err" id="buyMsg" role="alert" style="text-align:center" hidden></p>
      ${BILLING.native || WEB_DEMO ? `<button class="btn cta2" data-a="subscribe">${PRICE.trial ? `<span>Vyzkoušet ${dny(PRICE.days)} zdarma,</span><span>pak ${PRICE.text} měsíčně</span>` : `<span>Předplatit</span><span>za ${PRICE.text} měsíčně</span>`}</button>` : '<a class="btn" href="../#end">Stáhnout aplikaci Ospalek</a>'}
      <p class="fine" style="text-align:center">${PRICE.trial ? `${poDnech(PRICE.days)} zdarma ${PRICE.text} měsíčně, dokud předplatné nezrušíte.` : `${PRICE.text} měsíčně, dokud předplatné nezrušíte. Platí se hned při objednání.`} Pohádky se odemknou hned, proto po zaplacení nelze od smlouvy odstoupit do 14 dnů. Pokračováním souhlasíte s <a href="../obchodni-podminky/" target="_blank" rel="noopener">obchodními podmínkami</a>. Jak chráníme vaše údaje, popisují <a href="../ochrana-osobnich-udaju/" target="_blank" rel="noopener">zásady ochrany osobních údajů</a>.</p>
      ${BILLING.native ? '<p class="fine" style="text-align:center">Platbu vyřizuje App Store nebo Google Play. Zrušit můžete kdykoli v nastavení předplatných svého účtu, nejpozději 24 hodin před koncem období. <a href="#" data-a="restore">Obnovit nákupy</a></p>' : '<p class="fine" style="text-align:center">Na webu se předplatné koupit nedá. Kupuje se v mobilní aplikaci Ospalek pro iPhone a Android přes App Store nebo Google Play. Tady si zatím pustíte 3 pohádky zdarma.</p>'}
      ${SYNC.on && !IOS_APP ? '<p class="fine" style="text-align:center"><a href="#" data-a="codeSheet">Mám kód</a></p>' : ''}
    </div></div>`;
}

// Kód, který odemkne Plus bez platby: kód pro recenzenty obchodů nebo kupón z administrace (Kupony a partneři).
// Ověří ho server (app_redeem_code), v aplikaci žádný kód není. Přístup drží jen naše databáze.
function codeSheet() {
  $modal.innerHTML = `
    <div class="overlay" data-a="closeModal"><div class="sheet" data-stop>
      <button class="icon-btn sheet-close" data-a="closeModal" aria-label="Zavřít">${I.close}</button>
      <img class="sheet-mascot" src="${MASCOT.mark}" alt="">
      <h2 style="text-align:center">Máte kód?</h2>
      <p class="lead" style="text-align:center">Kód nebo kupón od nás odemkne ${APP_NAME} Plus na určitou dobu, bez platby a bez předplatného. Po skončení se nic samo neplatí.</p>
      <input id="codeIn" maxlength="40" placeholder="Kód" autocomplete="off" autocapitalize="characters" spellcheck="false" style="text-transform:uppercase;text-align:center">
      <p class="fine" style="text-align:center" id="codeMsg"></p>
      <button class="btn" data-a="redeem">Uplatnit kód</button>
    </div></div>`;
  setTimeout(() => document.getElementById('codeIn')?.focus(), 50);
}

// ---------- Přehrávač ----------
let P = null;
let csVoice = null;
function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  const v = speechSynthesis.getVoices();
  csVoice = v.find((x) => /^cs/i.test(x.lang)) || null;
}
if ('speechSynthesis' in window) { speechSynthesis.onvoiceschanged = loadVoices; loadVoices(); }

function speak(text, onend) {
  if (!csVoice) {
    const t = setTimeout(onend, Math.max(2500, text.split(/\s+/).length * 400));
    return () => clearTimeout(t);
  }
  const u = new SpeechSynthesisUtterance(text);
  u.voice = csVoice; u.lang = csVoice.lang; u.rate = 0.92; u.pitch = 1.05;
  let done = false;
  u.onend = u.onerror = () => { if (!done) { done = true; onend(); } };
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  return () => { done = true; speechSynthesis.cancel(); };
}

// --- hlas ElevenLabs přes tts-worker: každý odstavec zvlášť, hotové nahrávky si pamatujeme ---
// mood = nálada pohádky: Worker podle ní přidá stejnou značku přednesu jako u hotových nahrávek vět
const cloudClips = new Map();
// požadavek na Worker se po 25 s zruší – zaseknutý by jinak zůstal v mezipaměti a pohádka by stála
function fetchLimited(url, opts, ms = 25000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  return fetch(url, { ...opts, signal: ac.signal }).finally(() => clearTimeout(t));
}
// přihlášení uživatele jde s požadavkem, aby tts-worker zapsal namluvené věty k jeho účtu (náklady v administraci)
const ttsHeaders = () => (SYNC.ttsAuth ? SYNC.ttsAuth(S) : Promise.resolve(null)).catch(() => null)
  .then((t) => ({ 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }));
function cloudClip(text, mood) {
  const id = (mood || '') + '|' + text;
  if (!cloudClips.has(id)) {
    // věta už stažená v zařízení (offline.js), jinak z Workeru a hned ji uložit na příště i na cestu
    const p = OFFLINE.get(id)
      .then((buf) => buf || ttsHeaders().then((headers) => fetchLimited(TTS_URL + '/tts', { method: 'POST', headers, body: JSON.stringify({ text, voice: 'jana', ...(mood ? { mood } : {}) }) }))
        .catch(() => { throw Object.assign(new Error('Bez připojení k internetu se hlas nenačte.'), { status: 0 }); })
        .then(async (r) => {
          if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || 'Hlas se nepodařilo načíst.'), { status: r.status });
          const b = await r.arrayBuffer();
          await OFFLINE.put(id, b);
          return b;
        }))
      .then((b) => URL.createObjectURL(new Blob([b], { type: 'audio/mpeg' })));
    p.catch(() => cloudClips.delete(id)); // chybu příště zkusit znovu
    cloudClips.set(id, p);
  }
  return cloudClips.get(id);
}
// Vypravěčka pohádek. Výběr hlasu v přehrávači není, hlas (ElevenLabs „Jana“) určuje tts-worker.
const NARRATOR = 'teta Terezka';
// Síťová chyba (TypeError: „Failed to fetch“, na iOS „Load failed“) je anglicky, tu nezobrazujeme. České chyby z workeru ano.
const voiceFail = (e) => `${e instanceof TypeError ? '' : e.message + ' '}Teta Terezka se teď nenačetla, zatím čte náhradní hlas.`;
// stejné rozhraní jako speak(): zavolá onend, vrací funkci pro zastavení; při chybě dočte hlasem prohlížeče
function cloudSpeak(text, onend) {
  let stopped = false, fallback = null;
  const el = P.cloudEl;
  cloudClip(text).then((url) => {
    if (stopped) return;
    el.onended = () => { if (!stopped) onend(); };
    el.src = url;
    el.play().catch(() => {});
  }).catch((e) => {
    if (stopped) return;
    P.cloudFailed = true;
    document.getElementById('voicewarn').textContent = voiceFail(e);
    fallback = speak(text, onend);
  });
  return () => { stopped = true; el.onended = null; el.pause(); fallback && fallback(); };
}

// ---------- Poslech bez internetu (offline.js, sw.js) ----------
const lineId = (t, mood) => (mood || '') + '|' + t;
// co pohádka pro dané hrdiny potřebuje: věty s rodinou (IndexedDB) a soubory (společné věty, obálka)
// music: true = i celá hudba stylu (Stáhnout na cestu); jinak se hudba stahuje průběžně při poslechu
async function storyNeeds(st, hs = heroes(), { music = false } = {}) {
  await voiceLines.ready;
  const lines = VOICE_LINES.planStory(st.text(ctx(hs))).flatMap((p) => p.lines);
  const sounds = await ambience.storyFiles(st, { music }).catch(() => []);
  return {
    family: [...new Set(lines.filter((l) => !voiceLines.has(l)).map((l) => l.t))],
    files: [...new Set([...lines.filter((l) => voiceLines.has(l)).map(voiceLines.url), ...(st.cover.img ? [coverImg(st, hs)] : []), ...sounds])],
  };
}
const offlineMemo = new Map(); // pohádka + hrdinové → Promise<true/false>
const memoKey = (st, hs) => st.id + '|' + hs.map((k) => k.id).join(',');
function storyOffline(st, hs = heroes()) {
  const k = memoKey(st, hs);
  if (!offlineMemo.has(k)) {
    offlineMemo.set(k, (async () => {
      const n = await storyNeeds(st, hs);
      const have = await OFFLINE.keys();
      if (!n.family.every((t) => have.has(OFFLINE.keyOf(lineId(t, st.mood))))) return false;
      for (const f of n.files) if (!(await OFFLINE.hasFile(f))) return false;
      return true;
    })().catch(() => false));
  }
  return offlineMemo.get(k);
}
// stáhne vše, co pohádka potřebuje; věty rodiny jdou přes cloudClip, takže se zaplatí jen jednou
// filesOnly = jen hotové soubory (nahrávky, obálka, hudba), ty nic nestojí; věty rodiny se namlouvají až po stisku Přehrát
// music = i celá hudba stylu pohádky (Stáhnout na cestu)
async function downloadStory(st, onprog, { filesOnly = false, music = false } = {}) {
  const n = await storyNeeds(st, heroes(), { music });
  const jobs = [...(filesOnly ? [] : n.family.map((t) => () => cloudClip(t, st.mood))), ...n.files.map((f) => () => OFFLINE.saveFile(f))];
  const run = async (job) => {
    for (let a = 1; ; a++) {
      try { return await job(); } catch (e) {
        // limit nových vět ve Workeru (120 za minutu) – chvilku počkat
        if (e.status === 429 && a < 4) { await new Promise((r) => setTimeout(r, 20000)); continue; }
        // zakolísání sítě: ještě dvakrát zkusit
        if (navigator.onLine && e.status !== 429 && a < 3) { await new Promise((r) => setTimeout(r, 1500 * a)); continue; }
        throw navigator.onLine ? e : new Error('Bez internetu se pohádka stáhnout nedá.');
      }
    }
  };
  let done = 0;
  const q = [...jobs];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (q.length) { await run(q.shift()); onprog && onprog(++done, jobs.length); }
  }));
  offlineMemo.delete(memoKey(st, heroes()));
}
// věty se jmény, které už žádná pohádka nepotřebuje (změna jména, smazané dítě), ze zařízení smazat
async function pruneOffline() {
  try {
    await voiceLines.ready;
    const kids = S.family.children, need = new Set();
    for (let m = 1; m < 1 << kids.length; m++) {
      const c = kids.filter((_, i) => m & (1 << i));
      if (c.length > LIMIT.heroes) continue;
      STORIES.forEach((st) => VOICE_LINES.planStory(st.text(ctx(c))).forEach((p) => p.lines.forEach((l) => need.add(OFFLINE.keyOf(lineId(l.t, st.mood))))));
    }
    await OFFLINE.remove([...(await OFFLINE.keys())].filter((k) => !need.has(k)));
  } catch (e) { /* příště znovu */ }
}
// Stažení na cestu vybírá rodina sama v Nastavení → Poslech bez internetu (S.offline: id pohádek, jen v zařízení).
// Zelená fajfka v knihovně je jen u nich. Otevřená pohádka se pro plynulý poslech uloží do telefonu taky,
// ale značku nedostane; bez internetu zešednou jen pohádky, které v telefonu nejsou vůbec.
const picked = (id) => (S.offline || []).includes(id);
function markOffline() {
  const hs = heroes();
  document.querySelectorAll('.card[data-id]').forEach(async (card) => {
    const st = STORIES.find((s) => s.id === card.dataset.id);
    const ok = unlocked(st) && (await storyOffline(st, hs));
    const b = card.querySelector('.badge.off');
    if (b) b.hidden = !(ok && picked(st.id));
    card.classList.toggle('dim', !navigator.onLine && !ok);
  });
}
async function offlineStats() {
  const el = document.getElementById('offStat');
  if (!el) return;
  const list = STORIES.filter((st) => picked(st.id) && unlocked(st));
  const ok = (await Promise.all(list.map((st) => storyOffline(st)))).filter(Boolean).length;
  el.textContent = ok ? `Staženo ${ok} ${ok === 1 ? 'pohádka' : ok < 5 ? 'pohádky' : 'pohádek'}` : 'Zatím nemáte nic staženo';
}
// výběr pohádek ke stažení: odemčené, stažené nahoře
async function offlineSheet() {
  const hs = heroes(), c = ctx(hs);
  const list = STORIES.filter(unlocked);
  const have = await Promise.all(list.map((st) => storyOffline(st, hs)));
  const rows = list.map((st, i) => ({ st, on: picked(st.id) && have[i] })).sort((a, b) => b.on - a.on);
  $modal.innerHTML = `<div class="overlay" data-a="closeModal"><div class="sheet" data-stop>
    <button class="icon-btn sheet-close" data-a="closeModal" aria-label="Zavřít">${I.close}</button>
    <h2>Stáhnout na cestu</h2>
    <p class="lead">Stažené pohádky pustíte i bez signálu. Každá zabere v telefonu pár MB, stahujte jen ty, které opravdu chcete mít s sebou.</p>
    <div class="hist off-pick">${rows.map(({ st, on }) => `
      <div class="person"><div class="av" style="background:${catColor(st)}">${catIcon(st.cats[0])}</div>
        <div class="nm"><b>${esc(st.title(c))}</b><span>${minutes(st.text(c))} min · ${st.ages[0]}–${st.ages[1]} let</span></div>
        <button class="btn small ${on ? 'ghost' : ''}" data-a="offlineToggle" data-id="${st.id}" data-on="${on ? 1 : 0}">${on ? `${I.check} Staženo` : `${I.down} Stáhnout`}</button></div>`).join('')}</div>
    ${list.length < STORIES.length ? `<p class="note" style="margin-top:12px">Stáhnout jdou jen odemčené pohádky.</p>` : ''}
  </div></div>`;
}
function notOffline() {
  $modal.innerHTML = `<div class="overlay" data-a="closeModal"><div class="sheet" data-stop>
    <img class="sheet-mascot" src="${MASCOT.trip}" alt="">
    <h2 style="text-align:center">Tahle pohádka není stažená</h2>
    <p class="lead" style="text-align:center">Bez internetu jdou pustit jen stažené pohádky a ty, které jste už poslouchali. Na cestu si je vyberete v Nastavení → Poslech bez internetu.</p>
    <button class="btn" data-a="closeModal">Rozumím</button>
  </div></div>`;
}

// ---------- Co jsme už slyšeli (jen v zařízení, S.history) ----------
const heardCount = (id) => (S.history || []).filter((x) => x.id === id && x.done).length;
function logListen(done) {
  if (!P || P.preview || P.logged || (!done && P.i === 0)) return;
  P.logged = true;
  if (done) P.finished = true;
  const c = ctx(heroes());
  S.history = [{ id: P.st.id, title: P.st.title(c), who: c.H, at: Date.now(), done, part: done ? 1 : Math.round((P.i / P.segs.length) * 100) / 100 }, ...(S.history || [])].slice(0, 200);
  store.set(S); // historie zůstává v zařízení, na server se neposílá
}

// ---------- ukázka zamčené pohádky ----------
// Bez předplatného zahraje zamčená pohádka svůj začátek (asi minutu, nejvýš polovinu pohádky) i se jménem dítěte
// a pak nabídne Plus. Ukázka se nepočítá do Co jsme už slyšeli ani do statistik poslechu a nestahuje se celá:
// hlas namluví jen věty z ukázky, až když hrají (kvůli nákladům na hlas).
const PREVIEW_SEC = 60;
function previewCount(segs) {
  let sec = 0, n = 0;
  while (n < segs.length && sec < PREVIEW_SEC) { sec += segs[n].t.split(/\s+/).length / 2 + (segs[n].pause || 0) + 1; n++; }
  return Math.max(1, Math.min(n, Math.floor(segs.length / 2)));
}
function previewEnd() {
  resumeClear();
  P.playing = false;
  ambience.duck(false);
  ambience.stopBackground(false);
  audioRest();
  const c = ctx(heroes());
  document.getElementById('ptext').insertAdjacentHTML('beforeend', `<div class="the-end"><img src="${MASCOT.head}" alt=""><h2>Konec ukázky</h2></div>`);
  document.getElementById('ptext').insertAdjacentHTML('afterend', plusOfferHtml('Konec ukázky', `Jak to s ${esc(c.h.ins)} dopadne?`));
  scrollInText(document.querySelector('.the-end'), false);
  document.getElementById('playBtn').innerHTML = I.replay;
  syncMedia();
  // celá nabídka hned nad přehrávačem; když ji rodič zavře, zůstane v přehrávači karta s tlačítkem
  const pp = P;
  setTimeout(() => { if (P === pp && !S.premium && !P.playing && !document.querySelector('#modal [data-a="subscribe"]')) paywall(); }, 1200);
}
// po koupi nebo obnovení předplatného se z ukázky stane celá pohádka
function previewUnlocked() {
  if (!P || !P.preview || !S.premium) return;
  const st = P.st;
  closePlayer(true);
  openPlayer(st);
}

function openPlayer(st, queue, preview = false) {
  const c = ctx(heroes());
  // nahrávky z ElevenLabs existují jen pro rodinu, pro kterou byly vygenerované
  const rec = !preview && RECORDINGS[st.id] && RECORDINGS[st.id].hero === c.H ? RECORDINGS[st.id] : null;
  const all = st.text(c);
  const segs = preview ? all.slice(0, previewCount(all)) : all;
  // skládaný hlas (voice-player.js): jde, když jsou namluvené všechny věty, nebo chybějící dotáhne tts-worker
  const plan = VOICE_LINES.planStory(segs);
  const linesOk = voiceLines.missing(plan) === 0 || !!TTS_URL;
  P = { st, segs, plan, preview, i: 0, playing: false, stop: null, showText: true, rec, voice: linesOk ? 'lines' : rec ? rec.voices[0].id : TTS_URL ? 'cloud' : 'browser', audio: null, ready: false, prog: 0 };
  // pořadí pohádek pro Předchozí / Další ze zamčené obrazovky: polička, ze které se pohádka otevřela
  P.queue = queue && queue.includes(st.id) ? queue : STORIES.map((s) => s.id);
  // efekty na místech děje (audio.js storyFx): pro každý odstavec [{ line, kdy, fx }]
  P.fxs = segs.map(() => []);
  const pp = P;
  ambience.storyFx(st, segs, plan).then((fx) => { if (P === pp) { P.fxs = fx; storyTimes(); } }).catch(() => {});
  // jeden přehrávač vytvořený při kliknutí – iOS pak pustí i další odstavce bez dalšího klepnutí
  if (TTS_URL) P.cloudEl = new Audio();
  $app.insertAdjacentHTML('beforeend', `
    <div class="player${preview ? ' preview' : ''}" id="player" style="--c:${catColor(st)}">
      <div class="inner">
        <div class="bar"><button class="icon-btn" data-a="closePlayer" aria-label="Zavřít">${I.close}</button><div class="pbtns">${favBtn(st.id, 'icon-btn pfav')}<button class="icon-btn" data-a="toggleText" aria-label="Text">${I.book}</button></div></div>
        <div class="pcover">${st.cover.img ? `<img src="${coverImg(st, heroes())}" alt="">` : st.cover.emoji}</div>
        <h2>${esc(st.title(c))}</h2>
        ${preview ? '<p class="ptag">Ukázka zdarma · začátek pohádky</p>' : ''}
        <div class="ptext" id="ptext">${P.segs.map((s, i) => `<p data-i="${i}">${esc(s.t)}</p>`).join('')}<div class="self-end"><img src="${st.cats.includes('noc') ? MASCOT.sleep : MASCOT.head}" alt=""><h2>${st.cats.includes('noc') ? 'Dobrou noc' : 'Konec'}</h2></div></div>
        <div class="ptime" id="ptime" aria-live="off"><span id="ptElapsed">0:00</span><div class="ptbar"><div id="ptFill"></div></div><span id="ptLeft"></span></div>
        <div class="waiting" id="waiting"></div>
        <div class="controls">
          <button class="skip" data-a="prevSeg" aria-label="Předchozí">${I.prev}</button>
          <button class="play" data-a="playPause" id="playBtn" aria-label="Přehrát">${I.play}</button>
          <button class="skip" data-a="nextSeg" aria-label="Další">${I.next}</button>
        </div>
        <div class="seg bgmode" role="group" aria-label="Zvuk v pozadí">
          <button data-a="bgOn" aria-pressed="${ambience.bedOn}" class="${ambience.bedOn ? 'on' : ''}">${I.music} Se zvukem</button>
          <button data-a="bgOff" aria-pressed="${!ambience.bedOn}" class="${ambience.bedOn ? '' : 'on'}">${I.mic} Bez hudby</button>
        </div>
        <div class="mix${ambience.bedOn ? '' : ' off'}" id="bgMix">Hlasitost pozadí <input type="range" id="musicVol" min="0" max="1" step="0.05" value="${ambience.musicVol}" aria-label="Hlasitost zvuku v pozadí"></div>
        <button class="readswitch" data-a="readSelf" id="readSwitch">${I.book} Raději ji přečtu já</button>
        <div class="voicewarn" id="voicewarn">${linesOk || rec || TTS_URL || BILLING.native ? '' : csVoice ? 'Ukázkový hlas prohlížeče. Ve finální verzi čte realistický hlas (ElevenLabs).' : 'Prohlížeč nemá český hlas – text se jen zvýrazňuje. Ve finální verzi čte hlas ElevenLabs.'}</div>
      </div>
    </div>`);
  document.getElementById('musicVol').addEventListener('input', (e) => ambience.setMusicVolume(+e.target.value));
  ambience.preloadBackground(st);
  document.getElementById('ptext').addEventListener('scroll', selfReadEnd, { passive: true });
  storyTimes();
  highlight();
  prepareStory();
}

// ---------- čas pohádky (délka, uplynulo, zbývá) ----------
// Délka odstavce = nahrávky vět z rejstříku (voice-player.js) + mezera nebo pauza po něm; u jiných hlasů odhad podle textu.
function storyTimes() {
  const lines = P.voice === 'lines';
  P.durs = P.segs.map((seg, i) => {
    const speak = lines ? voiceLines.seconds(P.plan[i]) : seg.t.length / 14;
    const rest = !seg.pause ? 0.5 : answerTime(seg) ? seg.pause : quietPause(seg);
    const fx = (P.fxs && P.fxs[i]) || [];
    return speak + rest + 0.15 + fx.filter((f) => f.kdy !== 'spolu').length * 1.6;
  });
  P.total = P.durs.reduce((a, b) => a + b, 0);
  clearInterval(P.timeIv);
  P.timeIv = setInterval(showTime, 1000);
  showTime();
}
const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function showTime() {
  if (!P || !P.durs) return;
  const el = document.getElementById('ptime');
  if (!el) return;
  const i = Math.min(P.i, P.segs.length);
  let done = P.durs.slice(0, i).reduce((a, b) => a + b, 0);
  if (P.playing && P.segAt && i < P.segs.length) done += Math.min((Date.now() - P.segAt) / 1000, P.durs[i]);
  if (i >= P.segs.length) done = P.total;
  document.getElementById('ptElapsed').textContent = mmss(done);
  document.getElementById('ptLeft').textContent = i >= P.segs.length ? mmss(P.total) : `zbývá ${mmss(P.total - done)}`;
  document.getElementById('ptFill').style.width = `${P.total ? (done / P.total) * 100 : 0}%`;
}

// ---------- celá pohádka připravená předem ----------
// Přehrát jde až ve chvíli, kdy je v zařízení všechno, co pohádka potřebuje (věty, věty se jménem,
// obálka, hudba v pozadí). Během poslechu se pak nic nestahuje: žádné ticho uprostřed, když se síť
// zadrhne, a hraje to i se zhasnutým displejem, kdy Android přístup k internetu omezuje.
// Stažené zůstane v zařízení (proto přehrávač nemá vlastní tlačítko Stáhnout), příště se pohádka otevře hned
// a pustí se i bez internetu.
// Po otevření se stáhnou jen hotové soubory. Věty se jménem dítěte, které se teprve namlouvají (a platí se za ně),
// se připraví až po stisku Přehrát (P.wanted): prohlížení knihovny tak nestojí nic.
const PREP_MSG = 'Připravuji celou pohádku, aby se nikde nezadrhla…';
async function prepareStory() {
  const p = P;
  if (!p) return;
  const st = p.st;
  const live = () => P === p;
  const w = () => document.getElementById('waiting');
  p.loadErr = false;
  p.prepIdle = false;
  const finish = (saved) => {
    if (!live()) return;
    p.ready = true;
    p.prog = 1;
    storyTimes(); // rejstřík nahrávek je teď určitě načtený: přesná délka
    if (w() && w().textContent === PREP_MSG) w().textContent = '';
    highlight();
    if (p.autoplay) { p.autoplay = false; playPause(); }
  };
  // jiný hlas než skládaný (nahrávka, hlas prohlížeče) se nepřipravuje
  if (p.voice !== 'lines' || p.preview) return finish(false);
  const beds = Promise.race([ambience.bedsReady(st), new Promise((r) => setTimeout(r, 15000))]);
  if (await storyOffline(st)) { await beds; return finish(true); }
  if (!live()) return;
  if (!p.wanted) {
    try { await downloadStory(st, null, { filesOnly: true }); } catch (e) { /* zkusí se znovu po stisku Přehrát */ }
    if (!live()) return;
    if (!p.wanted) { p.prepIdle = true; return; } // čeká na stisk Přehrát
  }
  if (w()) w().textContent = PREP_MSG;
  highlight();
  try {
    await downloadStory(st, (d, n) => { if (live() && !p.ready) { p.prog = (d / n) * 0.97; playBtnPrep(document.getElementById('playBtn')); } });
    await beds;
    finish(true);
  } catch (e) {
    if (!live()) return;
    p.loadErr = true;
    syncMedia(); // přehrávač v oznámení už neukazuje, že hraje
    if (w()) w().textContent = navigator.onLine ? 'Pohádku se nepodařilo načíst celou. Klepněte na tlačítko a zkusíme to znovu.' : 'Bez internetu se pohádka nenačte. Připojte se a klepněte na tlačítko.';
    highlight();
  }
}
// tlačítko Přehrát během přípravy: průběh v procentech, po chybě Zkusit znovu
function playBtnPrep(b) {
  if (P.ready || !P.wanted) { b.disabled = false; b.classList.remove('loading'); return false; } // před stiskem Přehrát obyčejné tlačítko
  b.classList.add('loading');
  if (P.loadErr) {
    b.disabled = false;
    b.innerHTML = I.replay;
    b.setAttribute('aria-label', 'Zkusit načíst znovu');
  } else {
    b.disabled = true;
    b.style.setProperty('--p', P.prog || 0);
    b.innerHTML = `<span class="pct">${Math.round((P.prog || 0) * 100)} %</span>`;
    b.setAttribute('aria-label', 'Pohádka se načítá');
  }
  return true;
}

// posouvá jen textem pohádky; scrollIntoView by posunul i celou stránku a v iOS aplikaci
// by horní lišta přehrávače zajela pod stavový řádek
function scrollInText(el, center) {
  const box = document.getElementById('ptext');
  const off = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
  box.scrollBy({ top: center ? off - (box.clientHeight - el.offsetHeight) / 2 : off, behavior: 'smooth' });
}

function highlight() {
  document.querySelectorAll('#ptext p').forEach((p) => {
    const i = +p.dataset.i;
    p.className = i === P.i ? 'now' : i < P.i ? 'done' : '';
    if (i === P.i) scrollInText(p, true);
  });
  const b = document.getElementById('playBtn');
  showTime();
  if (!playBtnPrep(b)) {
    b.innerHTML = P.playing ? I.pause : I.play;
    b.setAttribute('aria-label', P.playing ? 'Pozastavit' : 'Přehrát');
  }
  syncMedia();
}

// ---------- zamčená obrazovka a oznámení (media.js) ----------
// sousední odemčená pohádka ve frontě (d = 1 další, -1 předchozí)
function neighbour(d) {
  if (!P) return null;
  const q = P.queue;
  for (let k = q.indexOf(P.st.id) + d; k >= 0 && k < q.length; k += d) {
    const st = STORIES.find((s) => s.id === q[k]);
    if (st && unlocked(st)) return st;
  }
  return null;
}
// ovládání se ukáže, až pohádka poprvé začne hrát, a pak drží stav přehrávače
function syncMedia() {
  if (!P || !P.started) return;
  const hs = heroes();
  MEDIA.update({
    title: P.st.title(ctx(hs)),
    subtitle: `Ospalek · čte ${NARRATOR}`,
    cover: P.st.cover.img ? coverImg(P.st, hs) : null,
    // během přípravy po klepnutí na Přehrát se tváří jako hrající (služba v popředí, viz playPause)
    playing: P.playing || (!!P.autoplay && !P.loadErr),
    hasPrev: !!neighbour(-1),
    hasNext: !!neighbour(1),
  });
}
// přepnutí na jinou pohádku (i se zhasnutým displejem): rovnou hraje
async function switchStory(d) {
  const st = neighbour(d);
  if (!st) return;
  if (!navigator.onLine && !(await storyOffline(st))) return;
  const queue = P.queue;
  closePlayer(true);
  openPlayer(st, queue);
  playPause();
}
MEDIA.onAction((a) => {
  if (!P) return;
  if (a === 'play' && !P.playing) playPause();
  else if (a === 'pause' && P.playing) playPause();
  else if ((a === 'pause' || a === 'toggle') && P.autoplay && !P.playing) { P.autoplay = false; syncMedia(); } // pozastaveno ještě během přípravy
  else if (a === 'toggle') playPause();
  else if (a === 'next' || a === 'prev') switchStory(a === 'next' ? 1 : -1);
  else if (a === 'stop') closePlayer();
});

// ---------- pokračování po pádu ----------
// Když Android ukončí WebView (nejčastěji kvůli paměti), MainActivity aplikaci načte znovu (jen mobil).
// Rozehraná pohádka si proto pamatuje odstavec; po znovunačtení se otevře na stejném místě.
const RESUME_KEY = 'ospalek.resume';
const NATIVE_APP = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
function resumeMark() {
  if (!NATIVE_APP || !P || P.preview) return;
  try { localStorage.setItem(RESUME_KEY, JSON.stringify({ id: P.st.id, i: P.i, at: Date.now() })); } catch (e) { /* plné úložiště */ }
}
function resumeClear() { try { localStorage.removeItem(RESUME_KEY); } catch (e) { /* nic */ } }
function resumeAfterReload() {
  if (!NATIVE_APP) return;
  let r = null;
  try { r = JSON.parse(localStorage.getItem(RESUME_KEY)); } catch (e) { /* nic */ }
  resumeClear();
  // jen čerstvě přerušená pohádka (pár minut); jinak by se otevírala i druhý den
  if (!r || !r.id || Date.now() - r.at > 10 * 60 * 1000 || !S.onboarded || !S.family.children.length) return;
  const st = STORIES.find((s) => s.id === r.id);
  if (!st || !unlocked(st)) return;
  openPlayer(st);
  if (!P) return;
  P.i = Math.max(0, Math.min(+r.i || 0, P.segs.length - 1));
  highlight();
  document.getElementById('waiting').textContent = 'Aplikace se musela znovu načíst. Klepněte na Přehrát a pokračujeme.';
}

// efekty v uspávankách tišeji
const fxSoft = () => (P.st.mood === 'lullaby' ? 0.7 : 1);
// nahrávka z ElevenLabs je souvislá: efekty odstavce zazní na jeho začátku a kulisa se přepne podle děje
function recFx(i) {
  ambience.scene(i);
  (P.fxs[i] || []).forEach((f, j) => setTimeout(() => { if (P && P.playing) ambience.sfx(f.fx, { soft: fxSoft() }); }, j * 1200));
}

function playSeg() {
  if (!P) return;
  P.stop && P.stop();
  document.getElementById('waiting').textContent = '';
  if (P.i >= P.segs.length) return P.preview ? previewEnd() : theEnd();
  resumeMark();
  P.segAt = Date.now();
  highlight();
  const seg = P.segs[P.i];
  ambience.scene(P.i); // kulisa podle děje
  const fx = P.fxs[P.i] || [];
  const soft = fxSoft();
  const token = (P.token = (P.token || 0) + 1);
  const go = () => { if (P && P.playing && P.token === token) { P.i++; playSeg(); } };
  const cloud = P.voice === 'cloud' && !P.cloudFailed;
  const lines = P.voice === 'lines' && !P.cloudFailed;
  const fallback = TTS_URL ? (t) => cloudClip(t, P.st.mood) : null;
  // další odstavec se připravuje, zatímco tenhle hraje
  if (cloud && P.segs[P.i + 1]) cloudClip(P.segs[P.i + 1].t).catch(() => {});
  if (lines) voiceLines.prefetch(P.plan[P.i + 1], fallback, P.fxs[P.i + 1]);
  // jiný hlas než skládaný neumí efekty časovat podle vět: zazní na začátku odstavce
  if (!lines) fx.forEach((f, j) => setTimeout(() => { if (P && P.playing && P.token === token) ambience.sfx(f.fx, { soft }); }, j * 1200));
  const after = () => {
    if (!seg.pause) return setTimeout(go, 500);
    ambience.duck(false); // pauza: pozadí zase nahlas
    if (answerTime(seg)) { P.stop = waitAnswer(seg.pause, go); return; }
    // jen ticho (uspávanka, nádech a výdech, „Dobrou noc“): bez nápisu a bez dlouhého čekání
    const t = setTimeout(go, quietPause(seg) * 1000);
    P.stop = () => clearTimeout(t);
  };
  const delay = setTimeout(() => {
    ambience.duck(true);
    P.stop = lines
      ? voiceLines.speak(P.plan[P.i], () => { P.retries = 0; after(); }, { fallback, onerror: (e) => voiceStalled(e, token), fx, soft })
      : (cloud ? cloudSpeak : speak)(seg.t, after);
  }, !lines && fx.length ? 700 : 150);
  P.stop = () => clearTimeout(delay);
}

// Hlas odstavce se nenačetl: dvakrát to zkusit znovu, pak pohádku pozastavit se srozumitelnou zprávou.
// Dřív se tiše přepnulo na hlas prohlížeče – v aplikaci pro Android žádný český není, takže čtení
// uprostřed ztichlo a hudba hrála dál.
function voiceStalled(e, token) {
  if (!P || !P.playing || P.token !== token) return;
  const w = document.getElementById('waiting');
  P.retries = (P.retries || 0) + 1;
  if (P.retries <= 2) {
    w.textContent = 'Hlas se načítá, chvilku strpení…';
    const t = setTimeout(() => { if (P && P.playing && P.token === token) playSeg(); }, P.retries * 2500);
    P.stop = () => clearTimeout(t);
    return;
  }
  P.retries = 0;
  playPause(); // pozastavit i hudbu
  document.getElementById('waiting').textContent = navigator.onLine
    ? 'Čtení se zadrhlo. Klepněte na Přehrát a pokračujeme od tohoto odstavce.'
    : 'Jste bez internetu. Až budete zase online, klepněte na Přehrát.';
}

// --- nahraný hlas (ElevenLabs) ---
const recVoice = () => P.rec && P.rec.voices.find((v) => v.id === P.voice);
// celý soubor do paměti – přetáčení pak funguje i na jednoduchém serveru bez podpory Range
const recBlob = (v) => (v.blob = v.blob || fetch(v.src).then((r) => r.blob()).then((b) => URL.createObjectURL(b)));
async function playRec() {
  const v = recVoice();
  if (!P.audio || P.audioVoice !== v.id) {
    P.audio && P.audio.pause();
    const url = await recBlob(v);
    if (!P || !P.playing || recVoice() !== v) return;
    P.audio = new Audio(url);
    P.audioVoice = v.id;
    P.audio.ontimeupdate = onRecTime;
    P.audio.onended = () => { P.i = P.segs.length; theEnd(); };
    const start = v.starts[P.i] || 0;
    await new Promise((ok) => P.audio.addEventListener('loadedmetadata', ok, { once: true }));
    P.audio.currentTime = start;
    recFx(P.i);
  }
  if (P.audio.ended) P.audio.currentTime = 0;
  P.audio.play();
  ambience.duck(true);
  highlight();
}
function onRecTime() {
  const v = recVoice();
  if (!v || P.waiting) return;
  const t = P.audio.currentTime;
  let i = 0;
  v.starts.forEach((s, k) => { if (t >= s - 0.05) i = k; });
  if (i !== P.i) {
    const prev = P.segs[P.i];
    if (P.playing && i === P.i + 1 && prev.pause && P.pausedAt !== P.i) {
      // nahrávka je souvislá – pauzu na odpověď udělá přehrávač
      P.pausedAt = P.i;
      P.audio.pause();
      P.audio.currentTime = v.starts[i];
      P.waiting = true;
      ambience.duck(false);
      P.stop = waitAnswer(prev.pause, () => { P.waiting = false; ambience.duck(true); P.audio.play(); });
      return;
    }
    P.i = i;
    if (P.playing) recFx(i);
    highlight();
  }
}
function stopVoice() {
  P.token = (P.token || 0) + 1;
  P.waiting = false;
  P.stop && P.stop();
  P.audio && P.audio.pause();
  P.cloudEl && P.cloudEl.pause();
}

// pauza na odpověď u hádanek – vrací funkci, která odpočet zruší
// „Čas na odpověď“ jen tam, kde se dětí na něco ptáme nebo je vyzýváme (hádanky, úkoly, hry).
// Platí i pro pohádky z katalogu v administraci; odstavec to může určit natvrdo vlastností ask.
const ASK_CUES = /hádank|zavol|řekn|zkus|hádej|najd|počítej|počítejte|zopakuj|ozvěn|úkol|nahlas|vymysl|zazpív/i;
function answerTime(seg) {
  if (!seg || !seg.pause) return false;
  if (typeof seg.ask === 'boolean') return seg.ask;
  const t = seg.t || '';
  if (/dobrou noc|nádech|výdech/i.test(t)) return false;
  return t.includes('?') || ASK_CUES.test(t);
}
const quietPause = (seg) => Math.min(seg.pause || 0, 6);

function waitAnswer(sec, done) {
  let left = sec;
  const w = document.getElementById('waiting');
  w.textContent = `Čas na odpověď… ${left}`;
  const iv = setInterval(() => { left--; w.textContent = left > 0 ? `Čas na odpověď… ${left}` : ''; if (left <= 0) { clearInterval(iv); done(); } }, 1000);
  return () => { clearInterval(iv); w.textContent = ''; };
}

function playPause() {
  if (!P) return;
  if (!P.ready && !P.playing) {
    // po chybě klepnutí zkusí načíst znovu; jinak (zamčená obrazovka, další pohádka) se spustí po načtení
    const first = !P.wanted;
    P.wanted = true;
    P.autoplay = true;
    if (P.loadErr) prepareStory();
    else if (first) { if (P.prepIdle) prepareStory(); else highlight(); }
    // Android: služba přehrávání se spustí hned po klepnutí, ne až po načtení. Rodič často zhasne
    // displej dřív, než se pohádka připraví; bez služby by Android aplikaci na pozadí omezil
    // (příprava stála) a službu by pak už spustit nedovolil (pohádka by nehrála, chyběl by přehrávač
    // na zamčené obrazovce).
    P.started = true;
    syncMedia();
    return;
  }
  if (P.playing) {
    P.playing = false;
    stopVoice();
    ambience.stopBackground(true);
    audioRest();
    highlight();
  } else {
    P.playing = true;
    P.started = true;
    if (P.i >= P.segs.length) { P.i = 0; P.logged = false; }
    if (!P.preview && (!P.sync || P.sync.done)) { P.sync = SYNC.playStart(P.st, S); MERENI.once('prvni_pohadka'); }
    ambience.startBackground(P.st, P.i);
    document.querySelector('.the-end')?.remove();
    document.querySelector('.end-rate')?.remove();
    document.querySelector('.plus-end:not(.self-end .plus-end)')?.remove();
    document.querySelector('#ptext > .rate')?.remove();
    recVoice() ? playRec() : playSeg();
  }
  // zamčená obrazovka hned, ne až s prvním odstavcem (po úvodní hudbě): jinak iOS ~10 s ukazoval
  // Právě hraje od WebKitu („localhost“) a Android čekal se stavem přehrávače
  syncMedia();
}

function jump(d) {
  P.i = Math.max(0, Math.min(P.segs.length - 1, P.i + d));
  P.pausedAt = null;
  const v = recVoice();
  if (v && P.audio) { P.audio.currentTime = v.starts[P.i]; highlight(); } else if (P.playing && !v) playSeg(); else highlight();
}

// ---------- nabídka Plus po první a po poslední pohádce zdarma ----------
// Když rodina dohraje svou první pohádku (zdarma) nebo i poslední z pohádek zdarma, ukáže přehrávač pod textem
// nabídku Plus se jménem dítěte. Po první pohádce s připomínkou, kolik pohádek zdarma ještě zbývá. Po zavření přehrávače se nabídka otevře ještě jednou, nejvýš jednou za 3 dny.
// Kdy naposledy, si pamatuje jen zařízení (S.plusAskAt, na server se nesynchronizuje, viz sync.js settingsOf).
const PLUS_ASK_EVERY = 3 * 24 * 3600e3;
const freeAllHeard = () => { const f = STORIES.filter((s) => s.free); return f.length > 0 && f.every((s) => heardCount(s.id)); };
const freeLeft = () => STORIES.filter((s) => s.free && !heardCount(s.id)).length;
// dohraná je zatím jen jedna pohádka (i když ji pustili víckrát)
const firstHeard = () => new Set((S.history || []).filter((x) => x.done).map((x) => x.id)).size === 1;
function plusOfferHtml(tag, head) {
  const c = ctx(heroes());
  const left = !tag && !freeAllHeard() ? freeLeft() : 0;
  if (left) tag = 'Líbila se vám?';
  const locked = STORIES.filter((s) => !unlocked(s)).length;
  const hero = c.g('hlavním hrdinou', 'hlavní hrdinkou', 'hlavními hrdiny', 'hlavními hrdinkami');
  return `
    <div class="plus-end">
      <p class="plus-end-tag">${tag || 'To byla poslední pohádka zdarma'}</p>
      <h3>${head || `V dalších ${locked} pohádkách ${c.n('je', 'jsou')} ${hero} zase ${esc(c.H)}`}</h3>
      <button class="btn cta2" data-a="plusOffer">${PRICE.trial ? `<span>Vyzkoušet ${dny(PRICE.days)} zdarma</span><span>pak ${PRICE.text} měsíčně</span>` : `<span>Odemknout všechny pohádky</span><span>za ${PRICE.text} měsíčně</span>`}</button>
      ${PRICE.trial && BILLING.native ? `<p class="fine">${TRIAL_REMIND}</p>` : ''}
      ${left ? `<p class="fine">Nechcete teď? Další ${left} ${left === 1 ? 'pohádka' : left < 5 ? 'pohádky' : 'pohádek'} zdarma ${left === 1 ? 'na vás čeká' : 'na vás čekají'} v knihovně.</p>` : ''}
    </div>`;
}
// nabídka má na konci přednost před hodnocením: dostane jeho místo pod textem a hodnocení se přesune do textu za „Konec“
const plusOfferDue = () => !!P && !S.premium && P.st.free && (freeAllHeard() || firstHeard());
// po první pohádce se celá nabídka po zavření přehrávače otevře jen jednou (S.plusAskFirst), po poslední pohádce zdarma
// nejvýš jednou za 3 dny (S.plusAskAt). Obojí si pamatuje jen zařízení.
const plusOfferFirst = () => !freeAllHeard();

function theEnd() {
  resumeClear();
  P.playing = false;
  logListen(true);
  MERENI.once('prvni_dohrana');
  // dohraná pohádka je teď celá v zařízení (věty i soubory se uložily při přehrávání)
  offlineMemo.delete(memoKey(P.st, heroes()));
  SYNC.playEnd(P.sync, true);
  ambience.duck(false);
  ambience.stopBackground(false); // pomalé ztlumení
  audioRest();
  const bedtime = P.st.cats.includes('noc');
  document.getElementById('ptext').insertAdjacentHTML('beforeend', `<div class="the-end"><img src="${bedtime ? MASCOT.sleep : MASCOT.head}" alt=""><h2>${bedtime ? 'Dobrou noc' : 'Konec'}</h2></div>`);
  // hodnocení pod textem (ne v něm: text má nahoře a dole průhledný přechod a posouvá se)
  if (plusOfferDue()) {
    P.plusOffer = true;
    document.getElementById('ptext').insertAdjacentHTML('beforeend', rateHtml(P.st));
    document.getElementById('ptext').insertAdjacentHTML('afterend', plusOfferHtml());
  } else document.getElementById('ptext').insertAdjacentHTML('afterend', rateHtml(P.st).replace('class="rate"', 'class="rate end-rate"'));
  scrollInText(document.querySelector('.the-end'), false);
  document.getElementById('playBtn').innerHTML = I.replay;
  syncMedia();
}

// „Raději ji přečtu já“: rodič čte sám, přehrávač ukáže jen celý text pohádky. Je to vedlejší volba –
// každá pohádka se otevře tak, že čte teta Terezka, a hlavní je tlačítko Přehrát.
function setReadSelf(on) {
  if (!P) return;
  if (on && P.playing) playPause(); // zastavit hlas i hudbu
  P.self = on;
  const pl = document.getElementById('player');
  pl.classList.toggle('self', on);
  const sw = document.getElementById('readSwitch');
  sw.dataset.a = on ? 'readVoice' : 'readSelf';
  sw.innerHTML = on ? `${I.mic} Ať čte ${NARRATOR}` : `${I.book} Raději ji přečtu já`;
  document.getElementById('ptext').classList.remove('hide');
  if (on) document.getElementById('ptext').scrollTo({ top: 0 });
  else highlight();
}
// dočteno až na konec textu = pohádka se počítá jako dohraná (Co jsme už slyšeli)
function selfReadEnd(e) {
  if (!P || !P.self || P.logged) return;
  const box = e.target;
  if (box.scrollTop + box.clientHeight >= box.scrollHeight - 40) {
    P.i = P.segs.length; logListen(true);
    const end = box.querySelector('.self-end');
    if (end && !end.querySelector('.rate')) { end.insertAdjacentHTML('beforeend', rateHtml(P.st)); if (plusOfferDue()) { P.plusOffer = true; end.insertAdjacentHTML('beforeend', plusOfferHtml()); } }
  }
}

// ---------- hodnocení po dohrání ----------
// Odpověď se uloží v zařízení (S.ratings) a odešle ke stejnému záznamu poslechu (sync.js → plays.rating).
// Průměr po čase ukážeme u pohádek a v administraci (admin_story_ratings).
const RATES = [
  { v: 1, img: '../brand/hodnoceni/mracek.webp', label: 'Nic moc' },
  { v: 2, img: '../brand/hodnoceni/hvezda.webp', label: 'Líbila' },
  { v: 3, img: '../brand/hodnoceni/srdce.webp', label: 'Skvělá' },
];
function rateHtml(st) {
  const mine = (S.ratings || {})[st.id];
  return `<div class="rate" data-story="${esc(st.id)}"><p class="rate-q">Jak se vám pohádka líbila?</p><div class="rate-opts">${RATES.map((r) => `<button class="rate-btn${mine === r.v ? ' on' : ''}" data-a="rate" data-v="${r.v}" aria-pressed="${mine === r.v}"><img src="${r.img}" alt=""><span>${r.label}</span></button>`).join('')}</div><p class="rate-thanks"${mine ? '' : ' hidden'}>Děkujeme! Pomůžete nám vybírat další pohádky.</p></div>`;
}
function rate(el) {
  if (!P) return;
  const v = +el.dataset.v;
  S.ratings = { ...(S.ratings || {}), [P.st.id]: v };
  store.set(S);
  SYNC.rate(P.sync, v);
  const box = el.closest('.rate');
  box.querySelectorAll('.rate-btn').forEach((b) => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  box.querySelector('.rate-thanks').hidden = false;
}

// „Se zvukem“ / „Bez hudby“: volbu si pamatuje audio.js (localStorage)
function setBackground(on) {
  ambience.setBackgroundOn(on);
  document.querySelectorAll('.bgmode button').forEach((b) => {
    const sel = (b.dataset.a === 'bgOn') === on;
    b.classList.toggle('on', sel);
    b.setAttribute('aria-pressed', sel);
  });
  document.getElementById('bgMix').classList.toggle('off', !on); // jen skrýt, ať tlačítka neposkočí
  if (!P || !P.playing) return;
  if (on) { ambience.startBackground(P.st, P.i); ambience.duck(true); } else ambience.stopBackground(true);
}

// keepMedia: přepnutí na další pohádku – oznámení na zamčené obrazovce nezmizí, jen se přepíše
// Když nic nehraje (pauza, konec, zavřená pohádka), Web Audio se po dozvuku hudby uspí. Na iPhonu by
// jinak běžící kontext (i když hraje ticho) držel Právě hraje od WebKitu („localhost“) místo naší
// obálky, a zbytečně by bral baterii. Při dalším Přehrát ho rozběhne ambience.ensure().
let restTimer = null;
function audioRest() {
  clearTimeout(restTimer);
  restTimer = setTimeout(() => {
    if (P && (P.playing || P.autoplay)) return;
    if (ambience.ctx && ambience.ctx.state === 'running') ambience.ctx.suspend().catch(() => {});
  }, 5000); // pomalé ztlumení hudby na konci trvá 4 s
}

function closePlayer(keepMedia) {
  resumeClear();
  // nabídka Plus z konce první nebo poslední pohádky zdarma: po zavření přehrávače ji otevřeme jako celou nabídku (první jednou, poslední nejvýš jednou za 3 dny)
  const first = !!P && plusOfferFirst();
  const askPlus = keepMedia !== true && P && P.plusOffer && !S.premium && (first ? !S.plusAskFirst : Date.now() - (S.plusAskAt || 0) > PLUS_ASK_EVERY);
  const askMore = keepMedia !== true && P && P.finished && !askPlus ? moreAsk() : null;
  if (P) clearInterval(P.timeIv);
  if (P) { SYNC.playEnd(P.sync, false, P.i / P.segs.length); logListen(false); stopVoice(); P = null; }
  if (keepMedia !== true) MEDIA.stop();
  if (ui.screen === 'lib' || ui.screen === 'history') render();
  ambience.stopBackground(true);
  audioRest();
  document.getElementById('player')?.remove();
  if (askPlus) { if (first) S.plusAskFirst = Date.now(); else S.plusAskAt = Date.now(); store.set(S); paywall(); }
  if (askMore) { S.asked = { ...(S.asked || {}), [askMore]: Date.now() }; store.set(S); ui.more = askMore; go('more'); }
}

// ---------- Akce ----------
const closeModal = () => { $modal.innerHTML = ''; ui.edit = null; };
const actions = {
  // Bez přihlášení: rodina má anonymní účet (sync.js), předplatné patří k účtu v obchodě (Obnovit nákupy na dalším zařízení).
  // v aplikaci se před prvním krokem zeptáme na měření reklam (mereni.js), pak vznikne účet
  introNext: () => introNext(ui.intro || 0),
  introMute: () => introMute(),
  introSkip: () => { MERENI.once('intro_preskoceno', { krok: (ui.intro || 0) + 1 }); introDone(); go('login'); },
  introAgain: () => { ui.intro = 0; go('intro'); },
  start: () => {
    if (MERENI.on && S.ads === undefined) return adsAsk();
    S.user = { provider: 'device' }; save(); MERENI.once('sign_up', { method: 'device' }); go(S.onboarded ? 'lib' : 'onb');
  },
  adsYes: () => { S.ads = true; store.set(S); MERENI.consent(true); closeModal(); actions.start(); },
  adsNo: () => { S.ads = false; store.set(S); MERENI.consent(false); closeModal(); actions.start(); },
  adsToggle: (el) => { S.ads = el.dataset.v === '1'; store.set(S); MERENI.consent(S.ads); render(); },
  login: (el) => login(el),
  logout: async () => {
    if (!confirm('Odhlásit se? Pohádky i nastavení v tomto telefonu zůstanou, jen už nebudou spojené s vaším e-mailem.')) return;
    await AUTH.signOut();
    S.user = { provider: 'device' }; S.news = false; save(); render();
  },
  news: () => { S.news = !S.news; save(); render(); },
  next: () => { if (ui.step === 0 && S.family.children.length) MERENI.once('dite_pridano'); ui.step++; render(); },
  prev: () => { syncHome(); ui.step--; render(); },
  // nastavení hotové (jen dítě): rovnou otevřeme první pohádku zdarma pro věk dítěte, ať k ní rodina nemusí hledat cestu
  finish: () => {
    syncHome(); S.onboarded = true; save();
    if (S.family.children.length) MERENI.once('dite_pridano');
    MERENI.once('tutorial_complete');
    go('lib');
    const st = firstStory();
    if (st && navigator.onLine) openPlayer(st);
  },
  moreDone: () => { if (ui.more === 'home') syncHome(); save(); go('lib'); },
  homeNext: () => { syncHome(); ui.step++; render(); },
  // připomínka: v onboardingu dokončí nastavení, jinde jen přepne stav
  remindYes: async (el) => {
    if (el.disabled) return;
    el.disabled = true;
    saveTitles(true);
    const r = await DAILY.enable();
    S.notify = r === 'ok' ? true : S.notify;
    if (r === 'denied') S.notify = false;
    store.set(S);
    if (ui.screen === 'more') {
      if (r === 'ok') return actions.moreDone();
      el.disabled = false;
      el.outerHTML = '<button class="btn" data-a="moreDone">Pokračovat na pohádky</button>';
      document.getElementById('remindMsg').innerHTML = `<span class="err">${r === 'denied' ? 'Upozornění jsou v prohlížeči zakázaná. Povolit je jde později v nastavení telefonu, pak připomínku zapnete v nastavení Ospalka.' : 'Připomínku se teď nepodařilo zapnout. Zkuste to později v nastavení.'}</span>`;
      return;
    }
    if (r === 'error') { el.disabled = false; const m = document.getElementById('remindMsg'); if (m) m.innerHTML = '<span class="err">Připomínku se teď nepodařilo zapnout. Zkuste to za chvíli znovu.</span>'; return; }
    render();
  },
  remindNo: () => { S.notify = false; store.set(S); if (ui.screen === 'more') actions.moreDone(); else render(); },
  remindOff: async () => { S.notify = false; store.set(S); await DAILY.disable(); render(); },
  addPerson: (el) => personSheet(el.dataset.kind),
  editPerson: (el) => personSheet(el.dataset.kind, el.dataset.id),
  gender: (el) => { ui.edit.gender = el.dataset.v; el.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el)); refreshCases(); },
  role: (el) => { ui.edit.role = el.dataset.v; el.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el)); document.getElementById('rNote').textContent = roleNote(ui.edit.role); refreshCases(); },
  savePerson,
  deletePerson: () => {
    const k = ui.edit.kind === 'child' ? 'children' : 'parents';
    S.family[k] = S.family[k].filter((x) => x.id !== ui.edit.id);
    S.heroIds = S.heroIds.filter((id) => id !== ui.edit.id);
    save(); closeModal(); render();
  },
  closeModal: (el, e) => { if (e.target.closest('[data-stop]') && el.classList.contains('overlay')) return; closeModal(); },
  useLocation,
  toggleSpot: (el) => {
    syncHome();
    const h = S.family.home; const kind = el.dataset.kind;
    const name = h[kind + 'Opts'][+el.dataset.i];
    if (!h[kind].includes(name) && h[kind].length >= LIMIT.spots) return;
    h[kind] = h[kind].includes(name) ? h[kind].filter((x) => x !== name) : [...h[kind], name];
    save(); render();
  },
  addSpot: () => {
    syncHome();
    const v = cleanText(document.getElementById('addSpot').value, LIMIT.place);
    if (!v) return;
    const h = S.family.home;
    if (h.attr.length >= LIMIT.spots && !h.attr.includes(v)) { document.getElementById('spotsMsg').textContent = `Vybraných může být nejvýš ${LIMIT.spots} výletních míst. Nějaké nejdřív vypněte.`; return; }
    if (!h.attr.includes(v) && !useChange()) { document.getElementById('spotsMsg').innerHTML = `<span class="err">${changesOut}</span>`; return; }
    h.attrOpts = [v, ...h.attrOpts.filter((x) => x !== v)]; h.attr = [v, ...h.attr.filter((x) => x !== v)];
    save(); render();
  },
  hero: (el) => {
    // přepínání hrdinů – aspoň jeden musí zůstat vybraný
    const ids = heroes().map((k) => k.id);
    const id = el.dataset.id;
    // a nejvýš LIMIT.heroes najednou (každá kombinace hrdinů jsou nové věty k namluvení)
    S.heroIds = ids.includes(id) ? (ids.length > 1 ? ids.filter((x) => x !== id) : ids) : ids.length < LIMIT.heroes ? [...ids, id] : ids;
    save(); render();
  },
  shelf: (el) => { ui.libY = window.scrollY; ui.shelf = el.dataset.id; ui.ageOnly = false; ui.unheard = false; go('lib'); },
  shelfBack: () => { ui.shelf = null; render(); window.scrollTo(0, ui.libY || 0); },
  // hvězdička: přidá nebo odebere z oblíbených; v přehrávači jen přepne tlačítko (knihovna se překreslí po zavření)
  fav: (el) => {
    const id = el.dataset.id;
    S.favs = isFav(id) ? S.favs.filter((x) => x !== id) : [id, ...(S.favs || [])];
    store.set(S);
    if (document.getElementById('player')) {
      document.querySelectorAll(`.pfav[data-id="${id}"]`).forEach((b) => b.outerHTML = favBtn(id, 'icon-btn pfav'));
    } else render();
  },
  age: () => { ui.ageOnly = !ui.ageOnly; render(); },
  open: async (el) => {
    const st = STORIES.find((s) => s.id === el.dataset.id);
    if (!st) return;
    // zamčená pohádka: ukázka začátku (jen s internetem, ukázka se nestahuje na cestu)
    if (!unlocked(st)) return navigator.onLine ? openPlayer(st, null, true) : paywall();
    if (!navigator.onLine && !(await storyOffline(st))) return notOffline();
    const row = el.closest('.shelf-row, .grid');
    openPlayer(st, row ? [...row.querySelectorAll('.card[data-id]')].map((c) => c.dataset.id) : null);
  },
  unheard: () => { ui.unheard = !ui.unheard; render(); },
  history: () => go('history'),
  clearHistory: () => { if (confirm('Smazat historii poslechu v tomhle zařízení?')) { S.history = []; store.set(S); render(); } },
  offlinePick: () => offlineSheet(),
  // jedna pohádka: stáhnout (s průběhem na tlačítku) nebo odebrat ze stažených
  offlineToggle: async (el) => {
    if (el.dataset.busy) return;
    const id = el.dataset.id, st = STORIES.find((s) => s.id === id);
    if (!st) return;
    if (el.dataset.on === '1') {
      S.offline = (S.offline || []).filter((x) => x !== id); store.set(S);
      el.dataset.on = '0'; el.classList.remove('ghost'); el.innerHTML = `${I.down} Stáhnout`; offlineStats();
      return;
    }
    if (!navigator.onLine) { el.textContent = 'Bez internetu nejde'; return; }
    el.dataset.busy = '1';
    try {
      await downloadStory(st, (d, n) => { el.textContent = `${Math.round((d / n) * 100)} %`; }, { music: true });
      S.offline = [...new Set([...(S.offline || []), id])]; store.set(S);
      el.dataset.on = '1'; el.classList.add('ghost'); el.innerHTML = `${I.check} Staženo`; offlineStats();
    } catch (e) {
      el.textContent = 'Nepovedlo se, zkusit znovu';
    } finally { delete el.dataset.busy; }
  },
  clearOffline: async () => {
    if (!confirm('Smazat pohádky stažené na cestu? Bez internetu pak nepůjdou pustit.')) return;
    await OFFLINE.clear(); offlineMemo.clear(); S.offline = []; store.set(S); render();
  },
  paywall,
  // tlačítko v nabídce na konci poslední pohádky zdarma: nabídka se otevře nad přehrávačem, po zavření přehrávače už se neopakuje
  plusOffer: () => { if (plusOfferFirst()) S.plusAskFirst = Date.now(); else S.plusAskAt = Date.now(); store.set(S); paywall(); },
  subscribe: async (el) => {
    // web: jen simulace (platí se jen v mobilní aplikaci přes App Store a Google Play, app/billing.js)
    if (!BILLING.native) { if (WEB_DEMO) { S.premium = true; save(); closeModal(); render(); previewUnlocked(); } return; }
    // během čekání na obchod tlačítko říká, co se děje; chyba se ukáže nad ním (jedna, lidsky) a je vidět bez posouvání
    const label = el.innerHTML, msg = document.getElementById('buyMsg');
    const back = () => { el.disabled = false; el.innerHTML = label; };
    el.disabled = true; el.innerHTML = '<span>Otevírám obchod…</span>';
    if (msg) { msg.hidden = true; msg.textContent = ''; }
    try {
      if (await BILLING.buy()) { S.premium = true; save(); MERENI.once('zkusebni_doba'); closeModal(); render(); checkTrial(true); loadOffer(); previewUnlocked(); } else back();
    } catch (e) {
      back();
      if (msg) { msg.textContent = buyError(e); msg.hidden = false; msg.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }
  },
  // obnovení nákupů vždy řekne, jak dopadlo
  restore: async (el, e) => {
    if (e) e.preventDefault();
    if (el.dataset.busy) return;
    el.dataset.busy = '1';
    let v, failed = false;
    try { v = await BILLING.restore(); } catch (er) { failed = true; }
    delete el.dataset.busy;
    if (failed) { toast('Nákupy se nepodařilo obnovit. Zkontrolujte připojení a zkuste to znovu.'); return; }
    if (v === null) return;
    S.premium = v || codeOn(); save();
    if (v) { closeModal(); render(); checkTrial(false); previewUnlocked(); toast('Předplatné je obnovené. Všechny pohádky jsou odemčené.'); }
    else toast('V tomto účtu obchodu jsme žádné předplatné nenašli.');
  },
  codeSheet: (el, e) => { e.preventDefault(); codeSheet(); },
  redeem: async (el) => {
    const code = (document.getElementById('codeIn')?.value || '').trim();
    const msg = document.getElementById('codeMsg');
    if (!code) { msg.innerHTML = '<span class="err">Napište kód.</span>'; return; }
    el.disabled = true; msg.textContent = 'Ověřuji…';
    const r = await SYNC.call('app_redeem_code', { code }).catch(() => undefined);
    el.disabled = false;
    if (r && r.ok && r.until) {
      S.codeUntil = Math.max(r.until, S.codeUntil || 0); S.premium = true; save(); closeModal(); render();
      toast(r.msg || `Odemčeno do ${new Date(S.codeUntil).toLocaleDateString('cs-CZ')}.`);
      return;
    }
    // r.msg: kupón existuje, ale teď ho uplatnit nejde (už použitý, jen pro nové rodiny, slevový…), text posílá server
    msg.innerHTML = `<span class="err">${esc(r === undefined ? 'Kód se teď nepodařilo ověřit. Zkontrolujte připojení k internetu a zkuste to znovu.' : r && r.error === 'tries' ? 'Moc pokusů. Zkuste to prosím za hodinu.' : (r && r.msg) || 'Tenhle kód neznáme nebo už neplatí.')}</span>`;
  },
  unsub: () => { if (BILLING.native) { BILLING.manage(); return; } S.premium = false; save(); render(); },
  settings: () => go('settings'),
  family: () => go('family'),
  // souhlas se statistikami poslechu (sync.js); vypnutí v databázi anonymizuje dosavadní poslechy
  analytics: (el) => { S.analytics = el.dataset.v === '1'; save(); render(); },
  theme: (el) => { S.theme = el.dataset.v === 'auto' ? null : el.dataset.v; save(); applyTheme(); render(); },
  back: () => { ui.shelf = null; go('lib'); },
  editHome: () => {
    $modal.innerHTML = `<div class="overlay" data-a="closeModal"><div class="sheet" data-stop><h2>Bydliště</h2>${homeForm()}${changesNote()}<div class="footer-actions"><button class="btn" data-a="saveHome">Uložit</button></div></div></div>`;
  },
  saveHome: () => { if (syncHome() === false) return; closeModal(); render(); },
  reset: () => { if (confirm(`Smazat účet a všechna data rodiny v tomto zařízení i na našem serveru? Nejde to vrátit.${S.premium && BILLING.native ? '\n\nPředplatné se tím nezruší. Zrušte ho v nastavení předplatných App Store nebo Google Play.' : ''}`)) {
    // nejdřív server: bez připojení se nic nemaže ani v telefonu, jinak by data na serveru zůstala a už by nešla smazat
    Promise.resolve(DAILY.disable()).catch(() => {}).then(() => SYNC.forget()).catch(() => false).then((done) => {
      if (done === false) { toast('Smazání se nepovedlo dokončit, nedaří se spojit se serverem. Připojte se k internetu a zkuste to znovu. Nic se zatím nesmazalo.'); return; }
      OFFLINE.clear(); offlineMemo.clear(); store.clear(); S = blank(); ui.step = 0; go('login');
    });
  } },
  playPause: () => playPause(),
  rate: (el) => rate(el),
  prevSeg: () => jump(-1),
  nextSeg: () => jump(1),
  toggleText: () => document.getElementById('ptext').classList.toggle('hide'),
  readVoice: () => setReadSelf(false),
  readSelf: () => setReadSelf(true),
  bgOn: () => setBackground(true),
  bgOff: () => setBackground(false),
  closePlayer,
};

function applyTheme() {
  const h = new Date().getHours();
  const dark = S.theme === 'dark' || (S.theme !== 'light' && (h >= 19 || h < 7));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = dark ? '#1C1E33' : '#F7F5FC';
}

function go(screen) { if (screen !== 'intro') introStop(); ui.screen = screen; render(); window.scrollTo(0, 0); }

function render() {
  if ((ui.screen === 'lib' || ui.screen === 'settings' || ui.screen === 'family' || ui.screen === 'history') && !S.family.children.length) { ui.screen = 'onb'; ui.step = 0; }
  const keep = [...document.querySelectorAll('.shelf-row[data-k]')].map((r) => [r.dataset.k, r.scrollLeft]);
  // otevřený přehrávač je uvnitř $app: překreslení obrazovky pod ním (cena, stav předplatného, pohádka dne)
  // ho nesmí smazat, jinak pohádka hraje dál bez ovládání
  const player = document.getElementById('player');
  $app.innerHTML = screens[ui.screen]();
  if (player) $app.appendChild(player);
  keep.forEach(([k, x]) => { const r = $app.querySelector(`.shelf-row[data-k="${k}"]`); if (r) r.scrollLeft = x; });
  if (ui.screen === 'lib') { markOffline(); saveTitles(); }
  if (ui.screen === 'settings') offlineStats();
  if (ui.screen === 'intro') { if (!intro.tick) introStart(); introMuteBtn(); }
  // formulář bydliště může být i v modalu – překreslit ho s novými daty
  if ($modal.querySelector('#town') && ui.screen !== 'onb') actions.editHome();
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el) return;
  if (el.dataset.a === 'closeModal' && el.classList.contains('overlay') && e.target !== el) return;
  e.preventDefault();
  actions[el.dataset.a]?.(el, e);
});
// připojení se změnilo → knihovna ukáže nebo schová upozornění a zešedlé pohádky
['online', 'offline'].forEach((ev) => window.addEventListener(ev, () => { if (ui.screen === 'lib') render(); }));
// tým v administraci zveřejnil novou verzi pohádek (catalog.js) → knihovna a historie se překreslí
// a když přibyly pohádky, které tu minule nebyly, krátce to oznámí (klepnutí otevře poličku Ještě neslyšené)
window.addEventListener('ospalek:stories', (e) => {
  if (ui.screen === 'lib' || ui.screen === 'history') render();
  const n = (e.detail && e.detail.fresh || []).length;
  if (!n || ui.screen === 'login' || ui.screen === 'onb') return;
  document.querySelector('.fresh-toast')?.remove();
  const t = document.createElement('button');
  t.className = 'fresh-toast';
  t.dataset.a = 'shelf';
  t.dataset.id = 'unheard';
  t.textContent = n === 1 ? 'Přibyla nová pohádka ›' : `Přibyl${n < 5 ? 'y' : 'o'} ${n} ${n < 5 ? 'nové pohádky' : 'nových pohádek'} ›`;
  document.body.append(t);
  setTimeout(() => t.classList.add('out'), 7000);
  setTimeout(() => t.remove(), 7600);
  t.addEventListener('click', () => t.remove());
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'town') { const i = document.getElementById('inTown'); if (!i.value || i.dataset.auto) { i.value = inTownGuess(e.target.value); i.dataset.auto = '1'; } }
  if (e.target.id === 'inTown') delete e.target.dataset.auto;
});


// ---------- systémové Zpět (Android: gesto nebo tlačítko) ----------
// MainActivity se zeptá window.ospalekBack(): true = aplikace krok zpět obsloužila (zavřela okno,
// přehrávač, poličku…), false = jsme na hlavní obrazovce a Android aplikaci odsune do pozadí.
window.ospalekBack = () => {
  try {
    if ($modal.innerHTML) { closeModal(); return true; }
    if (document.getElementById('player')) { closePlayer(); return true; }
    if (ui.screen === 'lib' && ui.shelf) { actions.shelfBack(); return true; }
    if (ui.screen === 'settings' || ui.screen === 'family' || ui.screen === 'history' || ui.screen === 'more') { ui.shelf = null; go('lib'); return true; }
    if (ui.screen === 'onb' && ui.step > 0) { actions.prev(); return true; }
    if (ui.screen === 'intro' && ui.intro > 0) { introGoTo(ui.intro - 1); return true; }
  } catch (e) { /* zpět nesmí aplikaci shodit */ }
  return false;
};

// Klepnutí na upozornění otevře aplikaci s ?pohadka=<id> (nebo pošle zprávu už otevřenému oknu)
function openFromNotice(id) {
  if (!id || !S.onboarded || !S.family.children.length) return;
  closePlayer(); closeModal();
  if (ui.screen !== 'lib') go('lib');
  const st = STORIES.find((s) => s.id === id);
  if (st) actions.open({ dataset: { id } });
}
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data && e.data.open) openFromNotice(e.data.open); });

render();
// v aplikaci: stav předplatného z obchodu má přednost před uloženým
// Na webu se předplatné koupit nedá. Odemknutí naoko zůstává jen pro vývoj na localhostu; dřív odemčené pohádky na webu se zamknou.
if (!BILLING.native && !WEB_DEMO && S.premium && !codeOn()) { S.premium = false; store.set(S); }
// odemčení kódem platí vedle předplatného z obchodu; po vypršení kódu rozhoduje jen obchod
if (S.ads !== undefined) MERENI.consent(S.ads);
const billingChecked = BILLING.status().then((v) => { if (v === null) return; const p = v || codeOn(); if (p !== S.premium) { S.premium = p; save(); render(); } }).catch(() => {});
// odemčení kódem nebo kupónem podle databáze: platí i na jiném telefonu po přihlášení do stejného účtu (jen prodlužuje, nikdy nezkracuje)
if (SYNC.on) billingChecked.then(() => SYNC.call('app_code_until')).then((ms) => {
  if (!ms || ms <= (S.codeUntil || 0)) return;
  S.codeUntil = ms;
  if (!S.premium && codeOn()) { S.premium = true; if (!document.getElementById('player')) render(); }
  save();
}).catch(() => {});
checkTrial(false);
pruneOffline();
const refreshDaily = () => DAILY.refresh(() => { if (['lib', 'settings'].includes(ui.screen) && !document.getElementById('player') && !$modal.innerHTML) render(); });
refreshDaily();
// návrat do aplikace (třeba druhý den večer): nová pohádka dne
// potažení knihovny dolů (stránka úplně nahoře) → hned načíst katalog a pohádky z webu, knihovna se překreslí
(() => {
  const PULL = 110; // px prstem, od kdy se po puštění načítá
  let y0 = null, dy = 0, busy = false;
  const el = document.createElement('div');
  el.className = 'ptr';
  el.setAttribute('role', 'status');
  document.body.append(el);
  const show = (h, txt) => { el.textContent = txt; el.style.transform = `translate(-50%, ${h}px)`; el.classList.toggle('on', !!txt); };
  const hide = () => show(-60, '');
  hide();
  addEventListener('touchstart', (e) => {
    y0 = null;
    if (busy || ui.screen !== 'lib' || window.scrollY > 0 || e.touches.length > 1 || document.getElementById('player') || $modal.childElementCount) return;
    y0 = e.touches[0].clientY; dy = 0;
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    dy = e.touches[0].clientY - y0;
    if (dy <= 10 || window.scrollY > 0) { hide(); return; }
    show(Math.min(dy * 0.45, 64), dy > PULL ? 'Pusťte a pohádky se načtou' : 'Potáhněte pro načtení');
  }, { passive: true });
  addEventListener('touchend', async () => {
    if (y0 === null) return;
    y0 = null;
    if (dy <= PULL) { hide(); return; }
    if (!navigator.onLine) { show(48, 'Bez internetu, zkuste to později'); setTimeout(hide, 1800); return; }
    busy = true;
    show(48, 'Načítám pohádky…');
    try { await CATALOG.reload(); } catch (e) { /* nic */ }
    busy = false;
    hide();
    if (ui.screen === 'lib' && !document.getElementById('player')) render();
  });
})();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refreshDaily(); if (S.premium) checkTrial(false); if (ui.screen === 'lib' && !document.getElementById('player')) render(); } });
DAILY.check(S.notify === true);
(() => {
  const q = new URLSearchParams(location.search);
  const id = q.get('pohadka');
  if (!id) return;
  q.delete('pohadka');
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  openFromNotice(id);
})();
// až po ověření předplatného: to může knihovnu překreslit a otevřený přehrávač by zmizel
Promise.race([billingChecked, new Promise((r) => setTimeout(r, 4000))]).then(() => { if (!document.getElementById('player')) resumeAfterReload(); });
