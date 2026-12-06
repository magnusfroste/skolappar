// Bladverket (/bladverket, "arbetsblad rakt ur läroplanen"): the worksheet templates. One list for the server
// (prerendered pages, sitemap, llms.txt) and the page in the browser (src/lib/bladverket). The numbers and
// answers are made by code in src/lib/bladverket/templates – never written by a language model. Each template
// is built from the curriculum's central content only (ids as in server/content/lgr22.json:
// <subject>.<stage>.<area>.<point>). The curriculum is data with a version (CURRICULUM below): Lgr22 is
// replaced in 2028, so no page says "Lgr22" except through CURRICULUM.name.
//
// grades: the years it is offered for; lgr: the points it trains per stage; words: what a teacher may type
// to find it; apps: words in a listed app's title that make it the sheet's "Fortsätt i appen" (QR).

export const SHEET_TEMPLATES = [
  {
    id: 'plus-minus', title: 'Plus och minus', subtitle: 'med tiotalsövergång', grades: [1, 2, 3, 4],
    lgr: { '1-3': ['MA.1-3.1.6', 'MA.1-3.1.7'], '4-6': ['MA.4-6.1.6', 'MA.4-6.1.7'] },
    words: ['plus', 'minus', 'addition', 'subtraktion', 'tiotalsövergång', 'tiokamrater', 'räkna', 'huvudräkning', 'addera', 'subtrahera', 'genom tian'],
    apps: ['genom tian', 'tiokamrater', 'mathsnake', 'mattemästaren'],
  },
  {
    id: 'gangertabellen', title: 'Gångertabellen', subtitle: 'multiplikation', grades: [2, 3, 4, 5],
    lgr: { '1-3': ['MA.1-3.1.6'], '4-6': ['MA.4-6.1.6'] },
    words: ['gånger', 'gångertabell', 'gångertabellen', 'multiplikation', 'multiplicera', 'tabell', 'tabellen', 'multi'],
    apps: ['multiply', 'gånger'],
  },
  {
    id: 'division', title: 'Division', subtitle: 'med och utan rest', grades: [3, 4, 5, 6],
    lgr: { '1-3': ['MA.1-3.1.6'], '4-6': ['MA.4-6.1.6', 'MA.4-6.1.7'] },
    words: ['division', 'dela', 'delat', 'dividera', 'rest', 'delat med', 'dela lika'],
    apps: ['dela lika', 'sifferkong'],
  },
  {
    id: 'klockan', title: 'Klockan', subtitle: 'läsa och rita tid', grades: [1, 2, 3],
    lgr: { '1-3': ['MA.1-3.3.3'] },
    words: ['klocka', 'klockan', 'klockor', 'tid', 'timme', 'minut', 'minuter', 'halv', 'kvart', 'analog'],
    apps: ['klockan', 'klockstigen'],
  },
  {
    id: 'pengar', title: 'Pengar', subtitle: 'mynt, sedlar och växel', grades: [1, 2, 3, 4],
    lgr: { '1-3': ['MA.1-3.1.5', 'MA.1-3.1.6'], '4-6': ['MA.4-6.1.5', 'MA.4-6.1.6'] },
    words: ['pengar', 'mynt', 'sedlar', 'kronor', 'växel', 'handla', 'affär', 'betala', 'kr'],
    apps: ['pannkakskafeet', 'kasinot'],
  },
  {
    id: 'brak', title: 'Bråk', subtitle: 'delar av en helhet', grades: [2, 3, 4, 5],
    lgr: { '1-3': ['MA.1-3.1.4', 'MA.1-3.1.5'], '4-6': ['MA.4-6.1.1', 'MA.4-6.1.5'] },
    words: ['bråk', 'bråkform', 'halv', 'halva', 'tredjedel', 'fjärdedel', 'del', 'delar', 'täljare', 'nämnare'],
    apps: ['bråkbitarna', 'bråkpizzan'],
  },
  {
    id: 'decimaltal', title: 'Decimaltal', subtitle: 'tiondelar och hundradelar', grades: [4, 5, 6],
    lgr: { '4-6': ['MA.4-6.1.2', 'MA.4-6.1.5', 'MA.4-6.1.7'] },
    words: ['decimal', 'decimaltal', 'decimalform', 'tiondel', 'tiondelar', 'hundradel', 'hundradelar', 'komma', 'decimaler'],
    apps: ['färdighetslabbet'],
  },
  {
    id: 'procent', title: 'Procent', subtitle: 'hundradelar och procent av', grades: [4, 5, 6],
    lgr: { '4-6': ['MA.4-6.1.4', 'MA.4-6.5.1'] },
    words: ['procent', '%', 'procentform', 'rabatt', 'rea', 'hundradel', 'hundrarutor'],
    apps: ['procent'],
  },
  {
    id: 'mata', title: 'Mäta längd', subtitle: 'centimeter och millimeter', grades: [1, 2, 3, 4],
    lgr: { '1-3': ['MA.1-3.3.3'], '4-6': ['MA.4-6.3.2'] },
    words: ['mäta', 'mätning', 'längd', 'linjal', 'centimeter', 'cm', 'millimeter', 'mm', 'måttenhet', 'mått'],
    apps: ['mät med kotten', 'hitta längden', 'längdraden'],
  },
  {
    id: 'omkrets', title: 'Omkrets', subtitle: 'runt figurer', grades: [3, 4, 5, 6],
    lgr: { '1-3': ['MA.1-3.3.2', 'MA.1-3.3.3'], '4-6': ['MA.4-6.3.1', 'MA.4-6.3.3'] },
    words: ['omkrets', 'geometri', 'figur', 'figurer', 'rektangel', 'kvadrat', 'triangel', 'former', 'area'],
    apps: ['blomrabatten', 'geogeniet'],
  },
  {
    id: 'monster', title: 'Mönster', subtitle: 'talföljder', grades: [1, 2, 3, 4, 5],
    lgr: { '1-3': ['MA.1-3.2.3'], '4-6': ['MA.4-6.2.4'] },
    words: ['mönster', 'talföljd', 'talföljder', 'talmönster', 'serie', 'regel', 'nästa tal', 'tallinje', 'tallinjen'],
    apps: ['mönsterbanan', 'kotten och mönstret', 'vad fattas'],
  },
  {
    id: 'diagram', title: 'Stapeldiagram', subtitle: 'läsa och jämföra', grades: [1, 2, 3, 4, 5, 6],
    lgr: { '1-3': ['MA.1-3.4.2'], '4-6': ['MA.4-6.4.3'] },
    words: ['diagram', 'stapeldiagram', 'stapel', 'staplar', 'statistik', 'tabell', 'undersökning', 'data'],
    apps: ['staplarna', 'kotten och diagrammet', 'diagramdetektiven'],
  },
];

