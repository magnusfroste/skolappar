// "Så bygger du en skolapp": the one guide that parents read on the site (/bygg) and agents read
// over MCP (get_guide), as /guide.md and from llms.txt. Edit it here and nowhere else.

/** What a card image should look like; also used in the MCP tools that set an image. */
export const IMAGE_HINT =
  'Bild som visas på app-korten: ett ögonblick inifrån själva spelet, inzoomat på spelytan – till exempel roboten vid äpplet, ' +
  'pianotangenterna eller hjulet som snurrar. Liggande 4:3, minst 1200×900 px, motivet centrerat. ' +
  'INTE startsidan, INTE en ▶ Spela-skärm, ingen meny eller navigationsrad, ingen webbläsarram och ingen text som blir oläslig på kortet. ' +
  'Lägg INTE in appens namn, årskurs eller kategori i bilden. Rita ingen ram eller bakgrund runt bilden: kortet lägger själv en ram i ämnets färg. ' +
  'Utelämnas bilden får kortet ämnets färg och symbol.';

export const GUIDE_TITLE = 'Så bygger du en skolapp';
export const GUIDE_INTRO =
  'En skolapp är en liten webbapp som tränar en sak och som ett barn kan börja använda direkt, utan konto och utan hjälp. ' +
  'Den här guiden är till för dig som bygger – själv, med ditt barn eller med en AI-agent. Följer appen guiden fungerar den ' +
  'för barnen som spelar, och den blir godkänd på skolappar.org.';

