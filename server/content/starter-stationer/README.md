# Startmall med stationer (åk 4–9)

En skolapp med **stationer**, **stjärnor** och ett **quiz på slutet** – samma upplägg som Vågjakten, pH-labbet, Bråkpizzan och Färghjulet på skolappar.org. Ren HTML, CSS och JavaScript utan byggsteg. Exemplet handlar om solsystemet; byt innehållet.

## Filerna
1. **`app.js` – innehållet. Byt det här.** Stationerna, deras frågor och quizets frågebank (`BANK`: fråga, rätt svar, tre fel, förklaring).
2. **`index.html` – skärmarna.** En knapp per station på startsidan (`data-go="<id>"`, stjärnorna i `star-<id>`) och en `<section class="screen" id="<id>">` per station.
3. **`core.js` – motorn. Låt den vara.** Stationer, stjärnor som sparas på enheten, ljud som görs i webbläsaren, `choices` (svarsknappar där rätt svar står först), `feedback` (grönt med förklaring, eller en vänlig rad vid fel), `finish` (resultat med stjärnor, Spela igen och Stationer) och quizet.
4. **`style.css` – utseendet.** De fyra färgerna längst ner (`--bg`, `--ink`, `--brand`, `--accent`) är appens egna.

## En ny station
- En knapp på startsidan: `<button class="station" data-go="labb" …><i id="star-labb"></i></button>`.
- En skärm: `<section class="screen" id="labb" hidden>…</section>`.
- I `app.js`: `{ id: 'labb', max: 5, start: startLabb }` i `game({ stations })`, och en funktion `startLabb()` som slutar med `finish('labb', rätt, max, elementet, 'text')`.
- Stoppa timers och ljud i `G.cleanups.push(() => …)` – det körs när barnet lämnar stationen.

## Det som redan stämmer med guiden
- Uppe till vänster är tomt (Kottens hörn): raden högst upp börjar 88 px in.
- Kodsnutten `kotten.js` finns i `<head>`, och `core.js` rapporterar `round_start`, `round_done`, `level` och `hint`.
- Hittas och delas (guidens avsnitt `hittas`): `index.html` har beskrivning, canonical och `og:`-taggar med `og.png` (1200 × 630 px). Skriv hela adresser – den appen listas med – och gör en egen `og.png`. När appen är godkänd länkar rutan "För dig som är vuxen" till dess sida i katalogen (`page` ur `app_status`).
- Ingen talsyntes. Behöver appen en röst: inspelade repliker med Shipholms `speak` (rösten `omni`).
- Kotten som figur är för de yngsta. För åk 4–6 kan en liten Kotten jubla vid resultatet: ladda ner `https://www.skolappar.org/kotten/jublar.svg` till appen (`get_kotten` över MCP). För åk 7–9: ingen figur.

Prova mallen på https://www.skolappar.org/starter/stationer/. Fri att använda och ändra.

`LICENSE` är en MIT-licens för din app: skriv året och ditt förnamn (eller appens namn) på andra raden.
Den gäller din kod; Kottens bilder och inspelade röster har sina egna villkor, som filen säger. Med den i
ett publikt repo är appen öppen källkod (`source_url` i `submit_app`).
