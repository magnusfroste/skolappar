# Stigen – the study plan from förskoleklass to åk 9, and its sheets

Stigen ("the path") is Skolappar's course material on paper: for every subject a timeline from
förskoleklass to åk 9, split into units (arbetsområden) with goals and milestones, and for every unit
the sheets (blad) that lead to the goals – theory pages, exercises, labs, diagnoses, answers.
Bladverket prints them. The aim: a pupil can go from F to 9 with these sheets alone.

Everything is files in git, so every sheet has an address, a history and can be revised in a pull
request. Nothing here is a database: the site reads these files at start.

    server/content/stigen/
      amnen.json                     the subjects and which grades each has
      plan/<AMNE>.json               the timeline of one subject (the "book"); may be split in parts
                                     plan/<AMNE>.<part>.json (MA.F-3.json, MA.4-6.json, MA.7-9.json), each a whole grade or more
      blad/<AMNE>/<ak>/<enhet>/<blad-id>.md    one sheet
    scripts/stigen-check.mjs         the checker – must pass before every commit

Run `node scripts/stigen-check.mjs` (all) or `node scripts/stigen-check.mjs MA SV` (some subjects).
It prints errors (must be fixed), warnings and a coverage table. `--summary` prints only the table.

## Ids – stable addresses

- Subject code: as in `lgr22.json` (MA, SV, SVA, EN, BI, FY, KE, TK, GE, HI, RE, SH, BL, MU, SL, IDH, HKK).
- Grade (`ak`): `F`, `1` … `9`.
- Unit: `<AMNE>-<ak>-<nn>` – `MA-4-03`. Sheet: `<unit>-<nn>` – `MA-4-03-02`. Goal: `<unit>.<n>` – `MA-4-03.1`.
- An id is never reused and never changed once a sheet exists. The ORDER is the order in the plan,
  not the number: a sheet added later between 02 and 03 gets the next free number and is placed
  where it belongs in the plan's list. A removed sheet's id stays retired.
- Ids do not contain the curriculum's name. Links to the curriculum are data (`laroplan`), so the
  2028 curriculum can be mapped in without renaming a single sheet.

## The plan: `plan/<AMNE>.json`

    {
      "amne": "MA", "namn": "Matematik", "laroplan": "LGR22",
      "ide": "Two or three sentences: how this subject is built up from F to 9.",
      "arskurser": [
        { "ak": "4",
          "oversikt": "What the year is about, in two sentences.",
          "milstolpar": ["Efter åk 4 kan eleven …", "…"],
          "enheter": [
            { "id": "MA-4-03", "titel": "Bråk", "termin": "ht", "veckor": 4,
              "laroplan": ["MA.4-6.1.3"],
              "forkunskaper": ["MA-3-06"],
              "mal": [ { "id": "MA-4-03.1", "text": "Jag kan jämföra bråk med samma nämnare." } ],
              "missuppfattningar": ["1/4 är större än 1/3 eftersom 4 är större än 3."],
              "blad": [
                { "id": "MA-4-03-01", "typ": "teori", "titel": "Vad är ett bråk?", "mal": ["MA-4-03.1"], "status": "planerad" }
              ] } ] } ] }

Rules for the plan:
- `laroplan`: ids of central-content points in `server/content/lgr22.json` (`<AMNE>.<stadium>.<område>.<punkt>`,
  counted from 1). The point must belong to the stage of the grade (åk 4 → `4-6`). Förskoleklass (`F`)
  has no syllabus: leave `laroplan` empty and set `"del": "forskoleklassen"` on the unit.
- The curriculum sets content per STAGE, not per grade. Which grade a unit sits in is OUR choice, as
  every textbook author makes it. Spiral: a content point comes back in several grades, deeper each time.
  By the end of a stage every point of that stage must be covered by at least one unit.
- `milstolpar`: for åk 3, 6 and 9 they must rest on the curriculum's criteria for that year (read
  `criteria` in `lgr22.json`); for other grades they are our own steps towards them.
- `veckor`: a school year is about 36 weeks; the units of a grade should add up to 30–36.
- `mal`: 2–5 per unit, in the pupil's words ("Jag kan …"), each checkable by a task.
- Every unit ends with a `diagnos` sheet, then a `repetition` and an `utmaning` sheet, and has a
  `sammanfattning`. Every goal is met by at least one `teori` (or `las`) sheet, one `ovning` and the diagnosis.
- `status` of a sheet: `planerad` (no file yet) → `utkast` (file written, by an AI or a person) →
  `granskad` (a person has checked facts and language) → `utprovad` (used in a class and adjusted).
  Agents only ever set `planerad` or `utkast`.

## Sheet types (`typ`)

| typ | what it is |
|---|---|
| `teori` | a textbook page: explains one thing, with a picture or example, ends with 2–3 "Har du förstått?" tasks |
| `las` | a reading text (svenska, engelska, SO/NO texts to work with) with questions |
| `ovning` | practice tasks, rising difficulty, one "Vem har rätt?" or "Förklara" task |
| `skriv` | a writing task with a model, a planning frame and a checklist |
| `laboration` | hands-on: an experiment, an investigation, something to build or measure, with a simple protocol |
| `diagnos` | short check of the unit's goals; says which sheet to take next per result |
| `repetition` | more support on what the diagnosis showed |
| `utmaning` | harder problems on the same goals |
| `sammanfattning` | the unit on one page: the concepts, the key ideas, "Det här har jag lärt mig" |
| `projekt` | a longer task over several lessons (practical and aesthetic subjects, cross-subject work) |