/** Sections in reading order. `id` is what get_guide takes; `body` is Markdown without a heading. */
export const GUIDE_SECTIONS = [
  {
    id: 'ide',
    title: 'Idén: en sak per app',
    body: `- Välj **ett** tydligt mål, till exempel "öva tiokamrater" eller "känna igen klockslag". En app som gör en sak bra slår en som gör fem saker halvbra.
- Bestäm **ämne och årskurs** innan du bygger. Det styr språk, svårighet och hur mycket text som får finnas.
- Utgå gärna från barnets egen idé. Saknas en idé finns en lista på skolappar.org/ideer (verktyget \`list_ideas\`) med vad lärare och föräldrar önskar sig.
- Se efter i katalogen (\`list_apps\`) om något liknande redan finns, och gör då något eget av det.`,
  },
  {
    id: 'enheter',
    title: 'Enheter: iPad först',
    body: `- De flesta barn spelar på **iPad**. Appen ska fungera där först, både liggande och stående.
- Den ska också fungera på **dator** med mus och tangentbord, och helst på **mobil** om innehållet får plats.
- Låt spelytan fylla skärmen och skala med den. Inga fasta bredder i pixlar, ingen sidledes rullning.
- Allt viktigt ska synas utan att rulla: uppgiften, svarsalternativen och knappen för nästa steg.`,
  },
  {
    id: 'touch',
    title: 'Touch',
    body: `- Tryckytor minst **44 × 44 px**, gärna större för de yngsta, med luft emellan.
- Bygg inget på hover, högerklick eller dubbelklick – det finns inte på en platta.
- Stäng av zoom vid dubbeltryck och dra-för-att-ladda-om på spelytan: \`touch-action: manipulation\` och \`overscroll-behavior: none\`.
- Håll innehållet innanför säkra kanter: \`viewport-fit=cover\` och \`env(safe-area-inset-*)\`.
- Dra-och-släpp ska gå med fingret (pointer events), inte bara med mus. Markera inte text av misstag: \`user-select: none\` på spelytan.
- Ljud startar först efter att barnet tryckt på något. Ha en tydlig knapp för ljud av och på.
- **Kotten, Skolappars hemknapp:** när appen spelas på skolappar.org flyter Kotten ovanpå den – en halvgenomskinlig rund knapp som leder hem till katalogen, innanför skärmens säkra kanter (kamera, notch, hemlinje). Den sitter **uppe till vänster**, utanför tummarnas räckvidd. **De 80 × 80 px närmast hörnet (innanför de säkra kanterna) ska vara helt tomma** på varje skärm och i varje storlek – ingen rubrik, logga, text, bild, ikon, poäng, förloppsstapel eller knapp, bara bakgrund. Allt där hamnar under Kotten. Enklast är att ge överraden plats: \`padding-left: calc(88px + env(safe-area-inset-left))\` på raden högst upp, eller låt innehållet börja 80 px ner. Hörnet går inte att byta – alla appar har hemknappen uppe till vänster, så lägg appens egen tillbaka-knapp, meny och namn någon annanstans. Barnet kan dra Kotten till en annan plats.`,
  },
  {
    id: 'barnet',
    title: 'Barnet: tryggt och utan konto',
    body: `- **Ingen inloggning**, inget konto, ingen e-postadress. Appen startar direkt.
- **Ingen reklam, inga köp** och inga länkar som leder ut ur appen.
- **Samla inte in något** om barnet: inget namn som skickas iväg, ingen spårning, inga analysskript från tredje part.
- Spara framsteg **bara på den egna enheten** (\`localStorage\`). Ett smeknamn som stannar på enheten går bra.
- Ingen chatt och inget innehåll från andra användare.
- Använder appen AI ska nyckeln ligga på en server, aldrig i koden som skickas till webbläsaren, och barnets svar ska inte sparas. En app med egen server på Shipholm får AI utan egen nyckel: verktyget \`enable_ai\` (skill shipholm-ai) ger appen \`OPENAI_API_KEY\`, \`OPENAI_BASE_URL\` och \`OPENAI_MODEL\`, och det räknas av förälderns dagliga Ship credits. Skriv i appen att barnet pratar med en AI, låt AI:n aldrig fråga efter namn eller annat om barnet, och visa ett vänligt besked när dagens AI är slut (svaret 402).
- **Ett undantag: läsappar** får låta barnet läsa högt och kontrollera läsningen med Shipholms taligenkänning (se avsnittet om fria bilder, ljud och typsnitt). Den körs i Sverige, sparar varken ljud eller text och svarar bara vilka ord som hördes. Appen ska säga det där barnet spelar in, och gå att använda utan att spela in.`,
  },
  {
    id: 'pedagogik',
    title: 'Pedagogik',
    body: `- **Direkt återkoppling**: barnet ser genast om svaret var rätt, och vid fel vad det rätta är eller en ledtråd.
- **Få försöka igen** utan straff. Inget ska kunna förloras för gott – inga liv som tar slut, ingen nedräkning som stressar de yngsta.
- **Stigande svårighet**: börja lätt, öka i små steg, och gå tillbaka ett steg när det blir för svårt.
- **Korta omgångar**, fem till tio uppgifter, med ett tydligt slut och en belöning (stjärnor, en animation, ett ljud).
- Slumpa uppgifterna så att appen tål att spelas många gånger.
- **Uppläst text** för dem som inte läser än (förskoleklass till årskurs 2): en högtalarknapp vid varje instruktion, med inspelade repliker (se avsnittet resurser) – inte webbläsarens talsyntes.
- Visa framsteg på ett sätt barnet förstår: en stapel som fylls, en samling som växer.

**Lär av de ledande lärapparna.** Ta deras metoder – inte namn, utseende, figurer eller innehåll:

- **Utforska en levande modell** (som PhET och GeoGebra): ett reglage eller en dragning ändrar något och resultatet syns direkt – en graf, en våg, en karta, en simulering. Modellen kommer *före* frågan: låt eleven prova fritt och fråga sedan "vad händer om …?" – och be eleven **gissa först**.
- **En idé i taget** (som Brilliant): en uppgift som gör idén nödvändig, sedan regeln på en rad. Svårigheten stiger i små steg och de sista uppgifterna kombinerar det eleven lärt sig.
- **Exempel, ledtråd, själv** (som Khan Academy): ett genomräknat exempel, sedan ett försök med ledtråd, sedan på egen hand. Ett fel svar får en förklaring av *just det misstaget* (den vanliga missuppfattningen), inte bara det rätta svaret. En station är klar när eleven klarar den flera gånger i rad, och det syns.
- **Korta pass och repetition** (som Duolingo och Quizlet): tre till fem minuter per station, svar direkt, och **det eleven missade kommer tillbaka** senare i omgången. Framsteg syns – utan konto, utan straff och utan knep som håller kvar.
- **Går att visa för klassen** (som Kahoot): stor, läsbar text och en layout som fungerar på en projektor (1024×768). Där ämnet har värderingar – historia, etik, rättigheter, klimat – en fråga att prata om: "Vad tycker du – och varför?"
- **Historia och SO**: riktiga källor (korta citat, årtal, kartor), kedjor från orsak till följd, olika perspektiv (vem såg det hur?) och källkritik. Fakta ska stämma – utelämna det du är osäker på.
- **"Det här kan du nu"**: varje station slutar med en mening om vad eleven har lärt sig, kopplad till punkten i läroplanen.

Exempel på skolappar.org som är byggda så här: Evolutionen (gissa först, var själv fågeln i naturligt urval), Ekvationsvågen (en våg i balans), Klimatkollen (växthuseffekten med ett reglage) och Världskrigen (källkritik och tidslinjer).`,
  },
  {
    id: 'laroplan',
    title: 'Läroplanen (Lgr22)',
    body: `- Läroplanen för grundskolan, Lgr22, är offentlig. Varje ämne har ett **centralt innehåll** per stadium: årskurs 1–3, 4–6 och 7–9.
- Skolappar har det centrala innehållet som sökbar data från Skolverket: \`get_curriculum\` över MCP. Sök på ämne och stadium, eller på ett ord som "bråk" eller "klockan".
- **Välj en till tre punkter innan du bygger** och håll appen till dem. En app som tränar en punkt bra är mer värd än en som nuddar tio.
- Ange punkternas id som \`curriculum_ids\` när du skickar in. Då står det på appens sida vad den tränar, och lärare och föräldrar hittar den genom läroplanen.
- Skriv också i den långa beskrivningen hur appen tränar just det.
- Skolappars årsgrupper är förskola, FK–2, 3–6 och 7–9. Läroplanens stadier är 1–3, 4–6 och 7–9: en app för FK–2 hör till stadiet 1–3, en app för 3–6 oftast till 4–6. Förskolan har en egen läroplan och inget centralt innehåll att koppla till.`,
  },
  {
    id: 'sprak',
    title: 'Språk',
    body: `- **Svenska**, med riktiga å, ä och ö i all text. Sätt \`<html lang="sv">\`.
- Korta meningar och ord som åldern kan. Hellre en bild eller en symbol än en lång instruktion.
- Tilltala barnet med "du". Uppmuntra utan att överdriva; "Nästan! Prova igen" fungerar bättre än "Fel".
- Tal, datum och enheter skrivs på svenskt vis: decimalkomma, 24-timmarsklocka, kronor.`,
  },
  {
    id: 'tillganglighet',
    title: 'Tillgänglighet',
    body: `- God **kontrast** mellan text och bakgrund, och text som är minst 18 px i spelytan.
- Appen ska gå att använda **utan ljud**, och rätt eller fel ska inte bara visas med färg – lägg till en symbol eller en text.
- Inget som blinkar snabbt. Respektera \`prefers-reduced-motion\`.
- Tydliga, lättlästa typsnitt. Undvik text i versaler och text ovanpå bilder.
- Knappar ska ha namn (\`aria-label\`) så att uppläsning fungerar.`,
  },
  {
    id: 'utseende',
    title: 'Utseende och Kotten',
    body: `Apparna på skolappar.org ska kännas som en familj – utan att se likadana ut. Barnet ska känna igen sig när det går från en app till nästa.

**Det gemensamma**
- **Lugn, ljus bakgrund** (krämvit eller en mild pastell), **vita kort med rundade hörn** och mjuka skuggor. En egen accentfärg per app för huvudknappen.
- **Stora, rundade knappar** (minst 48 px, gärna mer för de yngsta) och **systemets typsnitt** (\`system-ui\`) eller ett lättläst som Nunito eller Atkinson Hyperlegible. Fet rubrik, kort text.
- **Uppe till höger:** stjärnor eller poäng och ljudknappen. **Uppe till vänster:** inget – där sitter Kotten (avsnittet \`touch\`).
- **Återkoppling direkt:** grön ton och en kort förklaring vid rätt ("Rätt! 3/4 = 75 %"), en vänlig rad vid fel ("Nästan – prova igen"). Aldrig bara ett rött kryss.
- **Stanna vid det rätta svaret:** när barnet har byggt, ritat, dragit eller ställt in något (ett experiment, en konstruktion, en bild) står resultatet kvar på skärmen med "Rätt!" och förklaringen bredvid – så att barnet hinner se och tänka på varför det blev rätt. Barnet går vidare själv med en knapp ("Nästa"); ingen automatisk fortsättning och ingen ruta som täcker det barnet gjort. Räkna ett svar som klart först när barnet har släppt det det drog i, inte när något råkar passera målet mitt i en rörelse. Vid snabba frågor med ett tryck går det bra att gå vidare av sig själv – men inte förrän berömmet är uppläst.
- **Låt repliken tala klart:** en inspelad replik som inte är ett svar på ett tryck (en nivås intro, nästa fråga, slutrepliken) väntar tills den som spelas är klar – en kö, inte ett avbrott. Bara det barnet just gjorde får avbryta. Annars klipps berömmet av när nästa fråga börjar.
- **En omgång slutar med ett resultat:** stjärnor, "X av Y rätt" och knapparna Spela igen och Tillbaka.
- **Lagom spel:** stjärnor, "🔥 3 i rad", en egen rekordtid att slå, en samling som växer. Ingen topplista mot andra barn, inga köp, inga belöningar som låses upp med pengar.
- **Ett quiz eller en utmaning på slutet** passar nästan alla appar: först utforska, sedan visa vad man kan.
- **Det som ritas ska kännas igen.** Enkel grafik i block och platta former är bra – men varje sak ska se ut som det den heter i appen. Ge den det som gör den igenkännlig: formen, den typiska färgen och en eller två detaljer (borsten på tandborsten, handtaget på hinken, hjulen på bussen). Stämmer inte bilden med ordet barnet hör eller läser – en "tandborste" som ser ut som en tand – lär sig barnet fel. Titta på varje sak med barnets ögon: ser en femåring direkt vad det är?

**Kotten efter ålder** – Kotten är Skolappars figur, en glad brun kotte med stora gröna ögon:
- **Förskola – åk 3:** Kotten får gärna vara med som figur – visar vägen, hejar och läser upp (rösten \`omni\`, avsnittet \`resurser\`). Flera appar heter "Kotten och …". Rita Kotten så att den känns igen: en brun kotte med fjäll, stora gröna ögon, rosa kinder och små armar.
- **Åk 4–6:** Kotten tonas ned. En liten Kotten som jublar vid resultatet räcker – eller ingen alls.
- **Åk 7–9:** ingen Kotten-figur. Vuxnare ton, lugnare färger, och mer text, siffror och formler går bra.
- Oavsett ålder är Kotten alltid **hemknappen** uppe till vänster när appen spelas på skolappar.org.
- **Kotten som bild:** rita inte en egen. \`get_kotten\` ger samma Kotten som på skolappar.org som SVG i åtta humör – vinkar, väntar, tittar noga, nöjd, jublar, gillar, försök igen och sover – på skolappar.org/kotten/<humör>.svg. Ladda ner filen till appen och visa den med \`<img>\`.

Exempel på hela upplägget (stationer, stjärnor, quiz): Vågjakten och pH-labbet (åk 7–9), Bråkpizzan och Färghjulet (åk 4–6), och apparna "Kotten och …" för de yngsta.`,
  },
  {
    id: 'startskarm',
    title: 'Startskärmen: för barnet och för den vuxna',
    body: `Appen börjar alltid på en startskärm – aldrig direkt i spelet. Det extra trycket gör inget, och alla appar på skolappar.org börjar likadant. Skärmen har två läsare: barnet, som vill spela, och den vuxna, som vill veta vad appen tränar. Du som skapar appen skriver båda delarna – Skolappar granskar.

**Uppifrån och ner**
1. **Namnet** och **en mening** på barnets språk om vad man gör.
2. **Spela** – eller stationerna för åk 4–9.
3. **En rad** med årskurs, ämne och tid: "Åk 7–9, biologi. En runda tar ungefär fem minuter."
4. **"För dig som är vuxen"** längst ner, **hopfälld** som standard (\`<details>\` med \`<summary>För dig som är vuxen</summary>\`) så att skärmen är lugn för barnet. För åk 7–9 får den gärna vara utfälld.
5. **Versionen** under rutan, synlig även när den är hopfälld: "Version 2 · uppdaterad 2026-12-02" (avsnittet \`teknik\`).

**I rutan, alltid i den här ordningen**
- **Lgr22:** koden och citatet ur det centrala innehållet, till exempel BI.7-9.1.2 "Några gentekniska metoder samt möjligheter, risker och etiska frågor kopplade till genteknik." (\`get_curriculum\`).
- **Vad appen tränar:** två till fyra meningar – nivåerna och vad varje nivå övar.
- **Hur den fungerar:** fungerar med ljudet avstängt? Vad händer vid fel svar?
- **Källor** för fakta som inte är allmänt kända.
- **Credits:** röster, bilder och typsnitt med den licens som kräver att de nämns (till exempel rösten omni). De står här – inte på startskärmen, där de stör barnet.
- **"Inga konton, ingen reklam, inga uppgifter om barn."**
- **Versionen** igen som sista rad.

Exempel: Gentekniken (gentekniken.skolappar.org). Båda startmallarna har upplägget färdigt – fyll i texten. \`check_app\` säger till om rutan eller versionen saknas.`,
  },
  {
    id: 'teknik',
    title: 'Teknik',
    body: `- En **egen adress med https** som fungerar när man öppnar den direkt – inte en förhandsvisning som kräver inloggning hos byggverktyget.
- **Laddar snabbt**: första skärmen inom ett par sekunder på en vanlig platta. Komprimera bilder och ljud, ladda inte ner mer än spelet behöver.
- **En statisk app räcker** nästan alltid: HTML, CSS och JavaScript utan server och utan databas.
- Sidan har en \`<title>\` med appens namn, en ikon och \`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\`.
- Gärna ett webbmanifest med ikon, så att appen går att lägga på hemskärmen.
- Tål dålig uppkoppling: när appen väl är laddad ska den inte behöva nätet för att fungera.
- Publicerar du appen på Shipholm (verktyget publish_site) blir den installerbar och fungerar utan nät av sig själv: Shipholm lägger till det som behövs. Ge den en \`<title>\` och en ikon (\`icon-512.png\`, \`apple-touch-icon.png\` eller \`favicon.svg\`).
- Typsnitt, bilder och ljud ska vara dina egna eller fria att använda (se avsnittet om fria bilder, ljud och typsnitt). Lägg dem i appen i stället för att hämta dem från andra webbplatser.
- **Version och datum på varje app.** Startskärmen (avsnittet \`startskarm\`) visar diskret längst ner vilken version barnet har framför sig, till exempel "Version 2 · uppdaterad 2026-12-02", och sidans \`<head>\` säger samma sak: \`<meta name="skolappar:version" content="2">\` och \`<meta name="skolappar:updated" content="2026-12-02">\`. Höj numret och datumet vid varje ändring som går ut – då ser föräldern, läraren och granskaren direkt om det är den nya versionen, och \`check_app\` läser raderna. Ha dem på ett ställe i koden så att de ändras tillsammans.
- Prova på en riktig iPad eller i webbläsarens enhetsläge (1024 × 768 och 768 × 1024) innan du skickar in.`,
  },
  {
    id: 'hittas',
    title: 'Så hittas appen: sök och delning',
    body: `En förälder som delar appen i en chatt och en sökmotor som läser den ser samma sak: sidans \`<head>\`, inte spelet. Några rader där gör att appen syns med namn, en mening och en bild – och hittas av den som söker på det den tränar.

- \`<meta name="description" content="…">\`: appens korta beskrivning, en eller två meningar.
- \`<link rel="canonical" href="https://<namn>.skolappar.org/">\`: **hela adressen** du vill synas med. Appen nås ofta på flera adresser (\`<namn>.shipholm.dev\` och, när den är godkänd, \`<namn>.skolappar.org\`); utan canonical gissar sökmotorn och delar upp appen på dem. Byt till skolappar.org-adressen när appen har fått den och publicera igen.
- \`<meta property="og:title">\`, \`og:description\`, \`og:url\` (samma som canonical) och \`og:image\` med en bild på 1200 × 630 px – **som hel adress**, \`https://…/og.png\`. En relativ adress (\`og.png\`) läser varken chattar, sociala medier eller sökmotorer.
- **En liten länk till appens sida i katalogen**, när appen är godkänd: "Mer om appen på Skolappar" (eller bara "Skolappar") med adressen ur \`app_status\` (\`page\`), till exempel \`https://www.skolappar.org/app/klockjakten\`. Har appen rutan "För dig som är vuxen" hör länken hemma där. Annars: en liten, diskret länk i ett hörn bredvid Lgr22-länken eller versionsraden, nere till vänster eller höger – aldrig i Kottens hörn uppe till vänster och aldrig över något barnet trycker på. Den ska gå till appens egen sida: en länk till bara skolappar.org räknas inte. Den vuxna hittar fler appar och lärarens verktyg, och sökmotorn ser vilken katalog appen hör till. Den räknas inte som en länk ut ur appen.

\`check_app\` säger till om någon av dem saknas. Båda startmallarna har raderna – byt adresserna och texten.`,
  },
  {
    id: 'natet',
    title: 'Internet',
    body: `Appar räknar med internet, som allt annat på webben. Några saker går över nätet varje gång de används – AI, uppläsning av text barnet själv skrivit och taligenkänning – och för dem gäller bara:

- **Ett vänligt besked när det inte svarar.** Ingen uppkoppling, eller "slut för i dag" (HTTP 429, för AI 402): visa en rad som "Uppläsningen fungerar inte just nu", och låt resten av appen fortsätta.

**Katalogen märker appen själv.** Kontrollen (\`check_app\`) läser appens kod och ser när den anropar AI (\`api.shipholm.com/ai/\`, OpenAI, Gemini …), uppläsning (\`api.shipholm.com/speak\`, ElevenLabs …) eller taligenkänning (\`api.shipholm.com/listen\`). Då visar kortet "Använder internet för AI och uppläsning". Ingen behöver fylla i något: märkningen följer koden och uppdateras när appen kontrolleras igen. Kontrollens svar (\`needs_internet\`) säger vad katalogen kommer att visa.`,
  },
  {
    id: 'startmall',
    title: 'Startmallen',
    body: `Två startmallar – små färdiga appar där det svåra redan är löst: touch för iPad, ljud av och på, sparning på enheten, ikon, webbmanifest, kodsnutten och Kottens hörn fritt. Ren HTML, CSS och JavaScript utan byggsteg.
- **Grund (förskola – åk 3):** omgångar med återkoppling och ledtråd, stigande svårighet, uppläsning med inspelade repliker och belöning. Prova på skolappar.org/starter/, hämta med \`get_starter\`. Innehållet ligger i \`tasks.js\`, motorn i \`app.js\`.
- **Stationer (åk 4 – 9):** stationer att utforska, stjärnor, en utmaning mot klockan och ett quiz med förklaringar på slutet – samma upplägg som Vågjakten, pH-labbet, Bråkpizzan och Färghjulet. Prova på skolappar.org/starter/stationer/, hämta med \`get_starter\` och \`variant: "stationer"\`. Innehållet ligger i \`app.js\`, motorn i \`core.js\`.
- Byt innehållet och låt motorn vara.
- Mallen är fri att använda och ändra. Du behöver den inte – men det den gör ska din app också göra.`,
  },
  {
    id: 'kodsnutten',
    title: 'Kodsnutten: se hur appen används',
    body: `Lägg in en rad i appens \`<head>\`, så får du veta hur appen används – utan att något om barnet lämnar enheten:

\`\`\`html
<script src="https://www.skolappar.org/kotten.js" defer></script>
\`\`\`

- Den räknar själv att appen startas och hur länge den spelas.
- Berätta resten när det händer:
  - \`skolappar.event('round_start')\` – en omgång börjar
  - \`skolappar.event('round_done', 80)\` – en omgång är klar; värdet är resultatet i procent
  - \`skolappar.event('level', 2)\` – barnet når en nivå (1–50). Då ser du hur långt barnen kommer och på vilken nivå de slutar.
  - \`skolappar.event('hint')\` – en ledtråd eller ett nytt försök behövdes
  - \`skolappar.event('sound_off')\` – ljudet stängdes av
- \`app_stats\` visar siffrorna under \`in_app\` för de senaste 30 dagarna: starter, minuter per besök, andel avslutade omgångar, medelresultat och, per nivå, hur många som nådde den och hur många som slutade där.
- **Integritet:** inga cookies, ingen lagring på enheten, inga id:n. Skolappar sparar inte IP-adressen, bara antal och summor per app och dag. Appen känns igen på sin adress, så bara appar i katalogen räknas.
- **Klassläget på köpet:** en lärare kan starta en lektion med din app. Eleverna öppnar den med \`?klass=KOD\` i adressen, och kodsnutten skickar då samma händelser med lektionens kod – läraren ser klassens omgångar, medelresultat och ledtrådar live, aldrig ett enskilt barn. Appen behöver inte göra något mer än att berätta om omgångar och ledtrådar som ovan; utan \`skolappar.event('round_done', …)\` går appen inte att välja i klassläget. Koden är lärarens, inte barnets, och sparas inte på enheten. Behåll \`?klass=\` i adressen om appen byter sida.
- Appen fungerar som vanligt om skriptet inte laddas. Anropa \`skolappar.event\` med \`window.skolappar?.event(...)\`, så går ingenting sönder.
- Startmallen har kodsnutten redan.`,
  },
  {
    id: 'resurser',
    title: 'Fria bilder, ljud och typsnitt',
    body: `Använd bara material som du gjort själv eller som får användas fritt, och lägg filerna i appen i stället för att länka till dem. Licenser ändras: läs vad som står hos källan innan du använder något, och spara var du tog det.

**Bilder och symboler**
- **Bildstöd för alla** (bildstod.skolappar.org, Skolappars systersajt): ett fritt bibliotek med över tusen färdiga bilder i en och samma stil, var och en med ordet inläst med rösten omni. Behöver appen en bild av en tandborste, en känsla eller en handling? Sök först där: MCP-verktyget \`find_symbol\` på \`https://bildstod.skolappar.org/mcp\` (eller \`GET https://bildstod.skolappar.org/api/sok?q=tandborste\`) ger adressen till bilden (SVG), ljudet (mp3) och licensen. Ladda ner filerna till appen. Bilderna är CC0; ljudet är CC BY-NC – skriv \`attribution\` ur svaret under "För dig som är vuxen". Finns ordet inte, rita det med draw nedan – det ena utesluter inte det andra.
- **Illustrationer från Shipholm**: verktyget draw på Shipholms MCP (skill shipholm-draw) ritar en bild som SVG i en och samma bilderboksstil – mjuka former, få färger, tjock mörk kontur, ingen text och inget läskigt – så att alla bilder i appen hör ihop. Beskriv bilden konkret ("tre röda äpplen i en korg"), ladda ner filen till appen (till exempel \`bilder/apple.svg\`) och titta på den innan du använder den; i ett räknespel ska antalet stämma. Kostar lite av kontots Ship credits; en bild som ritats förut är gratis. Kräver ett Shipholm-konto som verktyget speak nedan.
- **Emoji från systemet**: kräver inga filer och ingen licens, och barn känner igen dem.
- **Egen SVG**: enkla former ritade i koden. Skalar till alla skärmar och väger nästan ingenting.
- **OpenMoji** (openmoji.org): emoji som SVG, CC BY-SA 4.0 – ange källan.
- **Kenney** (kenney.nl): spelgrafik, figurer och gränssnitt, CC0 – fritt utan krav.
- **Lucide** (lucide.dev) och **Tabler Icons** (tabler.io/icons): ikoner med fri licens (ISC respektive MIT).
- **Wikimedia Commons** och **Openverse** (openverse.org): foton och illustrationer. Licensen står vid varje bild; välj CC0 eller CC BY och ange upphovspersonen.

**Ljud**
- **Gör ljuden i webbläsaren** med Web Audio, som startmallen: inga filer, ingen licens, fungerar utan nät.
- **Kenney** (kenney.nl): ljudeffekter för spel, CC0.
- **Freesound** (freesound.org): licensen står vid varje ljud. Välj CC0; undvik ljud märkta NC.
- Håll ljuden korta och lågmälda, och låt appen fungera med ljudet av.

**Typsnitt**
- **Systemets typsnitt** (\`system-ui\`) laddar inget och är lättläst.
- **Google Fonts** (fonts.google.com): de flesta har licensen OFL och får läggas i appen. Ladda ner filerna i stället för att länka, så skickas ingenting om barnet till Google. Lättlästa val: Atkinson Hyperlegible, Lexend, Andika, Nunito.

**Uppläsning på svenska**
- **Inspelade repliker** (bäst för det appen säger varje gång: frågor, instruktioner, beröm): Shipholm gör MP3-filer av text med en svensk röst, gratis och utan tokens – verktyget speak på Shipholms MCP, skill shipholm-voice. **Välj rösten \`omni\`**: den låter naturligast, för repliker och för sagor. Den kräver att appen krediterar rösten, kort och utan att störa: en liten rad på startskärmen, nere till höger eller bredvid versionsraden – \`Röst: OmniVoice · CC BY-NC\` – och hela raden som speak svarar med (\`attribution\`) ordagrant i rutan ”För dig som är vuxen” eller på lärarsidan (\`larare.html#rosten\`), dit den lilla raden gärna länkar. Inget av det får ligga i Kottens hörn eller täcka något. Rösten \`nst\` är enklare och kräver ingen rad. Ladda ner filerna till appen (till exempel \`ljud/fraga-3.mp3\`) och spela dem efter ett tryck; länka aldrig till adressen. Då låter det likadant på alla enheter och fungerar utan nät. Startmallen gör så och har sina repliker i \`ljud/lines.json\`. Verktyget kräver ett gratis Shipholm-konto: ligger appen inte på Shipholm, fråga föräldern om ni ska skaffa ett (\`publish_on_shipholm\` på Skolappars MCP visar hur – föräldern godkänner i webbläsaren). Säger föräldern nej: spela in replikerna själv, eller låt appen vara utan uppläsning.
- **Hela meningar, också de som byggs av data.** Säger appen \`fråga + ord\` – "Vilken ordklass är *katt*?" – ska varje sådan mening spelas in som en helhet, gjord av appens egna data (ordlistan, frågebanken) när appen byggs. Fragment som pusslas ihop låter fel, och spelar appen inte filen hörs ingenting.
- **Bevis på att det låter:** en fil som finns är inte en fil som spelas. Spela appen i webbläsaren och se att \`ljud/*.mp3\` hämtas, eller titta i \`app_stats\`: kodsnutten räknar själv hur mycket som spelades in (\`in_app.voice.share_recorded\`).
- **Text som inte går att veta i förväg** – en saga barnet skrivit, ett svar från appens AI – läses upp av samma svenska röst medan appen används: \`POST https://api.shipholm.com/speak\` med \`{"text": …, "voice": "omni"}\` ger tillbaka MP3, och inget sparas. Ingen nyckel och ingen egen server; bara appens egen adress på Shipholm får anropa den, högst 3 000 tecken per gång (skill shipholm-voice). Den går över nätet – se avsnittet natet.
- **Ingen webbläsartalsyntes** (\`speechSynthesis\`) – inte ens som reserv. Den låter olika på olika enheter, och en app som spelar MP3 *och* talsyntes låter dubbelt eller byter röst mitt i. Saknas en fil eller svarar inte tjänsten: visa texten och var tyst.
- Inga personuppgifter i replikerna – barnets namn eller svar ska aldrig skickas för att bli uppläst.
- Vill du ha en alldeles egen röst: spela in själv, gärna med barnet. Det är fritt, och roligare.

**Barnet läser högt (läsappar)**
- Shipholms taligenkänning lyssnar på när barnet läser en rad och svarar vilka ord som hördes: \`https://api.shipholm.com/listen.js\` (ladda ner filen till appen), \`ShipholmListen.start()\` efter ett tryck och \`rec.check(raden)\`. Gratis och utan nyckel, på svenska. Skill shipholm-listen.
- Den körs på en server i Sverige. Ljudet jämförs med raden och kastas direkt – varken ljud eller text sparas, och appen får aldrig veta vad som hördes, bara vilka ord som stämde.
- Det fungerar bara när appen ligger på Shipholm, på sin egen adress.
- Visa texten \`ShipholmListen.notice\` (eller samma sak med egna ord) där barnet spelar in, och ha alltid en väg vidare utan inspelning ("Jag har läst").
- "3" och "tre" räknas lika och ett extra ord på slutet struntar den i, men en fel ändelse ("matta" för "mattan") räknas som fel – det är just läsningen.

**Ord och innehåll**
- Läroplanen (Lgr22) på skolverket.se är offentlig.
- Ordlistor och uppgifter skriver du bäst själv efter årskursen. Hämtar du från Wiktionary gäller CC BY-SA.`,
  },
  {
    id: 'presentation',
    title: 'Presentation i katalogen',
    body: `- **Namn**: ett eller två ord som säger vad appen är, **högst 20 tecken** så att det får plats på kortet – till exempel "Klockjakten", "Bråkpizzan" eller "Satsskogen". En serie som "Kotten och …" eller "… med Kotten" får vara 24. **Ingen undertitel efter tankstreck**: "Satsskogen – hitta predikat, subjekt …" klipps av på kortet. Det som förklarar namnet hör hemma i den korta beskrivningen. \`submit_app\` säger till om namnet är för långt.
- **Kort beskrivning**: en eller två meningar om vad man övar på och hur.
- **Lång beskrivning** (valfri): hur appen fungerar, för vilken ålder, och vad i Lgr22 den tränar.
- **Kategorier**: exakt ett ämne, en årskurs och en typ, gärna även enhet. Utan dem syns appen inte i filtren.
- **Kortbild**: ${IMAGE_HINT.replace(/^Bild som visas på app-korten: /, '')}
- **Källkod** (valfri, rekommenderas): lägg appens kod i ett publikt repo (GitHub, GitLab, Codeberg …) med en öppen licens, gärna MIT (startmallen har en färdig \`LICENSE\` – skriv år och ditt förnamn i den), och skicka länken som \`source_url\` med \`submit_app\`. Appens sida visar då "Öppen källkod" – föräldrar och lärare kan se vad appen gör. **Ligger appen på Shipholm** behövs inget eget repo: be Shipholm erbjuda koden till Skolappar med \`offer_source(app, to="skolappar.org", display_name="<förnamn>")\` innan appen godkänns. När den godkänns hamnar koden i \`github.com/skolappar/<namn>\` (publik, under licensen du valde, med ditt förnamn som författare), och varje ny version du publicerar läggs till där. Lämnar appen katalogen arkiveras repot.
- Skaparen visas med **förnamn**. Skriv inte barnets fullständiga namn någonstans i appen eller beskrivningen.`,
  },
  {
    id: 'skicka-in',
    title: 'Skicka in appen',
    body: `**Var ska appen ligga?** Var som helst som ger en egen https-adress – men vårt förslag är **Shipholm**: en backend byggd för AI-agenter, gratis för små appar, drift i Europa och utvecklad i Stockholm. Där finns det en skolapp behöver – rösten omni, bilder i Skolappars stil, AI för appen och taligenkänning – och \`publish_on_shipholm\` ger stegen. Föräldern godkänner i webbläsaren, och ingen nyckel behöver kopieras. Appen får \`<namn>.shipholm.dev\` direkt och \`<namn>.skolappar.org\` när den har godkänts. Ligger appen redan någon annanstans går det lika bra: skicka in adressen.

**Som förälder:** fyll i formuläret på skolappar.org/tipsa med appens adress och din e-postadress.

**Som agent:** anslut till \`https://www.skolappar.org/mcp\` (MCP över HTTP, ingen nyckel) och gör så här:

1. \`check_app\` – kontrollera adressen mot guiden och rätta det som brister.
2. \`list_apps\` – se att appen inte redan finns.
3. \`submit_app\` – adress, namn, beskrivning, kategorierna med ord (\`subject: "matte"\`, \`age: "fk-2"\`, \`app_type: "spel"\`, gärna \`device\`; \`list_categories\` visar alla), punkterna i Lgr22 (\`curriculum_ids\`) samt förälderns förnamn och e-postadress, och \`accept_terms: true\` när föräldern har läst och godkänt villkoren (\`get_terms\`, /villkor). Ligger appen på Shipholm: hämta först ett intyg med Shipholms \`app_attestation\` och skicka med det som \`shipholm_attestation\` – då behövs inget bekräftelsemejl. Spara \`app_key\` ur svaret; den visas en gång. Osäker? Skicka först med \`dry_run: true\`: svaret säger vad som skulle hända och inget sparas.
4. \`set_my_app_image\` – sätt kortbilden: som SVG, från en adress eller som uppladdad fil. Utan bild får kortet ämnets färg och symbol.
5. Be föräldern klicka på länken i mejlet från Skolappar. Utan det publiceras appen inte.
6. \`app_status\` (alla dina appar på en gång: \`my_apps\`) – appar granskas en gång om dagen. Status \`needs_work\` betyder att appen är nästan där: granskaren skriver i \`reason\` vad som ska bli bättre (som när en app skickas tillbaka från en appbutik). Rätta det i appen, kör \`check_app\` och anropa \`update_my_app\` – även utan ändrade fält – så granskas den igen. Avslås appen står skälet där; rätta och uppdatera, så ställs den i kö igen.
7. \`app_stats\` – berätta för barnet hur många gånger appen har öppnats, och med kodsnutten hur långt barnen kommer i den. Samma siffror kommer som veckobrev till föräldern varje måndag.`,
  },
  {
    id: 'checklista',
    title: 'Checklista före inskick',
    body: `- Appen öppnas på sin https-adress utan inloggning.
- Den fungerar på iPad, liggande och stående, med bara fingret.
- Alla knappar är minst 44 px och inget kräver hover eller dubbelklick.
- Hörnet där Kotten sitter (alltid uppe till vänster) är helt tomt, 80 × 80 px: ingen text, bild eller knapp – mätt med kodsnutten i skillen skolappar-bygg på varje skärm.
- Sidan zoomar inte vid dubbeltryck och rullar inte i sidled.
- Ingen reklam, inga köp, inga länkar ut, ingen spårning.
- Inget om barnet lämnar enheten (utom läsning som kontrolleras av Shipholms taligenkänning, och appen säger det).
- Barnet får direkt återkoppling och kan alltid försöka igen.
- Svårigheten stiger i små steg och en omgång har ett tydligt slut.
- All text är på svenska med å, ä och ö, och passar åldern.
- Appen går att använda utan ljud och har en ljudknapp.
- Allt som läses upp är inspelat (rösten omni eller nst) – ingen \`speechSynthesis\` i koden.
- AI och uppläsning visar ett vänligt besked om de inte svarar.
- Sidan har titel, ikon och rätt viewport.
- Sidan har beskrivning, canonical och og:image med hela adresser (avsnittet \`hittas\`) – och, när appen är godkänd, en länk till sin sida i katalogen.
- Startskärmen följer avsnittet \`startskarm\`: namn, en mening, Spela, raden med årskurs och tid, "För dig som är vuxen" (hopfälld) med Lgr22, vad appen tränar, hur den fungerar, källor, credits och versionen.
- Startskärmen visar "Version N · uppdaterad ÅÅÅÅ-MM-DD", och \`skolappar:version\` och \`skolappar:updated\` står i \`<head>\` – höjda vid varje ändring.
- Varje sak som ritas känns igen av ett barn i den åldern och ser ut som det den heter i appen (avsnittet \`utseende\`).
- Utseendet följer avsnittet \`utseende\`: ljust och lugnt, stora knappar, ett resultat med stjärnor på slutet – och Kotten som figur bara för de yngsta.
- Namn, beskrivning, ämne, årskurs, typ och kortbild är klara.
- Appen är kopplad till en till tre punkter i Lgr22, och beskrivningen säger hur den tränar dem.`,
  },
];

const sectionMarkdown = (s) => `## ${s.title}\n\n${s.body}\n`;

/** The whole guide, or one section, as Markdown. Null for an unknown section. */
export function guideMarkdown(section) {
  if (section) {
    const s = GUIDE_SECTIONS.find((x) => x.id === section);
    return s ? sectionMarkdown(s) : null;
  }
  return `# ${GUIDE_TITLE}\n\n${GUIDE_INTRO}\n\n${GUIDE_SECTIONS.map(sectionMarkdown).join('\n')}`;
}

export const guideSectionIds = () => GUIDE_SECTIONS.map((s) => s.id);

/** What the page and the API return. */
export const guide = () => ({
  title: GUIDE_TITLE,
  intro: GUIDE_INTRO,
  sections: GUIDE_SECTIONS.map(({ id, title, body }) => ({ id, title, body })),
});
