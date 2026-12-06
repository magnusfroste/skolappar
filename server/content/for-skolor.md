---
title: För skolor
description: För rektor, IT och dataskyddsombud: gratis, utan reklam, köp och konton, inga elevuppgifter. Vad som sparas, var det körs, hur apparna granskas.
updated: 2026-12-05
---
# Skolappar för skolor

Den här sidan är till för rektorer, IT-avdelningar och dataskyddsombud. Den säger vad Skolappar sparar, var det körs och hur apparna granskas. Skicka den vidare, eller skriv ut den.

> **Kort**
>
> - **Gratis.** Det kostar ingenting, varken för skolan eller för eleven.
> - **Ingen reklam och inga köp.** Det är ett krav för varje app i katalogen.
> - **Inga konton.** Eleverna loggar inte in på skolappar.org, och apparna ska fungera utan inloggning.
> - **Inga elevuppgifter.** Skolappar sparar inget om enskilda elever. Vi räknar bara hur mycket varje app används, per dag.

## Vad Skolappar sparar

När en elev spelar en app:

- **Antal per app och dag.** Många appar har vår kodsnutt (kotten.js). Den berättar bara vad som hände: att appen startade, att en omgång började eller blev klar (med resultatet i procent), vilken nivå eleven nådde, att en ledtråd behövdes, att ljudet stängdes av, att appen läste upp något och hur länge appen spelades. Vi lägger ihop det till antal och summor per app, dag och händelse. Inget av det går att koppla till en elev.
- **Inga cookies, ingen lagring, inga id:n.** Kodsnutten sätter inga cookies, sparar inget i webbläsaren och skickar ingen identitet och inget som eleven har skrivit.
- **IP-adressen sparas inte.** Servern använder den bara i minnet, en kort stund, för att begränsa hur många anrop som kan komma från samma adress.
- **Öppningar.** När någon öppnar en app från katalogen sparas vilken app och när – inget om vem.

På elevens enhet:

- **Apparnas egna framsteg.** En app får spara framsteg, stjärnor och inställningar i webbläsaren på enheten (localStorage). Det stannar där och skickas inte till Skolappar. Rensar man webbläsaren försvinner det.
- **Webbplatsens inställningar.** skolappar.org sparar några inställningar i webbläsaren, till exempel mörkt läge och var hemknappen Kotten sitter. Den som gillar en app får en slumpad identitet i webbläsaren; vi sparar bara ett hashvärde av den.
- skolappar.org sätter inga cookies och använder i dag inget analysverktyg.

Personuppgifter sparar vi bara om vuxna som själva skickar in något, till exempel förnamn och e-postadress när de skickar in en app. Mer om det i [integritetspolicyn](/integritet).

## Personuppgiftsbiträdesavtal

Skolappar behandlar inga personuppgifter om elever åt skolan. Därför finns det normalt inget personuppgiftsbiträdesavtal att skriva med oss.

Fråga ert dataskyddsombud om ni är osäkra – särskilt om ni vill använda apparna med AI eller taligenkänning nedan.

## Appar med extra funktioner

De flesta apparna fungerar helt på enheten. Några gör mer, och då står det i appen:

- **Kameran.** En app kan använda kameran i webbläsaren, till exempel AI-verkstan, där eleven tränar en liten bildmodell. Kameran startar bara när eleven trycker på knappen, och bilden lämnar inte enheten.
- **Mikrofonen för läsning.** I läsappar kan eleven läsa högt. Inspelningen skickas till Shipholms taligenkänning i Sverige, jämförs med texten och raderas direkt. Inget sparas. Inspelningen startar först när eleven trycker, och det finns alltid en väg vidare utan att spela in.
- **AI som svarar.** I några appar skriver eller pratar eleven, och en AI svarar – till exempel Säljskolan och Slangsnack. Det eleven skriver skickas via Shipholm till en AI-tjänst för att få ett svar. Appen sparar det inte, och den ber eleven att inte skriva sitt namn eller annat om sig själv. Pratar eleven in svaret går ljudet först till taligenkänningen i Sverige.

Katalogen märker många av de här apparna automatiskt: "Använder internet för AI", "uppläsning" eller "taligenkänning" står på appens sida. Märkningen kommer från en automatisk kontroll av appens kod och fångar inte alla. Det säkra stället är rutan **För dig som är vuxen** längst ner på appens startskärm: där står vad appen använder.

## Var det körs

Skolappar och apparna på adresser som slutar på skolappar.org körs på [Shipholm](https://shipholm.com), på servrar hos Hetzner i Finland och Tyskland, inom EU. Mejl till vuxna som skickat in en app går genom Cloudflare.

## Granskning

Varje app granskas innan den syns i katalogen, oftast inom ett dygn. Vi tittar på språket, innehållet, åldern och att appen fungerar på en surfplatta.

Reglerna står i [byggguiden](/bygg) och [villkoren](/villkor). En app i katalogen ska:

- inte ha reklam, köp eller spårning, och inga analysskript från andra,
- fungera utan inloggning och utan konto,
- inte samla in något om barnet, och spara framsteg bara på enheten,
- inte ha chatt med andra eller innehåll från andra användare,
- vara på svenska och passa den årskurs den anger.

En automatisk kontroll läser varje app när den skickas in. Den letar bland annat efter kända reklam- och spårningstjänster, inloggning och länkar ut ur appen. Appens sida visar vilka punkter i Lgr22:s centrala innehåll den tränar, när skaparen har angett dem.

Ändras texten om en app i katalogen granskas ändringen innan den syns. Själva appen kan skaparen uppdatera efter granskningen. Hittar ni något som inte stämmer, [rapportera appen](/rapportera) – vi tittar på det samma dag. En app som inte följer villkoren kan tas bort.

## Kom igång i klassen

- [Alla appar](/apps) – välj ämne, årskurs eller en punkt i Lgr22.
- Appar per ämne: [matte](/appar/matte), [språk](/appar/sprak), [STEM](/appar/stem), [samhälle](/appar/samhalle) och [kreativt](/appar/kreativt).
- [Appar för läraren](/apps?alder=larare) – årskursen LÄ, till exempel bildstöd.
- Varje app har en egen sida med en QR-kod. Eleverna öppnar appen direkt, utan konto.
- [Vad ska man kunna?](/vad-ska-man-kunna) – läroplanen per ämne och årskurs, citerad ordagrant med källa: centralt innehåll, vad som bedöms och frågor inför utvecklingssamtalet. Går att dela med föräldrar.
- [Bladverket](/bladverket) – arbetsblad i matte för åk 1–6, rakt ur läroplanen: skriv vad klassen ska träna och välj bland tre blad, med facit på egen sida. Svartvitt eller färg. Inget sparas.
- [Stigen](/stigen) – en studieplan från förskoleklass till åk 9, ämne för ämne: arbetsområden med mål och milstolpar, och blad att skriva ut med teori, övningar och facit. Den byggs ut efter hand; blad märkta Utkast är inte granskade av en lärare än, och [sidan om hur långt vi har kommit](/stigen/tackning) visar siffrorna. Ingen inloggning, och inget sparas om eleverna – målen bockas av på papperet.
- [Klassläget](/klass) – ge klassen en eller flera appar med en kod och följ live hur det går. Du ser bara klassens summor, aldrig vem som gjort vad, och allt raderas ett dygn efter lektionen.

## Kontakt

Frågor från skolor, IT eller dataskyddsombud: [info@skolappar.org](mailto:info@skolappar.org).

Senast uppdaterad 2026-12-06.
