// Ospalek – měření fází trychtýře pro Google Ads přes Firebase (Google Analytics). Jen v mobilní aplikaci, na webu nedělá nic.
// Plugin @capacitor-firebase/analytics (mobile/package.json), projekt Firebase ospalek-dc939, napojený na Google Ads 298-683-3707.
//  – Výchozí stav je bez souhlasu (AndroidManifest: google_analytics_default_allow_* = false). Google pak dostává jen
//    anonymní signály bez identifikátorů (Consent Mode) a konverze reklamám přiřazuje odhadem.
//  – Se souhlasem S.ads (dotaz po klepnutí na Začít, změna v nastavení) se měří plně a s reklamním ID.
//  – Nikdy neposíláme jména, věk ani jiné údaje o dětech, jen název kroku.
// Fáze (Google Ads je importuje z Analytics jako konverze):
//   first_open (automaticky) → sign_up (Začít) → dite_pridano + tutorial_complete (nastavení hotové: od 1.29 jen přidané dítě)
//   → prvni_pohadka (první spuštěná) → prvni_dohrana (první dohraná) → paywall (otevřená nabídka) → zkusebni_doba (koupě)
// Mimo trychtýř (od 1.31): úvodní prohlídka intro_start → intro_dokonceno / intro_preskoceno (krok), ukázka pohádky intro_ukazka / intro_ukazka_dohrana.
// (1.30 měla na úvodní obrazovce uvítání tety Terezky: uvitani_prehrano / uvitani_dohrano.)

const MERENI = (() => {
  const Cap = window.Capacitor;
  const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const P = !native ? null : (Cap.Plugins && Cap.Plugins.FirebaseAnalytics) || (Cap.nativePromise ? { call: (m, o) => Cap.nativePromise('FirebaseAnalytics', m, o) } : null);
  const call = (m, o = {}) => (P ? (P.call ? P.call(m, o) : P[m](o)).catch(() => {}) : Promise.resolve());
  const KEY = 'ospalek.mereni.v1';
  let done = {};
  try { done = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  const remember = () => { try { localStorage.setItem(KEY, JSON.stringify(done)); } catch (e) {} };

  return {
    on: !!P,
    // souhlas s měřením reklam: true / false
    consent(ok) {
      const status = ok ? 'GRANTED' : 'DENIED';
      return Promise.all(['ANALYTICS_STORAGE', 'AD_STORAGE', 'AD_USER_DATA', 'AD_PERSONALIZATION'].map((type) => call('setConsent', { type, status })));
    },
    event(name, params) { return call('logEvent', { name, params: params || {} }); },
    // fáze trychtýře se počítá jen poprvé na zařízení
    once(name, params) {
      if (done[name]) return Promise.resolve();
      done[name] = Date.now();
      remember();
      return this.event(name, params);
    },
  };
})();