## A sheet: `blad/<AMNE>/<ak>/<enhet-id>/<blad-id>.md`

Front matter (one `key: value` per line; values are JSON or plain text), then the body.

    ---
    id: BI-5-02-01
    titel: Fotosyntesen
    typ: teori
    mal: ["BI-5-02.1"]
    laroplan: ["BI.4-6.1.3"]
    version: 1
    status: utkast
    sidor: 1
    kallor: ["Naturvårdsverket: https://www.naturvardsverket.se/…"]
    faktakoll: källor angivna
    ---

- `sidor`: 1 (default) or 2. One sheet is one A4 page; a `teori` or `las` sheet may be 2.
- `kallor` + `faktakoll`: every `teori`/`las` sheet with facts about the world (NO, SO, health, history …)
  either lists sources where each fact can be checked – prefer authorities and reference works
  (Skolverket, Naturvårdsverket, SMHI, SCB, Riksdagen, Livsmedelsverket, Rymdstyrelsen, universities,
  museums) – with `faktakoll: källor angivna`, or says `faktakoll: ej gjord`. Never invent a source or a
  number. Uncertain → leave it out or say "ungefär".
- `version`: starts at 1; raise it when a published sheet changes, and add `andrat: YYYY-MM-DD`.

### Body: Markdown plus blocks

Plain Markdown: `##` headings, paragraphs, lists, **bold** for a concept the first time it appears,
tables. Then blocks, each opened by `:::name` (with an optional title) and closed by `:::` on its own line:

    :::fakta Visste du?
    A short fact box.
    :::

    :::exempel Så här gör du
    A worked example, step by step.
    :::

    :::begrepp
    fotosyntes: växtens sätt att göra socker av koldioxid, vatten och solljus
    klorofyll: det gröna ämnet som fångar ljuset
    :::

    :::figur Fotosyntesen i ett blad
    <svg viewBox="0 0 400 220" …>…</svg>
    :::

    :::figur Näringskedja i en sjö
    rita: en pil från växtplankton till djurplankton till mört till gädda, med namn under varje
    :::

    :::uppgifter Har du förstått?
    1. Vad behöver växten för att göra socker?
       svar: koldioxid, vatten och solljus
    2. Räkna: 3 · 4
       svar: 12
       kontroll: 3*4
    3. Vilket är ett däggdjur?
       val: gädda | älg | huggorm
       svar: älg
    4. Förklara med egna ord varför löven är gröna.
       rader: 3
       svar: (exempel) Löven innehåller klorofyll som är grönt.
    :::

    :::vemharratt
    a: Nora: 1/4 är större än 1/3, för 4 är större än 3.
    b: Liam: 1/3 är större, för man delar på färre bitar.
    svar: b
    visar: Den som väljer Nora jämför nämnarna som hela tal.
    :::

    :::diskutera
    - Vad skulle hända i sjön om alla gäddor försvann?
    :::

    :::laboration Vad behöver ett frö?
    material: tre burkar, bomull, krassefrön, vatten
    gor: 1. … 2. … 3. …
    skriv: Vad tror du händer? Vad hände? Varför?
    :::

    :::generator
    mall: brak
    niva: 2
    ak: 4
    :::

    :::larare
    One or two lines for the teacher: a question for the class, what to watch for.
    :::

    :::nasta
    1–3 rätt: MA-4-03-08
    4–6 rätt: MA-4-03-09
    :::

Rules for the body:
- **Every task in `uppgifter` has a `svar`** (open questions: `svar: (exempel) …`). The answers print on
  the answer page, never on the pupil's page.
- **Maths:** every task whose answer is a number carries `kontroll:` – an arithmetic expression the
  checker evaluates (`+ - * / ( )`, decimals with a point, `sqrt()`, `^`) and compares with `svar`. No
  number in an answer key is ever just typed. Use `:::generator` wherever a Bladverket template fits
  (`plusminus`, `ganger`, `division`, `klockan`, `pengar`, `brak`, `decimaltal`, `procent`, `mata`,
  `omkrets`, `monster`, `stapeldiagram`): then the tasks are made by code, new every time.
- `:::figur` holds either an inline `<svg>` (simple, drawn in black lines so it prints in black and white,
  `viewBox` set, no text smaller than 11 px, no outside references) or one line `rita: …` that says
  what the picture should show. A `rita:` figure is open work and is counted as such.
- `:::nasta` only in a `diagnos`: which sheet to take next per result.
- Length (words in the pupil's text, tasks not counted): `teori`/`las` per page at most 90 (F–1),
  140 (åk 2–3), 280 (åk 4–6), 420 (åk 7–9). Short sentences. One idea per sheet.
- Language: plain Swedish for the age (engelska: English at the level, instructions in Swedish up to
  åk 6). No brand names, no characters from books or films, no real private persons. People in
  examples have varied names. Kotten may appear in F–3 sheets as the one who gives the hint.
- **Own words only.** Write from the curriculum and from the facts – never from a textbook. No
  copied tasks, texts or pictures. Short quotes of literature only where the work is free (author
  dead for more than 70 years) and with the author's name.
- No task asks a pupil for personal data about themselves or their family that they may not want to share.

## Revising

A sheet is changed in a pull request: edit the file, raise `version`, set `andrat`. Its address stays.
A teacher's report on a sheet names the id. The plan is changed the same way; the checker says what
no longer fits. The coverage table (`--summary`) shows per subject and grade how many sheets are
planned, written, reviewed and tried, and which goals and curriculum points lack a sheet.
