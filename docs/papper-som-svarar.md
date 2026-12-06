# Papper som svarar – en långsiktig riktning

Ägarens idé, nedskriven 2026-12-06 efter att Bladverket gått live. Det här är en riktning, inte ett
beslut. Den blir aktuell när Skolappar används av lärare i skolan.

## Idén

Varje elev arbetar på papper i sin egen takt. När ett blad är klart läggs det under en kamera
(en telefon). Kameran läser svaren, ser vad som var rätt och fel, och nästa blad skrivs ut direkt:
mer stöd, samma nivå eller en utmaning. Läraren blir en coach som hjälper eleven med bladen i
stället för att rätta. Den som behöver mer utmaning får det utan att vänta, och den som behöver
mer stöd får det utan att pekas ut.

Ägaren har talat löst med en skrivartillverkare som vill få ut skrivare i klassrum.

## Det som redan finns

- **Varje blad har en adress** med mall, nivå och frö (`/bladverket/<mall>?ak=…&niva=…&s=…`). Koden
  vet exakt vilka uppgifter som står på pappret och vad som är rätt svar.
- **Facit vet vad ett fel betyder.** "Vem har rätt?" och facitraderna bygger på kända
  missuppfattningar per område.
- **Tre nivåer per mall**, exit-lappen som en liten diagnos och hemlig kod som självrättning.
- **Klassläget** visar klassens summor utan personuppgifter.
- **QR-koden "Fortsätt i appen"** kopplar pappret till en app.

## Så kan kedjan se ut

1. Bladet får en QR-kod med sin egen adress.
2. Telefonen läser QR-koden och vet då vad som ska stå i varje svarsruta. Den behöver bara läsa
   några handskrivna siffror i kända rutor, inte tolka en hel sida.
3. Kod – inte en språkmodell – avgör vad som var rätt och fel och väljer nästa blad.
4. Nästa blad skrivs ut.

## Vägen dit, i små steg

1. **Läraren fotar.** QR-kod på bladet. Telefonen visar rätt och fel och föreslår nästa blad.
   Ingen automatisk utskrift, inget sparas.
2. **Eleven skannar själv** och nästa blad skrivs ut.
3. **Skrivare i klassrummet** tillsammans med en partner.

Före steg 1 behövs **häften** (ett arbetsområde som en följd av blad) och en **terminsplan**
(läroplanens rader fördelade över årskurs och termin), så att "nästa blad" har en plan att följa.

## Öppna frågor

- **Regler.** I dag sparar Skolappar ingenting om någon elev. Ett system som bedömer elevers
  lärande och styr nästa uppgift räknas som högrisk i EU:s AI-förordning (bilaga III, utbildning).
  Går det att göra utan att spara något – bilden tolkas i telefonen, inget namn, nästa blad är bara
  ett svar på det förra, och läraren är den som bedömer? Det måste utredas juridiskt innan något
  byggs för elever.
- **Handstil.** Läsningen av sjuåringars siffror måste vara nästan felfri, annars får eleven fel
  blad och läraren slutar lita på verktyget. En ruta per siffra och "osäker – fråga läraren" vid
  tvekan.
- **Ekonomi.** Tryckta böcker är billigare per sida än utskrifter. Vinsten ligger i att varje elev
  får rätt nivå. Det måste visas i riktiga klasser innan en kommun eller en partner satsar.
- **Läromedel eller lärverktyg.** Enligt skollagen (från 1 juli 2024) är ett läromedel utgivet av
  någon med professionell utgivning. Bladen är i dag lärverktyg. Att ersätta en bok kräver
  progression över ett läsår och utprövning i klassrum.
- **Nya läroplaner 2028.** Tioårig grundskola och nya kursplaner från hösten 2028. Allt kopplas
  till läroplanen med id och version, så att texten kan bytas.

## Vad som inte får ändras på vägen

Gratis, ingen reklam, inga konton för elever, inga elevuppgifter. Alla tal och facit räknas av kod.
