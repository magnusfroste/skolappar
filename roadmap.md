# Roadmap

- [x] Visa appöppningar och utveckling i admin samt via MCP, verifiera behörigheter och flödet

- [x] Lägg till säker lösenordsåterställning via mejl
- [x] Skydda privata profiler och behåll offentliga skaparnamn
- [x] Verifiera återställningsbegäran, ogiltig länk, mobilvy och profilregler
- [ ] Bekräfta mottaget mejl och lösenordsbyte — väntar på användarens återställningslänk

- [x] Lägg till laddningsvy före React-montering
- [x] Förbättra reservbilder i alla angivna appkort
- [x] Förtydliga favoritknappen på mobil
- [x] Öka kontrasten på röstknappen
- [x] Minska mobilavståndet före topplistan
- [x] Verifiera mobil och desktop
- [ ] SEO-översikt från Search Console (väntar: koppling i ny arbetsyta)
- [x] Ny logo i synk med favicon och delningsbild

## Backlogg (2026-11-25)

- [x] En bekräftelse per adress: en adress som redan är bekräftad (eller satt av admin) ska inte få ett nytt bekräftelsemejl för varje app den skickar in – inskicket räknas som bekräftat direkt. Skickar en agent in flera appar i rad, ett mejl som listar alla. (Enzo fick ett mejl per app för 14 appar.)
- [ ] Hämta skaparens adress från Shipholm-kontot när en app publiceras via Shipholm, i stället för att fråga.
- [ ] AI i quizla och penpal: svenskt garage, text i integritetspolicyn och avtal (DPA) med GarageAI, en nyckel per app (påminnelsen 1/12).
- [ ] Högskoleprovet för högstadiet: uppdrag till Hermes (påminnelsen 1/12).
- [ ] De tre apparna utan namn (Ordklassjakten, Kotten och diagrammet, Kotten och tiostavarna): vems är de?
- [ ] En väg för föräldern (2026-11-26): Studio → "Dela på Skolappar" som huvudvägen, agentvägen som avancerad. Utåt talar vi om Skolappar; Shipholm, Ship credits, app_key och intyg ligger under ytan.
- [ ] Mät det som räknas för båda sidor (2026-11-26): nya skapare per vecka och spelade omgångar per app (kodsnutten har dem), i stället för bara antal appar och klick.
- [ ] Ett tak för kostnaden (2026-11-26, Shipholm): AI för alla appar, uppläsning och bilder betalas från samma GarageAI-konto – ett tak och larm per dag för hela plattformen, inte bara per konto, innan målet 5000 appar.
- [ ] Barnets tumme (2026-12-01): när barnet trycker på Kotten för att gå hem frågar Kotten en gång "Gillade du appen?" med 👍 / 👎 och "hoppa över". Inspelad replik, ingen text behövs. Bara efter minst en minuts spel och en gång per app och enhet. Anonymt: räknas per app och dag som kodsnutten, med ett tak per enhet. 👍 kopplas till de hjärtan som redan finns (syns på kortet). 👎 syns bara för skaparen, i veckobrevet och app_stats, och väger lite i startsidans ordning. Titta först i slutet av första veckan på vad besök och speltid säger.
- [ ] "Dina appar" (2026-12-01): de senaste apparna barnet spelat på enheten, högst upp på startsidan, sparade lokalt, så att de minsta hittar tillbaka utan att söka.
- [ ] Kotten firar milstolpar (2026-12-01): "Du har spelat 10 appar! 🌟", lokalt på enheten – gamification för hela katalogen.
- [ ] Katalogen i delar (2026-12-01): startsidan hämtar alla appar i ett anrop och visar fler när man scrollar. Vid omkring 1000 appar: hämta i delar (sidor) från /api/apps.
- [ ] Shipholms 502 vid publicering (2026-11-30): publish_site svarade en gång 502 när skolappar startade om; andra försöket gick. Se om det upprepas.

## Bladverket och läroplanen (2026-12-06)

- [x] Bladverket: utskrivbara arbetsblad i matematik för åk 1–6, tolv mallar, tre nivåer, facit.
- [x] Bladverket: korta de mallar där texten krymper (mäta, omkrets, pengar nivå 3) och rätta fula radbrytningar (`npm run bladverket:sweep`).
- [x] Häften: ett arbetsområde som en följd av blad, utskrivet i ett svep (`/bladverket/haften`, progressionerna i `src/lib/bladverket/booklets.ts`).
- [ ] Läroplanen i sin helhet från Skolverkets API: syfte, betygskriterier, versioner, kontroll varje natt.
- [ ] "Vad ska man kunna?": fasta sidor per ämne och årskurs, ärliga om att läroplanen anger innehåll per stadium.
- [ ] Fråga Kotten: svar med ordagranna citat ur läroplanen, som slutar i appar och blad.
- [ ] Nya läroplaner 2028: spara remissförslagen (tas bort från Skolverkets webb efter 2027-01-20), "Vad ändras 2028?".
- [ ] Långsiktigt: papper som svarar – `docs/papper-som-svarar.md`.