export const BLADVERKET_TITLE = 'Bladverket';
export const BLADVERKET_SUBTITLE = 'arbetsblad rakt ur läroplanen';
export const BLADVERKET_DESCRIPTION =
  'Gratis arbetsblad i matte för åk 1–6, rakt ur läroplanens centrala innehåll: skriv till exempel ”åk 3 gånger” och välj bland tre färdiga blad med facit. ' +
  'Svartvitt eller färg, teman och hemlig kod. Utan inloggning – inget sparas.';

// Häften (/bladverket/haften): a whole work area as a planned sequence of sheets with a diagnosis. The
// progressions themselves are data in src/lib/bladverket/booklets.ts; this is the list the server shows
// (a test keeps the two the same).
export const HAFTEN_TITLE = 'Häften';
export const HAFTEN_SUBTITLE = 'ett helt arbetsområde, planerat som ett kapitel';
export const HAFTEN_DESCRIPTION =
  'Gratis häften i matte för åk 1–6: ett helt arbetsområde som en planerad följd av arbetsblad – introduktion, övning, diagnos, repetition eller utmaning och en sammanfattning. ' +
  'Skriv till exempel ”häfte bråk åk 4”, välj 4, 6 eller 8 blad och skriv ut allt på en gång, med facit och lärarsida. Utan inloggning – inget sparas.';
export const HAFTEN_AREAS = [
  { area: 'plus-minus', grades: [1, 2] },
  { area: 'gangertabellen', grades: [2, 3] },
  { area: 'klockan', grades: [1, 2, 3] },
  { area: 'brak', grades: [3, 4] },
  { area: 'decimaltal', grades: [4, 5] },
  { area: 'procent', grades: [5, 6] },
];

/** The stage of Lgr22 a grade belongs to. */
export const stageOf = (grade) => (grade <= 3 ? '1-3' : '4-6');

