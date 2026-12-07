# Google Play: checklist pro Ospalek

Ověřeno na stránkách Googlu 9. 11. 2026. Kroky v konzolích dělá majitel účtu, ne Claude.

## A. Účet vývojáře (organizace Magnet Marketing s.r.o.)

- [ ] **D-U-N-S číslo** firmy: zdarma u Dun & Bradstreet, vyřízení až 30 dní. Napřed ověřit, jestli ho firma už nemá (neoficiálně jde přes [Apple D-U-N-S lookup](https://developer.apple.com/enroll/duns-lookup/), stejná databáze; hodí se i pro App Store). Neplatit zprostředkovatelům. [Google: požadavky na organizaci](https://support.google.com/googleplay/android-developer/answer/13628312)
- [ ] Název a adresa u D&B musí **přesně** sedět s údaji v Play Console a v platebním profilu (Magnet Marketing s.r.o., Ponětovice 74, 664 51 Ponětovice).
- [ ] Firemní web (ospalek.cz) a telefon, firemní kontaktní e-mail a telefon + veřejný e-mail vývojáře (např. support@ospalek.cz). Ověřují se kódem.
- [ ] **Registrace:** jednorázově **25 USD** kartou (ne předplacenou). Při zamítnutí se nevrací. [answer/6112435](https://support.google.com/googleplay/android-developer/answer/6112435)
- [ ] **Platební profil (Google Payments) + obchodní účet**: bankovní účet firmy, ověření zkušebním vkladem nebo dokladem (až 5 dní).
- [ ] **Daňové údaje:** DIČ CZ21367647. Firma podle vás **není plátce DPH**. Pro příjmy od Google Commerce Limited (Irsko) se registrovat jako **identifikovaná osoba** (§ 6i ZDPH) a zadávat DIČ z té registrace. Co přesně zvolit v daňovém profilu, ověřit s účetní.
- [ ] Výplaty: měsíčně kolem 15. dne následujícího měsíce, minimum 1 USD v místní měně. Měnu výplaty pro český účet ověřit v konzoli. [answer/137997](https://support.google.com/googleplay/android-developer/answer/137997)
- Pravidlo „12 testerů po 14 dní“ platí jen pro **osobní** účty, organizace může jít rovnou do produkce. Interní testování je stejně rozumné. [answer/14151465](https://support.google.com/googleplay/android-developer/answer/14151465)

## B. Předplatné v Play Console (Zpeněžení → Produkty → Předplatná)

- [ ] Předplatné, ID např. `ospalek_plus` (ID nejde změnit), název „Ospalek Plus“.
- [ ] Základní tarif (base plan) `mesicne`: automatické obnovení, 1 měsíc, **129 Kč** v CZ (Google cenu zadává bez daně a DPH přičte; zkontrolujte, že zákazník vidí konečných 129 Kč). SK cena **4,99 €** (rozhodnuto 9. 11. 2026).
- [ ] Nabídka (offer) `tri-dny-zdarma`: zkušební doba **3 dny**, jen pro nové zákazníky. Delší vyzkoušení zdarma se dává kupóny (administrace → Kupóny).
- [ ] Země: jen **Česko a Slovensko**.
- **Poplatek Googlu:** od 30. 6. 2026 je v EHP u předplatného **10 % + 5 % billing fee = 15 %**. [answer/112622](https://support.google.com/googleplay/android-developer/answer/112622)
- Prodávajícím vůči zákazníkovi (merchant of record) je v CZ i SK Google, DPH zákazníkovi vybírá a odvádí Google. [answer/7645364](https://support.google.com/googleplay/android-developer/answer/7645364), [answer/138000](https://support.google.com/googleplay/android-developer/answer/138000)
- Předplatné v aplikaci **musí** jít přes Google Play Billing; Billing Library minimálně 8, použijeme 9. [deprecation FAQ](https://developer.android.com/google/play/billing/deprecation-faq)
- [ ] Licenční testeři (Nastavení → Testování licencí): e-maily, které testují nákupy bez placení.

## B2. Předplatné bez prostředníka (vlastní ověřování, bez RevenueCat)

Nákup dělá vlastní plugin OspalekStore (Google Play Billing 8.3) a ověřuje ho naše Edge Function `store` v Supabase. Žádné procento další službě. Podrobný postup je v [supabase/README.md](../supabase/README.md), sekce Předplatné.

- [ ] Produkt: předplatné `ospalek_plus`, základní plán `mesicne` (měsíčně, 129 Kč / 4,99 €), nabídka `zkusebni-3-dny` (3 dny zdarma, noví zákazníci).
- [ ] Servisní účet v Google Cloud se zapnutým Google Play Android Developer API, v Play Console práva *Zobrazit finanční údaje* a *Spravovat objednávky a předplatná*. JSON klíč do Supabase → Edge Functions → Secrets jako `GOOGLE_SERVICE_ACCOUNT`. Propsání práv trvá až 36 hodin.
- [ ] Real-time developer notifications: Pub/Sub téma s rolí Publisher pro `google-play-developer-notifications@system.gserviceaccount.com`, push odběr na `…/functions/v1/store/google?secret=…`, téma vybrat v Play Console → Zpeněžení → Nastavení.
- [ ] Small Business Program (provize 15 %): přihlásit v Play Console.
- [ ] Data safety: historie nákupů (ID nákupu, stav předplatného) zpracováváme sami na našem serveru v EU, žádné SDK třetí strany.

## C. Před vydáním (Obsah aplikace)

- [ ] **Zásady ochrany osobních údajů:** https://ospalek.cz/ochrana-osobnich-udaju/ musí být veřejně dostupné bez hesla (už jsou mimo zámek gate.js), odkaz i v aplikaci (je v Nastavení).
- [ ] **Přístup do aplikace:** návod pro recenzenty (3 pohádky zdarma bez přihlášení; na předplatné jim stačí testovací účet licenčního testera).
- [ ] **Smazání účtu:** v aplikaci (tlačítko „Smazat všechna data“ už existuje, smaže i server) + **webový odkaz**, kde jde o smazání požádat bez aplikace (např. stránka na ospalek.cz nebo e-mail support@ospalek.cz). [answer/13327111](https://support.google.com/googleplay/android-developer/answer/13327111)
- [ ] **Bezpečnost údajů (Data safety):** jména a věk dětí, obec, e-mail (volitelně), údaje o poslechu (se souhlasem), ID zařízení/aplikace; přenos šifrovaný; možnost smazání. Vyplnit podle zásad 1.4. Navíc historie nákupů (náš server, bez SDK třetí strany).
- [ ] **Hodnocení obsahu** (dotazník IARC): nenásilný obsah pro děti.
- [ ] **Cílové publikum:** aplikaci ovládá rodič (podmínky: 18+), obsah je pro děti 2–9 let. Pokud zvolíte jen 18+, Google může publikum kvůli dětskému vzhledu přepsat na děti. Pak platí **Families policy**: žádné reklamy, žádné reklamní ID, jen certifikovaná SDK, zásady ochrany údajů zmiňující děti. Ospalek reklamy ani analytiku nemá, takže to splní. [answer/9893335](https://support.google.com/googleplay/android-developer/answer/9893335)
- [ ] **Služba na popředí `mediaPlayback`** (PrehravacService, pohádka hraje se zhasnutým displejem): v Obsahu aplikace vyplnit deklaraci služeb na popředí, typ „Přehrávání médií“, a přiložit krátké video: otevřít pohádku → Přehrát → zhasnout displej → ovládání na zamčené obrazovce. [answer/13392821](https://support.google.com/googleplay/android-developer/answer/13392821)
- [ ] Záznam v obchodě: ikona 512×512, grafika 1024×500, snímky obrazovky telefonu, krátký a dlouhý popis česky (a slovensky?).
- Technicky: cílení na **Android 16 (API 36)** povinné od 31. 8. 2026, kostra ho už má. [target-sdk](https://developer.android.com/google/play/requirements/target-sdk)
- Ověřování vývojářů Androidu (od 2027 celosvětově): aplikace z Google Play registruje Google sám, jen zkontrolovat stav v konzoli. [developer-verification](https://developer.android.com/developer-verification)

## D. Postup vydání

1. Interní testování (až 100 testerů, hned) → 2. uzavřené testování → 3. produkce CZ a SK.

## Měření reklam (Firebase, od 12/2026)

Aplikace obsahuje Firebase Analytics (`@capacitor-firebase/analytics`, projekt `ospalek-dc939`, GA property 567715648 napojená na Google Ads 298-683-3707). `google-services.json` není v gitu, kopie je v Keychain pod `ospalek-google-services-json` (base64): `security find-generic-password -s ospalek-google-services-json -w | base64 -d > mobile/android/app/google-services.json`.
Před vydáním v Play Console:
- [ ] **Reklamní ID (App content → Advertising ID):** Ano, účel Analytika a Reklama nebo marketing (měření kampaní). Firebase přidává oprávnění `AD_ID`.
- [ ] **Bezpečnost údajů:** doplnit *ID zařízení nebo jiná ID* (reklamní ID, ID instance aplikace) a *Aktivita v aplikaci → Interakce s aplikací*, sdílení s Googlem, účel Analytika + Reklama/marketing, volitelné (souhlas v aplikaci), šifrovaný přenos.
- Bez souhlasu (výchozí v AndroidManifest) jde jen anonymní Consent Mode signál. Souhlas řeší `app/mereni.js`.
- iOS: chybí `GoogleService-Info.plist`, před sestavením pro iPhone doplnit (Firebase → přidat aplikaci iOS).