export const sheetTemplate = (id) => SHEET_TEMPLATES.find((t) => t.id === id) || null;

/** "åk 1–3" for a template's grades. */
export function gradeSpan(t) {
  const g = t.grades;
  return g.length === 1 ? `åk ${g[0]}` : `åk ${g[0]}–${g[g.length - 1]}`;
}

// The texts of the central content's points (copied from lgr22.json; a test keeps them the same).
const POINTS = {
  "MA.1-3.1.4": "Tal i bråkform som del av helhet och del av antal samt hur delarna benämns och uttrycks som enkla bråk. Hur enkla bråk förhåller sig till naturliga tal.",
  "MA.1-3.1.5": "Hur naturliga tal och enkla tal i bråkform används i elevnära situationer.",
  "MA.1-3.1.6": "De fyra räknesättens egenskaper och samband samt användning i olika situationer.",
  "MA.1-3.1.7": "Metoder för beräkningar med naturliga tal, vid huvudräkning, överslagsräkning och skriftlig beräkning. Användning av digitala verktyg vid beräkningar.",
  "MA.1-3.2.3": "Enkla mönster i talföljder och enkla geometriska mönster samt hur de konstrueras, beskrivs och uttrycks.",
  "MA.1-3.3.2": "Grundläggande geometriska tvådimensionella objekt samt objekten klot, kon, cylinder och rätblock. Egenskaper hos dessa objekt och deras inbördes relationer. Konstruktion av geometriska objekt.",
  "MA.1-3.3.3": "Jämförelser och uppskattningar av storheter. Mätning av längd, massa, volym och tid med vanliga nutida och äldre måttenheter.",
  "MA.1-3.4.2": "Enkla tabeller och diagram och hur de används för att sortera data och beskriva resultat från undersökningar, såväl med som utan digitala verktyg.",
  "MA.4-6.1.1": "Rationella tal, däribland negativa tal, och deras egenskaper samt hur talen kan delas upp och användas.",
  "MA.4-6.1.2": "Positionssystemet och hur det används för att beskriva hela tal och tal i decimalform.",
  "MA.4-6.1.4": "Tal i procentform och deras samband med tal i bråk- och decimalform.",
  "MA.4-6.1.5": "Hur tal i bråk- och decimalform kan användas i vardagliga situationer.",
  "MA.4-6.1.6": "De fyra räknesätten och regler för deras användning vid beräkningar med naturliga tal.",
  "MA.4-6.1.7": "Metoder för beräkningar med naturliga tal och enkla tal i bråk- och decimalform vid överslagsräkning, huvudräkning och skriftlig beräkning. Användning av digitala verktyg vid beräkningar.",
  "MA.4-6.2.4": "Mönster i talföljder och geometriska mönster samt hur de konstrueras, beskrivs och uttrycks.",
  "MA.4-6.3.1": "Grundläggande geometriska två- och tredimensionella objekt samt deras egenskaper och inbördes relationer. Konstruktion av geometriska objekt, såväl med som utan digitala verktyg.",
  "MA.4-6.3.2": "Jämförelse, uppskattning och mätning av längd, area, massa, volym, tid och vinkel med standardiserade måttenheter samt enhetsbyten i samband med detta.",
  "MA.4-6.3.3": "Metoder för hur omkrets och area hos olika tvådimensionella geometriska figurer kan bestämmas och uppskattas.",
  "MA.4-6.4.3": "Tabeller och diagram för att beskriva resultat från undersökningar, såväl med som utan digitala verktyg. Tolkning av data i tabeller och diagram.",
  "MA.4-6.5.1": "Proportionalitet samt hur proportionella samband uttrycks i bråk-, decimal- och procentform.",
};

// The curriculum the sheets are built from, with its version: the key prints the version's name and the
// texts of the points (copied from lgr22.json; a test keeps them the same). A new curriculum is a new object
// here and new ids in SHEET_TEMPLATES – the pages read everything from this.
export const CURRICULUM = {
  version: 'lgr22',
  name: 'Lgr22',
  subject: 'Matematik',
  source: 'Skolverket, kursplanen i matematik, centralt innehåll',
  points: POINTS,
};

/** A point with its text and the curriculum version it belongs to. */
export const curriculumPoint = (id) => ({ id, version: CURRICULUM.version, curriculum: CURRICULUM.name, text: CURRICULUM.points[id] || '' });
