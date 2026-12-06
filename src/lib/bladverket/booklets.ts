// Häften: a whole work area as a planned sequence of sheets – the way a textbook author plans a chapter.
// Introduction → practice where one thing changes at a time → a diagnosis → repetition (more support) or
// a challenge, depending on the diagnosis → a summary. A booklet is data: an ordered list of steps
// (delmoment), each a goal in the pupil's words mapped to a template, a level and what narrows it
// (which tables, which denominators, which minutes). Every number still comes from the templates' code,
// and (area, grade, length, theme, seed) always gives the same booklet.
import { CURRICULUM, SHEET_TEMPLATES, draftBlocks, makeSheet, nearestGrade, sheetTemplate, taskKey, type RecallFrom } from './index.ts';
import { rngFrom } from './rng.ts';
import type { Block, CurriculumPoint, Focus, Item, Level, Sheet } from './types.ts';

export type Length = 4 | 6 | 8;
export const LENGTHS: Length[] = [4, 6, 8];

/** One step of a progression: a goal, and the sheet that trains it. */
export interface Step {
  /** the short name in the plan: "Kvart över" */
  name: string;
  /** the goal in the pupil's words: "Jag kan …" */
  goal: string;
  template: string;
  level: Level;
  focus?: Focus;
  /** which block of the sheet shows the goal (0 = Öva, 1 = the first Pröva block): the diagnosis asks from it */
  check?: number;
}

export interface BookletDef {
  area: string;
  grade: number;
  title: string;
  /** one line for the plan and the cover: where the booklet starts and where it ends */
  about: string;
  steps: Record<string, Step>;
  /** the steps of each length, in order: a longer booklet goes slower or further, never another way */
  plans: Record<Length, string[]>;
  /** what the first sheet's "Minns du?" asks: what the area builds on, learnt before this booklet */
  before: { template: string; level: Level; focus?: Focus; from?: string };
  /** after the diagnosis: the core once more with more support … */
  repetition: Step;
  /** … or a step further (per length, when a longer booklet already holds the shorter one's challenge) */
  challenge: Step;
  challenge6?: Step;
  challenge8?: Step;
  /** for the teacher: what to watch for in this area */
  watch: string[];
}

const step = (name: string, goal: string, template: string, level: Level, focus: Focus = {}, check = 0): Step => ({ name, goal, template, level, focus, check });

const ALL_MINUTES = [15, 45, 5, 10, 20, 25, 35, 40, 50, 55];

const DEFS: BookletDef[] = [
  // ---------- plus and minus across ten ----------
  {
    area: 'plus-minus', grade: 1, title: 'Plus och minus över tian',
    about: 'Från tiokamraterna till plus och minus över tian – först till 10, sen resten.',
    steps: {
      tio: step('Tiokamrater', 'Jag kan tiokamraterna.', 'plus-minus', 1, { difficulty: 0, variant: 0, hint: 'Vilket tal fattas till 10? Räkna de tomma rutorna.' }),
      plus: step('Plus över tian', 'Jag kan räkna plus över tian: först till 10, sen resten.', 'plus-minus', 1, { difficulty: 1, ops: ['+'], variant: 2 }),
      minus: step('Minus över tian', 'Jag kan räkna minus över tian: först ner till 10, sen resten.', 'plus-minus', 1, { difficulty: 1, ops: ['-'], variant: 2, hint: 'Gå ner till 10 först. Hur mycket är kvar att ta bort?' }),
      bland: step('Plus och minus blandat', 'Jag kan välja plus eller minus och räkna över tian.', 'plus-minus', 1, { difficulty: 1, variant: 0, hint: 'Titta på tecknet först: plus eller minus?' }),
      fattas: step('Vilket tal fattas?', 'Jag kan hitta talet som fattas.', 'plus-minus', 1, { difficulty: 1, variant: 1, hint: 'Likhetstecknet betyder lika mycket på båda sidor.' }, 1),
      storplus: step('Större tal: plus', 'Jag kan samma knep med större tal: 47 + 8.', 'plus-minus', 2, { difficulty: 2, ops: ['+'], variant: 2 }),
      storminus: step('Större tal: minus', 'Jag kan samma knep med större tal: 53 − 7.', 'plus-minus', 2, { difficulty: 2, ops: ['-'], variant: 2 }),
      storbland: step('Större tal blandat', 'Jag kan räkna plus och minus över ett tiotal.', 'plus-minus', 2, { difficulty: 2, variant: 0 }),
    },
    before: { template: 'monster', level: 1 },
    plans: {
      4: ['tio', 'plus', 'minus', 'bland'],
      6: ['tio', 'plus', 'minus', 'bland', 'fattas', 'storplus'],
      8: ['tio', 'plus', 'minus', 'bland', 'fattas', 'storplus', 'storminus', 'storbland'],
    },
    repetition: step('Repetition', 'Jag tränar mer på plus och minus över tian.', 'plus-minus', 1, { difficulty: 1, variant: 2 }),
    challenge: step('Utmaning', 'Jag prövar samma knep med större tal.', 'plus-minus', 2, { difficulty: 2, variant: 1 }),
    watch: [
      'Räknar ett steg i taget på fingrarna i stället för att gå via tian. Visa tiokamraterna med tiorutor och låt eleven säga ”först till 10”.',
      'Tar den mindre siffran från den större (13 − 5 blir 12) i stället för att gå ner till 10.',
      'Läser likhetstecknet som ”nu kommer svaret”. Då blir 8 + □ = 13 svårt – säg ”lika mycket som”.',
    ],
  },
  {
    area: 'plus-minus', grade: 2, title: 'Plus och minus med tiotalsövergång',
    about: 'Från att räkna över tian till två tvåsiffriga tal – ett tiotal i taget.',
    steps: {
      tian: step('Över tian', 'Jag kan räkna plus och minus över tian.', 'plus-minus', 1, { difficulty: 1, variant: 0 }),
      plus: step('Plus över ett tiotal', 'Jag kan räkna plus över ett tiotal: först till hela tiotalet.', 'plus-minus', 2, { difficulty: 2, ops: ['+'], variant: 2 }),
      minus: step('Minus över ett tiotal', 'Jag kan räkna minus över ett tiotal: först ner till hela tiotalet.', 'plus-minus', 2, { difficulty: 2, ops: ['-'], variant: 2 }),
      bland: step('Plus och minus blandat', 'Jag kan välja plus eller minus och räkna över ett tiotal.', 'plus-minus', 2, { difficulty: 2, variant: 0, hint: 'Titta på tecknet först: plus eller minus?' }),
      fattas: step('Vilket tal fattas?', 'Jag kan hitta talet som fattas.', 'plus-minus', 2, { difficulty: 2, variant: 1, hint: 'Likhetstecknet betyder lika mycket på båda sidor.' }, 1),
      tvaplus: step('Två tvåsiffriga tal: plus', 'Jag kan lägga ihop två tvåsiffriga tal: tiotal för sig, ental för sig.', 'plus-minus', 3, { difficulty: 3, ops: ['+'], variant: 2 }),
      tvaminus: step('Två tvåsiffriga tal: minus', 'Jag kan räkna minus med två tvåsiffriga tal.', 'plus-minus', 3, { difficulty: 3, ops: ['-'], variant: 2, hint: 'Ta bort tiotalen först. Sen entalen.' }),
      tvabland: step('Tvåsiffriga tal blandat', 'Jag kan räkna plus och minus med två tvåsiffriga tal.', 'plus-minus', 3, { difficulty: 3, variant: 0 }),
    },
    before: { template: 'plus-minus', level: 1, focus: { difficulty: 0 }, from: 'Tiokamrater' },
    plans: {
      4: ['tian', 'plus', 'minus', 'bland'],
      6: ['tian', 'plus', 'minus', 'bland', 'fattas', 'tvaplus'],
      8: ['tian', 'plus', 'minus', 'bland', 'fattas', 'tvaplus', 'tvaminus', 'tvabland'],
    },
    repetition: step('Repetition', 'Jag tränar mer på att räkna över ett tiotal.', 'plus-minus', 1, { difficulty: 2, variant: 2, hint: 'Hoppa till närmaste hela tiotal först – sen är det lätt.' }),
    challenge: step('Utmaning', 'Jag prövar två tvåsiffriga tal – och tal som fattas.', 'plus-minus', 3, { difficulty: 3, variant: 1 }),
    watch: [
      'Tar den mindre siffran från den större (53 − 7 blir 54) i stället för att växla ett tiotal.',
      'Räknar uppåt ett steg i taget i stället för att hoppa till närmaste tiotal. Låt eleven visa hoppen på en tallinje.',
      'Läser likhetstecknet som ”nu kommer svaret”. Då blir 47 + □ = 55 svårt – säg ”lika mycket som”.',
    ],
  },

  // ---------- the multiplication table ----------
  {
    area: 'gangertabellen', grade: 2, title: 'Gångertabellen: 2, 5 och 10',
    about: 'Från dubbelt till 5- och 10-tabellen – och ett första steg mot 3 och 4.',
    steps: {
      t2: step('2-tabellen', 'Jag kan 2-tabellen – det är dubbelt.', 'gangertabellen', 1, { tables: [2], variant: 0 }),
      t10: step('10-tabellen', 'Jag kan 10-tabellen.', 'gangertabellen', 1, { tables: [10], variant: 0 }),
      t5: step('5-tabellen', 'Jag kan 5-tabellen.', 'gangertabellen', 1, { tables: [5], variant: 0 }),
      t510: step('5- och 10-tabellen', 'Jag kan 5- och 10-tabellen.', 'gangertabellen', 1, { tables: [5, 10], variant: 0 }),
      mix: step('2, 5 och 10 blandat', 'Jag kan 2-, 5- och 10-tabellen blandat.', 'gangertabellen', 2, { tables: [2, 5, 10], variant: 0, hint: 'Byt plats på talen om det är lättare: 7 · 2 är lika mycket som 2 · 7.' }),
      fattas: step('Vilket tal fattas?', 'Jag kan hitta talet som fattas i en multiplikation.', 'gangertabellen', 2, { tables: [2, 5, 10], variant: 1, hint: '5 · □ = 30: räkna 5-hopp tills du kommer till 30.' }, 1),
      t4: step('4-tabellen', 'Jag kan 4-tabellen – dubbelt och dubbelt igen.', 'gangertabellen', 1, { tables: [4], variant: 0 }),
      t3: step('3-tabellen', 'Jag kan 3-tabellen.', 'gangertabellen', 1, { tables: [3], variant: 0 }),
      t34: step('3 och 4 blandat', 'Jag kan 3- och 4-tabellen blandat.', 'gangertabellen', 2, { tables: [3, 4], variant: 0, hint: 'Kan du 2 · 6? Då kan du 4 · 6 – det är dubbelt så mycket.' }),
    },
    before: { template: 'monster', level: 1, from: 'Talföljder' },
    plans: {
      4: ['t2', 't510', 'mix', 'fattas'],
      6: ['t2', 't10', 't5', 'mix', 'fattas', 't4'],
      8: ['t2', 't10', 't5', 'mix', 'fattas', 't4', 't3', 't34'],
    },
    repetition: step('Repetition', 'Jag tränar mer på 2-, 5- och 10-tabellen: gånger är plus flera gånger.', 'gangertabellen', 1, { tables: [2, 5, 10], variant: 2, form: 'add', hint: '3 · 5 betyder 3 grupper med 5 i varje: 5 + 5 + 5.' }),
    challenge: step('Utmaning', 'Jag prövar 3- och 4-tabellen.', 'gangertabellen', 1, { tables: [3, 4], variant: 1 }),
    challenge8: step('Utmaning', 'Jag prövar 6-tabellen – dubbla 3-tabellen.', 'gangertabellen', 2, { tables: [6], variant: 0 }),
    watch: [
      'Blandar ihop gånger med plus: 3 · 4 blir 7. Säg ”3 grupper med 4 i varje” och rita.',
      'Räknar upp hela tabellen från början varje gång. Träna att utgå från en uppgift eleven kan: 5 · 6 = 30, så 6 · 6 är 6 till.',
      'Ser inte att talen kan byta plats: 7 · 2 är lika mycket som 2 · 7.',
    ],
  },
  {
    area: 'gangertabellen', grade: 3, title: 'Gångertabellen: alla tabeller',
    about: 'Från tabellerna du kan till 6, 7, 8 och 9 – med dubblingar som bro.',
    steps: {
      kan: step('Det du redan kan', 'Jag kan 2-, 5- och 10-tabellen utantill.', 'gangertabellen', 1, { tables: [2, 5, 10], variant: 2 }),
      t3: step('3-tabellen', 'Jag kan 3-tabellen.', 'gangertabellen', 1, { tables: [3], variant: 0 }),
      t36: step('3 och 6', 'Jag kan 3- och 6-tabellen – 6 är dubbla 3.', 'gangertabellen', 2, { tables: [3, 6], variant: 0 }),
      t4: step('4-tabellen', 'Jag kan 4-tabellen – dubbelt och dubbelt igen.', 'gangertabellen', 1, { tables: [4], variant: 0 }),
      t48: step('4 och 8', 'Jag kan 4- och 8-tabellen – 8 är dubbla 4.', 'gangertabellen', 2, { tables: [4, 8], variant: 0 }),
      t7: step('7-tabellen', 'Jag kan 7-tabellen.', 'gangertabellen', 3, { tables: [7], variant: 0 }),
      t9: step('9-tabellen', 'Jag kan 9-tabellen.', 'gangertabellen', 3, { tables: [9], variant: 0 }),
      t79: step('7 och 9', 'Jag kan 7- och 9-tabellen.', 'gangertabellen', 3, { tables: [7, 9], variant: 0 }),
      mix: step('Alla tabeller blandat', 'Jag kan gångertabellen upp till 10 · 10.', 'gangertabellen', 3, { tables: [3, 4, 6, 7, 8, 9], variant: 2, hint: 'Byt plats på talen om det är lättare: 7 · 3 är lika mycket som 3 · 7.' }),
    },
    before: { template: 'plus-minus', level: 2, focus: { difficulty: 2 } },
    plans: {
      4: ['kan', 't36', 't48', 't79'],
      6: ['kan', 't36', 't48', 't7', 't9', 'mix'],
      8: ['kan', 't3', 't36', 't4', 't48', 't7', 't9', 'mix'],
    },
    repetition: step('Repetition', 'Jag tränar mer på tabellerna: gånger är plus flera gånger.', 'gangertabellen', 1, { tables: [3, 4, 6, 8], variant: 2, form: 'add', hint: '3 · 6 betyder 3 grupper med 6 i varje: 6 + 6 + 6.' }),
    challenge: step('Utmaning', 'Jag prövar de svåraste tabellerna – med tal som fattas.', 'gangertabellen', 3, { tables: [6, 7, 8, 9], variant: 1 }),
    watch: [
      'Räknar upp hela tabellen från början varje gång. Träna att utgå från en uppgift eleven kan: 5 · 7 = 35, så 6 · 7 är 7 till.',
      'Ser inte att talen kan byta plats: den som kan 3 · 7 kan redan 7 · 3 – då är det få uppgifter kvar att lära sig.',
      'Blandar ihop närliggande svar (7 · 8 = 54, 6 · 9 = 56). Låt eleven kontrollera med en dubbling.',
    ],
  },

  // ---------- the clock ----------
  {
    area: 'klockan', grade: 1, title: 'Klockan: hel och halv',
    about: 'Från hel timme till halv – läsa, rita och räkna ut vad klockan blir.',
    steps: {
      hel: step('Hel timme', 'Jag kan läsa och rita hel timme.', 'klockan', 1, { minutes: [0], variant: 0, hint: 'Den korta visaren visar timmen. Den långa pekar på 12.' }, 1),
      halv: step('Halv', 'Jag kan läsa och rita halv.', 'klockan', 1, { minutes: [30], variant: 0, hint: 'Halv: den långa visaren pekar rakt ner, på 6.' }, 1),
      helhalv: step('Hel och halv', 'Jag kan skilja på hel och halv.', 'klockan', 1, { minutes: [0, 30], variant: 0 }),
      sen: step('En stund senare', 'Jag kan räkna ut vad klockan blir en timme eller en halvtimme senare.', 'klockan', 1, { minutes: [0, 30], variant: 1, hint: 'En timme: den korta visaren går till nästa siffra.' }, 1),
      kvo: step('Kvart över', 'Jag kan läsa och rita kvart över.', 'klockan', 2, { minutes: [15], variant: 0, hint: 'Kvart över: den långa visaren pekar på 3.' }),
      kvi: step('Kvart i', 'Jag kan läsa och rita kvart i.', 'klockan', 2, { minutes: [45], variant: 0, hint: 'Kvart i: den långa visaren pekar på 9.' }),
      kvart: step('Kvart: en stund senare', 'Jag kan räkna med kvart över och kvart i.', 'klockan', 2, { minutes: [15, 45], variant: 1 }, 1),
      alla: step('Hel, halv och kvart', 'Jag kan läsa hel, halv och kvart.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 0 }),
    },
    before: { template: 'monster', level: 1, from: 'Talföljder' },
    plans: {
      4: ['hel', 'halv', 'helhalv', 'sen'],
      6: ['hel', 'halv', 'helhalv', 'sen', 'kvo', 'kvi'],
      8: ['hel', 'halv', 'helhalv', 'sen', 'kvo', 'kvi', 'kvart', 'alla'],
    },
    repetition: step('Repetition', 'Jag tränar mer på hel och halv.', 'klockan', 1, { minutes: [0, 30], variant: 0 }),
    challenge: step('Utmaning', 'Jag prövar kvart över och kvart i.', 'klockan', 2, { minutes: [15, 45], variant: 0 }),
    challenge6: step('Utmaning', 'Jag prövar att räkna med hel, halv och kvart.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 1 }),
    challenge8: step('Utmaning', 'Jag prövar att räkna med hel, halv och kvart.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 1 }),
    watch: [
      'Blandar ihop visarna: läser den långa visaren som timme. Låt eleven peka på den korta först.',
      'Läser ”halv tre” som 3:30. På svenska räknar halv mot nästa hel timme – den korta visaren är mitt emellan 2 och 3.',
      'Ritar den korta visaren rakt på siffran även vid halv. Titta på en riktig klocka: den har hunnit halvvägs.',
    ],
  },
  {
    area: 'klockan', grade: 2, title: 'Klockan: kvart över och kvart i',
    about: 'Från hel och halv till kvart – och till tiden som den skrivs på en digital klocka.',
    steps: {
      helhalv: step('Hel och halv', 'Jag kan läsa hel och halv.', 'klockan', 1, { minutes: [0, 30], variant: 0 }),
      kvo: step('Kvart över', 'Jag kan läsa och rita kvart över.', 'klockan', 2, { minutes: [15], variant: 0, hint: 'Kvart över: den långa visaren pekar på 3.' }),
      kvi: step('Kvart i', 'Jag kan läsa och rita kvart i.', 'klockan', 2, { minutes: [45], variant: 0, hint: 'Kvart i: den långa visaren pekar på 9. Timmen är den som kommer.' }),
      alla: step('Hel, halv och kvart', 'Jag kan skilja på hel, halv, kvart över och kvart i.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 0 }),
      sen: step('Tid som går', 'Jag kan räkna ut vad klockan blir en stund senare.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 1, hint: 'En kvart är 15 minuter. Två kvartar är en halvtimme.' }, 1),
      dig: step('Digital tid', 'Jag kan skriva hel, halv och kvart som på en digital klocka.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 2, hint: 'Kvart över 3 är 3:15. Halv 4 är 3:30. Kvart i 4 är 3:45.' }, 1),
      over: step('Fem över och tio över', 'Jag kan läsa fem över och tio över.', 'klockan', 3, { minutes: [5, 10], variant: 0 }),
      i: step('Tio i och fem i', 'Jag kan läsa tio i och fem i.', 'klockan', 3, { minutes: [50, 55], variant: 0 }),
    },
    before: { template: 'monster', level: 1, from: 'Talföljder' },
    plans: {
      4: ['helhalv', 'kvo', 'kvi', 'alla'],
      6: ['helhalv', 'kvo', 'kvi', 'alla', 'sen', 'dig'],
      8: ['helhalv', 'kvo', 'kvi', 'alla', 'sen', 'dig', 'over', 'i'],
    },
    repetition: step('Repetition', 'Jag tränar mer på halv, kvart över och kvart i.', 'klockan', 2, { minutes: [30, 15, 45], variant: 0 }),
    challenge: step('Utmaning', 'Jag prövar fem och tio minuter över och i.', 'klockan', 3, { minutes: [5, 10, 50, 55], variant: 0 }),
    challenge8: step('Utmaning', 'Jag prövar tiderna runt halv.', 'klockan', 3, { minutes: [20, 25, 35, 40], variant: 0 }),
    watch: [
      'Blandar ihop kvart över och kvart i. Fråga: är den långa visaren på väg från 12 eller mot 12?',
      'Läser ”kvart i fyra” som kvart i tre: timmen är den som kommer, inte den som var.',
      'Skriver halv 4 som 4:30 på den digitala klockan. Den digitala klockan säger alltid timmen som har börjat.',
    ],
  },
  {
    area: 'klockan', grade: 3, title: 'Klockan: fem minuter när',
    about: 'Från kvart till alla tider på fem minuter när – analogt, digitalt och tid som går.',
    steps: {
      kvart: step('Hel, halv och kvart', 'Jag kan läsa hel, halv och kvart.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 0 }),
      dig1: step('Digital tid', 'Jag kan skriva hel, halv och kvart som på en digital klocka.', 'klockan', 2, { minutes: [0, 30, 15, 45], variant: 2, hint: 'Kvart över 3 är 3:15. Halv 4 är 3:30. Kvart i 4 är 3:45.' }, 1),
      over: step('Minuter över', 'Jag kan läsa fem, tio och tjugo över.', 'klockan', 3, { minutes: [5, 10, 20], variant: 0 }),
      i: step('Minuter i', 'Jag kan läsa tjugo i, tio i och fem i.', 'klockan', 3, { minutes: [40, 50, 55], variant: 0, hint: 'Räkna fem i taget bakåt från 12: fem i, tio i, kvart i, tjugo i.' }),
      halv: step('Runt halv', 'Jag kan läsa fem i halv och fem över halv.', 'klockan', 3, { minutes: [25, 35], variant: 0, hint: 'Halv är när den långa visaren pekar på 6. Ett steg före: fem i halv.' }),
      alla: step('Alla tider', 'Jag kan läsa klockan på fem minuter när.', 'klockan', 3, { minutes: ALL_MINUTES, variant: 0 }),
      dig2: step('Analog och digital', 'Jag kan skriva tiden som på en digital klocka.', 'klockan', 3, { minutes: ALL_MINUTES, variant: 2, hint: 'Fem i halv 4 är 3:25. Tjugo i 4 är 3:40.' }, 1),
      sen: step('Tid som går', 'Jag kan räkna ut vad klockan blir en stund senare.', 'klockan', 3, { minutes: ALL_MINUTES, variant: 1, hint: 'Gå först till nästa hel timme. Lägg sedan på resten.' }, 1),
    },
    before: { template: 'gangertabellen', level: 1, focus: { tables: [5] }, from: '5-tabellen' },
    plans: {
      4: ['kvart', 'over', 'i', 'halv'],
      6: ['kvart', 'over', 'i', 'halv', 'alla', 'sen'],
      8: ['kvart', 'dig1', 'over', 'i', 'halv', 'alla', 'dig2', 'sen'],
    },
    repetition: step('Repetition', 'Jag tränar mer på kvart och fem minuter över och i.', 'klockan', 2, { minutes: [15, 45, 5, 55], variant: 0, hint: 'Varje siffra är 5 minuter för den långa visaren.' }),
    challenge: step('Utmaning', 'Jag prövar att räkna med tid som går.', 'klockan', 3, { minutes: ALL_MINUTES, variant: 1 }),
    watch: [
      'Läser ”fem i halv fyra” som 4:25. Halv räknar mot nästa timme – så även tiderna runt halv.',
      'Räknar minuterna från fel håll vid ”i”: tjugo i blir fyrtio över. Båda stämmer – men vi säger det som är närmast.',
      'Blandar ihop 3:40 med tjugo över 3. Låt eleven visa tiden på en klocka med rörliga visare.',
    ],
  },

  // ---------- fractions ----------
  {
    area: 'brak', grade: 3, title: 'Bråk: delar av en helhet',
    about: 'Från halvor och fjärdedelar till att jämföra bråk och räkna ut en del av ett antal.',
    steps: {
      halv: step('Halvor och fjärdedelar', 'Jag kan skriva och färga halvor och fjärdedelar.', 'brak', 1, { difficulty: 1, parts: [2, 4], variant: 0 }),
      tre: step('Tredjedelar och femtedelar', 'Jag kan skriva och färga tredjedelar och femtedelar.', 'brak', 1, { difficulty: 1, parts: [3, 5], variant: 0 }),
      mix: step('Skriva och färga bråk', 'Jag kan skriva och färga bråk med upp till fem delar.', 'brak', 1, { difficulty: 1, parts: [2, 3, 4, 5], variant: 0, hint: 'Talet under strecket säger hur många delar det är. Talet över säger hur många som är färgade.' }, 1),
      storst: step('Vilket är störst?', 'Jag kan jämföra två bråk.', 'brak', 1, { difficulty: 1, parts: [2, 3, 4, 5], variant: 2, hint: 'Ju fler delar en helhet delas i, desto mindre blir varje del.' }),
      antal: step('En del av ett antal', 'Jag kan räkna ut en del av ett antal, som en fjärdedel av 12.', 'brak', 2, { difficulty: 2, parts: [2, 3, 4, 5], variant: 1, hint: 'En fjärdedel av 12: dela 12 i 4 lika högar. Hur många blir det i varje?' }),
      atta: step('Sjättedelar och åttondelar', 'Jag kan skriva och färga sjättedelar och åttondelar.', 'brak', 2, { difficulty: 2, parts: [6, 8], variant: 0 }),
      lika: step('Lika stora bråk', 'Jag kan se när två bråk är lika stora.', 'brak', 2, { difficulty: 2, parts: [2, 3, 4, 6, 8], variant: 2, equal: true, hint: 'En halv är lika mycket som två fjärdedelar. Rita och jämför!' }),
      flera: step('Flera delar av ett antal', 'Jag kan räkna ut flera delar av ett antal, som två tredjedelar av 12.', 'brak', 3, { difficulty: 3, parts: [3, 4, 5], variant: 1 }),
    },
    before: { template: 'division', level: 1 },
    plans: {
      4: ['halv', 'tre', 'storst', 'antal'],
      6: ['halv', 'tre', 'mix', 'storst', 'antal', 'atta'],
      8: ['halv', 'tre', 'mix', 'storst', 'atta', 'lika', 'antal', 'flera'],
    },
    repetition: step('Repetition', 'Jag tränar mer på att skriva och färga bråk.', 'brak', 1, { difficulty: 1, parts: [2, 3, 4], variant: 0 }),
    challenge: step('Utmaning', 'Jag prövar att räkna ut flera delar av ett antal.', 'brak', 3, { difficulty: 3, parts: [3, 4, 5, 6], variant: 1 }),
    challenge8: step('Utmaning', 'Jag prövar att jämföra bråk med olika nämnare.', 'brak', 3, { difficulty: 3, parts: [4, 5, 6, 8], variant: 2 }),
    watch: [
      'Tror att ett större tal under strecket betyder en större del: {1/8} blir större än {1/4}. Vik papper och jämför bitarna.',
      'Räknar delar som inte är lika stora. Ett bråk kräver lika stora delar – fråga alltid ”är delarna lika?”.',
      'Ser {3/4} som två tal (3 och 4) i stället för ett tal. Placera bråken på en tallinje mellan 0 och 1.',
    ],
  },
  {
    area: 'brak', grade: 4, title: 'Bråk: jämföra och räkna med delar',
    about: 'Från täljare och nämnare till att jämföra bråk och räkna ut delar av ett antal.',
    steps: {
      grund: step('Halvor, tredjedelar och fjärdedelar', 'Jag kan skriva och färga halvor, tredjedelar och fjärdedelar.', 'brak', 1, { difficulty: 1, parts: [2, 3, 4], variant: 0 }),
      namn: step('Täljare och nämnare', 'Jag vet vad täljare och nämnare är – också med många delar.', 'brak', 2, { difficulty: 2, parts: [5, 6, 8, 10], variant: 0, hint: 'Nämnaren nämner hur många delar det är. Täljaren talar om hur många du har.' }),
      storst: step('Jämföra bråk', 'Jag kan jämföra två bråk.', 'brak', 2, { difficulty: 2, parts: [3, 4, 5, 6, 8], variant: 2 }),
      antal: step('En del av ett antal', 'Jag kan räkna ut en del av ett antal, som en femtedel av 20.', 'brak', 2, { difficulty: 2, parts: [2, 3, 4, 5], variant: 1, hint: 'En femtedel av 20: dela 20 i 5 lika delar. Varje del är 4.' }),
      flera: step('Flera delar av ett antal', 'Jag kan räkna ut flera delar av ett antal, som tre fjärdedelar av 20.', 'brak', 3, { difficulty: 3, parts: [3, 4, 6, 8], variant: 1 }),
      lika: step('Lika stora bråk', 'Jag kan se när två bråk är lika stora.', 'brak', 3, { difficulty: 3, parts: [4, 6, 8, 10], variant: 2, equal: true, hint: 'En halv är lika mycket som två fjärdedelar och fyra åttondelar.' }),
      tio: step('Femtedelar och tiondelar', 'Jag kan räkna ut femtedelar och tiondelar av ett antal.', 'brak', 3, { difficulty: 3, parts: [5, 10], variant: 1, hint: 'En tiondel av 40: dela med 10. Tre tiondelar är tre sådana.' }),
      dec: step('Tiondelar som decimaltal', 'Jag kan skriva tiondelar som decimaltal.', 'decimaltal', 1, { variant: 0, kinds: ['add'] }),
    },
    before: { template: 'division', level: 1 },
    plans: {
      4: ['grund', 'namn', 'storst', 'antal'],
      6: ['grund', 'namn', 'storst', 'antal', 'flera', 'lika'],
      8: ['grund', 'namn', 'storst', 'antal', 'flera', 'lika', 'tio', 'dec'],
    },
    repetition: step('Repetition', 'Jag tränar mer på att skriva och färga bråk.', 'brak', 1, { difficulty: 1, parts: [2, 3, 4, 5], variant: 0 }),
    challenge: step('Utmaning', 'Jag prövar att räkna ut flera delar av ett antal.', 'brak', 3, { difficulty: 3, parts: [3, 4, 5, 6, 8], variant: 1 }),
    challenge6: step('Utmaning', 'Jag prövar att skriva tiondelar som decimaltal.', 'decimaltal', 1, { variant: 0, kinds: ['add'] }),
    challenge8: step('Utmaning', 'Jag prövar att räkna med tiondelar som decimaltal.', 'decimaltal', 1, { variant: 1, pictures: false }),
    watch: [
      'Tror att ett större tal under strecket betyder en större del: {1/8} blir större än {1/4}. Fler delar betyder mindre bitar.',
      'Jämför täljare och nämnare var för sig: {2/3} och {3/5} blir svåra. Rita två lika långa remsor och jämför.',
      'Räknar {3/4} av 20 som 20 / 3. Dela först med nämnaren (en fjärdedel), ta sedan täljaren (tre sådana).',
    ],
  },

  // ---------- decimals ----------
  {
    area: 'decimaltal', grade: 4, title: 'Decimaltal: tiondelar och hundradelar',
    about: 'Från tiondelar i bild till att räkna med tiondelar och hundradelar.',
    steps: {
      tio: step('Tiondelar', 'Jag kan skriva tiondelar som decimaltal.', 'decimaltal', 1, { variant: 2 }),
      plus: step('Plus med tiondelar', 'Jag kan räkna plus med tiondelar.', 'decimaltal', 1, { variant: 0, kinds: ['add'], pictures: false, hint: 'Tio tiondelar blir en hel: 0,7 + 0,5 = 1,2.' }),
      minus: step('Minus med tiondelar', 'Jag kan räkna minus med tiondelar.', 'decimaltal', 1, { variant: 0, kinds: ['sub'], pictures: false, hint: 'Tänk i tiondelar: 1,2 är 12 tiondelar. 12 − 5 = 7 tiondelar.' }),
      vardag: step('Tiondelar i vardagen', 'Jag kan lösa uppgifter med tiondelar.', 'decimaltal', 1, { variant: 1, pictures: false }, 1),
      hundra: step('Hundradelar', 'Jag kan jämföra tal med tiondelar och hundradelar.', 'decimaltal', 2, { variant: 2 }, 1),
      hplus: step('Plus med hundradelar', 'Jag kan räkna plus med hundradelar – komma under komma.', 'decimaltal', 2, { variant: 0, kinds: ['add'], hint: 'Fyll på med en nolla så att talen blir lika långa: 2,5 + 0,35 är 2,50 + 0,35.' }),
      hminus: step('Minus med hundradelar', 'Jag kan räkna minus med hundradelar.', 'decimaltal', 2, { variant: 0, kinds: ['sub'], hint: 'Fyll på med en nolla så att talen blir lika långa: 2,5 − 0,35 är 2,50 − 0,35.' }),
      hvardag: step('Decimaltal i vardagen', 'Jag kan lösa uppgifter med decimaltal.', 'decimaltal', 2, { variant: 1 }, 1),
    },
    before: { template: 'brak', level: 2, focus: { difficulty: 2, parts: [10] }, from: 'Bråk: tiondelar' },
    plans: {
      4: ['tio', 'plus', 'minus', 'vardag'],
      6: ['tio', 'plus', 'minus', 'hundra', 'hplus', 'hminus'],
      8: ['tio', 'plus', 'minus', 'vardag', 'hundra', 'hplus', 'hminus', 'hvardag'],
    },
    repetition: step('Repetition', 'Jag tränar mer på tiondelar.', 'decimaltal', 1, { variant: 0 }),
    challenge: step('Utmaning', 'Jag prövar hundradelar.', 'decimaltal', 2, { variant: 2 }),
    challenge6: step('Utmaning', 'Jag prövar att räkna gånger och delat med 10 och 100.', 'decimaltal', 3, { variant: 2, kinds: ['mul', 'div'] }),
    challenge8: step('Utmaning', 'Jag prövar att räkna gånger och delat med 10 och 100.', 'decimaltal', 3, { variant: 2, kinds: ['mul', 'div'] }),
    watch: [
      'Läser decimalerna som ett heltal: 0,45 blir större än 0,5 för att 45 är större än 5. Fyll på med en nolla: 0,50.',
      'Räknar 0,7 + 0,5 = 0,12: tiondelarna läggs ihop utan att växla till en hel.',
      'Ställer upp utan komma under komma: 2,5 + 0,35 blir 0,60.',
    ],
  },
  {
    area: 'decimaltal', grade: 5, title: 'Decimaltal: räkna med tiondelar och hundradelar',
    about: 'Från att jämföra decimaltal till plus, minus och gånger och delat med 10 och 100.',
    steps: {
      tio: step('Tiondelar', 'Jag kan skriva och jämföra tiondelar.', 'decimaltal', 1, { variant: 2 }),
      hundra: step('Hundradelar', 'Jag kan jämföra tiondelar och hundradelar.', 'decimaltal', 2, { variant: 2 }, 1),
      plus: step('Plus', 'Jag kan räkna plus med decimaltal – komma under komma.', 'decimaltal', 2, { variant: 0, kinds: ['add'], hint: 'Fyll på med en nolla så att talen blir lika långa: 2,5 + 0,35 är 2,50 + 0,35.' }),
      minus: step('Minus', 'Jag kan räkna minus med decimaltal.', 'decimaltal', 2, { variant: 0, kinds: ['sub'], hint: 'Fyll på med en nolla så att talen blir lika långa: 2,5 − 0,35 är 2,50 − 0,35.' }),
      plusminus: step('Plus och minus', 'Jag kan räkna plus och minus med decimaltal.', 'decimaltal', 2, { variant: 0, hint: 'Skriv talen under varandra – komma under komma.' }),
      vardag: step('Decimaltal i vardagen', 'Jag kan lösa uppgifter med decimaltal.', 'decimaltal', 2, { variant: 1 }, 1),
      ganger: step('Gånger 10 och 100', 'Jag kan räkna decimaltal gånger 10 och 100.', 'decimaltal', 3, { variant: 2, kinds: ['mul'] }),
      delat: step('Delat med 10 och 100', 'Jag kan räkna decimaltal delat med 10 och 100.', 'decimaltal', 3, { variant: 2, kinds: ['div'], hint: 'Delat med 10: varje siffra flyttar ett steg åt höger.' }),
      tiohundra: step('Gånger och delat med 10 och 100', 'Jag kan räkna decimaltal gånger och delat med 10 och 100.', 'decimaltal', 3, { variant: 2, kinds: ['mul', 'div'] }),
      blandat: step('Blandat', 'Jag kan välja räknesätt och räkna med decimaltal.', 'decimaltal', 3, { variant: 1 }, 1),
    },
    before: { template: 'brak', level: 2, focus: { difficulty: 2, parts: [10] }, from: 'Bråk: tiondelar' },
    plans: {
      4: ['tio', 'hundra', 'plusminus', 'tiohundra'],
      6: ['tio', 'hundra', 'plus', 'minus', 'ganger', 'delat'],
      8: ['tio', 'hundra', 'plus', 'minus', 'vardag', 'ganger', 'delat', 'blandat'],
    },
    repetition: step('Repetition', 'Jag tränar mer på plus och minus med decimaltal.', 'decimaltal', 1, { variant: 0, pictures: false, hint: 'Tio tiondelar blir en hel: 0,7 + 0,5 = 1,2.' }),
    challenge: step('Utmaning', 'Jag prövar svårare uppgifter med decimaltal.', 'decimaltal', 3, { variant: 0 }),
    watch: [
      'Läser decimalerna som ett heltal: 0,45 blir större än 0,5 för att 45 är större än 5. Fyll på med en nolla: 0,50.',
      'Ställer upp utan komma under komma: 2,5 + 0,35 blir 0,60.',
      'Tror att gånger 10 betyder ”lägg till en nolla”: 3,4 · 10 blir 3,40. Siffrorna flyttar – varje siffra blir värd tio gånger mer.',
    ],
  },

  // ---------- percent ----------
  {
    area: 'procent', grade: 5, title: 'Procent: hundradelar och procent av',
    about: 'Från hundrarutan till 50 %, 25 % och 10 % av ett tal.',
    steps: {
      ruta: step('Procent är hundradelar', 'Jag kan visa procent i en hundraruta.', 'procent', 1, { variant: 1 }),
      alla: step('Alla procenttal', 'Jag kan läsa av och färga vilket procenttal som helst.', 'procent', 2, { variant: 1, hint: 'En hel rad är 10 rutor: 10 %. Räkna raderna först, sen rutorna.' }),
      byta: step('Procent, bråk och decimaltal', 'Jag kan byta mellan procent, bråk och decimaltal.', 'procent', 2, { variant: 2, kinds: ['convert'], pictures: false, hint: '50 % är en halv, 25 % en fjärdedel och 10 % en tiondel.' }),
      halften: step('Hälften och en fjärdedel', 'Jag kan räkna ut 50 % och 25 % av ett tal.', 'procent', 2, { variant: 2, kinds: ['of'], percents: [50, 25], pictures: false, hint: '50 % är hälften: dela med 2. 25 % är en fjärdedel: dela med 4.' }),
      tio: step('Tio procent i taget', 'Jag kan räkna ut 10 % – och bygga 20 % och 30 % av det.', 'procent', 2, { variant: 2, kinds: ['of'], percents: [10, 20, 30], pictures: false, hint: '10 % får du om du delar med 10. 20 % är dubbelt så mycket.' }),
      fler: step('Fler procenttal', 'Jag kan räkna ut 5 %, 15 % och 75 % av ett tal.', 'procent', 3, { variant: 2, kinds: ['of'], percents: [5, 15, 75], hint: '5 % är hälften av 10 %. 75 % är tre fjärdedelar.' }),
      rabatt: step('Rabatt', 'Jag kan räkna ut priset efter en rabatt.', 'procent', 3, { variant: 0, kinds: ['of', 'rabatt'], percents: [10, 20, 25, 50], hint: 'Räkna först ut rabatten. Dra sedan bort den från priset.' }, 1),
      blandat: step('Blandat', 'Jag kan välja sätt och räkna med procent.', 'procent', 3, { variant: 0 }, 1),
    },
    before: { template: 'decimaltal', level: 1 },
    plans: {
      4: ['ruta', 'byta', 'halften', 'tio'],
      6: ['ruta', 'alla', 'byta', 'halften', 'tio', 'rabatt'],
      8: ['ruta', 'alla', 'byta', 'halften', 'tio', 'fler', 'rabatt', 'blandat'],
    },
    repetition: step('Repetition', 'Jag tränar mer på procent som hundradelar – och på 10 % och 50 %.', 'procent', 1, { variant: 0, kinds: ['of'], percents: [10, 50] }),
    challenge: step('Utmaning', 'Jag prövar rabatt: vad blir det nya priset?', 'procent', 3, { variant: 0, kinds: ['of', 'rabatt'], percents: [10, 20, 25, 50] }),
    challenge6: step('Utmaning', 'Jag prövar att räkna ut hur många procent en del är.', 'procent', 3, { variant: 0, kinds: ['of', 'andel'] }),
    challenge8: step('Utmaning', 'Jag prövar att räkna ut hur många procent en del är.', 'procent', 3, { variant: 0, kinds: ['of', 'andel'] }),
    watch: [
      'Tar procenttalet som svaret: 50 % av 10 blir 50. Procent är alltid en del av en helhet.',
      'Glömmer helheten: 10 % av 200 kr och 10 % av 50 kr ses som lika mycket.',
      'Räknar ut rabatten men glömmer att dra den från priset.',
    ],
  },
  {
    area: 'procent', grade: 6, title: 'Procent: räkna med procent',
    about: 'Från sambandet med bråk och decimaltal till procent av ett tal, rabatt och andel.',
    steps: {
      ruta: step('Procent i en hundraruta', 'Jag kan läsa av och färga procent i en hundraruta.', 'procent', 2, { variant: 1, hint: 'En hel rad är 10 rutor: 10 %. Räkna raderna först, sen rutorna.' }),
      byta: step('Procent, bråk och decimaltal', 'Jag kan byta mellan procent, bråk och decimaltal.', 'procent', 2, { variant: 2, kinds: ['convert'], pictures: false, hint: '50 % är en halv, 25 % en fjärdedel och 10 % en tiondel.' }),
      enkla: step('Hälften, en fjärdedel, en tiondel', 'Jag kan räkna ut 50 %, 25 % och 10 % av ett tal.', 'procent', 2, { variant: 2, kinds: ['of'], percents: [50, 25, 10], pictures: false }),
      bygga: step('Bygga på 10 % och 25 %', 'Jag kan räkna ut 20 %, 30 %, 40 % och 75 % av ett tal.', 'procent', 3, { variant: 2, kinds: ['of'], percents: [20, 30, 40, 75], hint: 'Börja med 10 % och ta det flera gånger. 75 % är tre fjärdedelar.' }),
      sma: step('1 %, 5 % och 15 %', 'Jag kan räkna ut 1 %, 5 % och 15 % av ett tal.', 'procent', 3, { variant: 2, kinds: ['of'], percents: [5, 15, 1], hint: '1 % får du om du delar med 100. 5 % är hälften av 10 %.' }),
      rabatt: step('Rabatt', 'Jag kan räkna ut priset efter en rabatt.', 'procent', 3, { variant: 0, kinds: ['of', 'rabatt'], percents: [10, 20, 25, 50], hint: 'Räkna först ut rabatten. Dra sedan bort den från priset.' }, 1),
      andel: step('Hur många procent?', 'Jag kan räkna ut hur många procent en del är.', 'procent', 3, { variant: 0, kinds: ['of', 'andel'], hint: '12 av 25: gör om till hundradelar. 12 · 4 = 48, så 48 av 100.' }, 1),
      blandat: step('Blandat', 'Jag kan välja sätt och räkna med procent.', 'procent', 3, { variant: 0 }, 1),
    },
    before: { template: 'decimaltal', level: 2 },
    plans: {
      4: ['byta', 'enkla', 'bygga', 'rabatt'],
      6: ['ruta', 'byta', 'enkla', 'bygga', 'sma', 'rabatt'],
      8: ['ruta', 'byta', 'enkla', 'bygga', 'sma', 'rabatt', 'andel', 'blandat'],
    },
    repetition: step('Repetition', 'Jag tränar mer på 10 %, 25 % och 50 %.', 'procent', 2, { variant: 0, kinds: ['of'], percents: [10, 25, 50] }),
    challenge: step('Utmaning', 'Jag prövar att räkna ut hur många procent en del är.', 'procent', 3, { variant: 0, kinds: ['of', 'andel'] }),
    challenge8: step('Utmaning', 'Jag prövar blandade problem med procent.', 'procent', 3, { variant: 0 }),
    watch: [
      'Glömmer helheten: 10 % av 200 kr och 10 % av 50 kr ses som lika mycket.',
      'Räknar ut rabatten men glömmer att dra den från priset.',
      'Tror att två rabatter på 10 % är 20 %. Den andra rabatten räknas på det nya, lägre priset.',
    ],
  },
];

/** Every booklet there is: its area (a template's id) and grade. */
export const BOOKLETS: { area: string; grade: number; title: string; about: string }[] = DEFS.map(({ area, grade, title, about }) => ({ area, grade, title, about }));

/** The areas that have a booklet, in the templates' order, with the grades. */
export function bookletAreas(): { area: string; title: string; grades: number[] }[] {
  return SHEET_TEMPLATES.filter((t) => DEFS.some((d) => d.area === t.id))
    .map((t) => ({ area: t.id as string, title: t.title as string, grades: DEFS.filter((d) => d.area === t.id).map((d) => d.grade) }));
}

/** The booklet of an area for a grade (the nearest grade that has one); null for an area without booklets. */
export function bookletDef(area: string, grade: number): BookletDef | null {
  const own = DEFS.filter((d) => d.area === area);
  if (!own.length) return null;
  const g = nearestGrade(own.map((d) => d.grade), grade);
  return own.find((d) => d.grade === g)!;
}

export const cleanLength = (n: number): Length => (n === 4 || n === 8 ? n : 6);

// ---------- the planned booklet ----------

export type Role = 'intro' | 'practice' | 'repetition' | 'challenge';
export const ROLE_NAME: Record<Role, string> = { intro: 'Introduktion', practice: 'Övning', repetition: 'Repetition', challenge: 'Utmaning' };

export interface BookletSheet {
  /** "Blad 3": the number the pupil and the diagnosis use */
  no: number;
  role: Role;
  step: Step;
  sheet: Sheet;
}

/** The tasks of the diagnosis for one goal. */
export interface DiagnosisGroup {
  goal: string;
  /** the sheet that trains the goal: where to look again when a task went wrong */
  sheetNo: number;
  /** the tasks, numbered through the whole diagnosis, drawn like the sheet's own block */
  block: Block;
  /** a sheet of the same step (for the second calculation in the tests: the theme and the template) */
  source: Sheet;
}

export interface Booklet {
  area: string;
  grade: number;
  length: Length;
  theme: string;
  seed: string;
  title: string;
  about: string;
  /** the goals in order, each with the sheet that trains it: the checklists on the first and the last page */
  goals: { text: string; sheetNo: number }[];
  /** the practice sheets, in order (the first is the introduction) */
  sheets: BookletSheet[];
  diagnosis: { groups: DiagnosisGroup[]; total: number; /** this many right, or more: the challenge */ pass: number };
  repetition: BookletSheet;
  challenge: BookletSheet;
  /** the curriculum points the booklet covers (with their version) */
  lgr: CurriculumPoint[];
  curriculum: string;
  /** for the teacher: misconceptions to watch for */
  watch: string[];
  /** how many pages the pupil's part is: cover, sheets, diagnosis, repetition, challenge, summary */
  pages: number;
}

export interface BookletRequest { area: string; grade: number; length: number; theme: string; seed: string }

const TRIES = 300;

/** How many tasks the diagnosis asks per goal: fewer when there are more goals, and a figure takes more room. */
function diagnosisCount(kind: Block['kind'], length: Length, young: boolean): number {
  const figure = kind === 'clocks' || kind === 'fractions' || kind === 'hundreds';
  if (kind === 'words') return length === 4 ? 2 : 1;
  if (figure) return length === 4 || (kind === 'fractions' && length === 6 && !young) ? 4 : 2; // two rows of figures need a tall cell
  if (kind === 'compare') return length === 8 ? 2 : 4;
  return length === 4 ? (young ? 3 : 4) : length === 6 ? 3 : 2;
}

/** Plan the booklet. Unknown values fall back: the nearest grade with a booklet, six sheets, the plain theme. */
export function makeBooklet(req: BookletRequest): Booklet | null {
  const def = bookletDef(req.area, req.grade);
  if (!def) return null;
  const length = cleanLength(req.length);
  const seed = req.seed || 'a';
  const young = def.grade <= 3;
  const used = new Set<string>();
  // the secret words and the "Prata om" questions the earlier sheets had: a booklet does not say the same twice
  const words = new Set<string>();
  const talks = new Set<string>();
  const gradeFor = (template: string) => { const m = sheetTemplate(template)!; return m.grades.includes(def.grade) ? def.grade : nearestGrade(m.grades, def.grade); };

  /**
   * The sheet of a step, with no task that is on an earlier sheet of the booklet: the template is told what to
   * stay away from. When so little is left that it cannot fill the sheet, the seed that repeats least is used.
   */
  const plan = (st: Step, tag: string, recall: RecallFrom | null): Sheet => {
    const base = { template: st.template, grade: gradeFor(st.template), level: st.level, theme: req.theme, focus: { ...st.focus, goal: st.goal }, recall };
    const count = (blocks: Block[]) => blocks.map((b) => b.items.length).join();
    let sheet: Sheet | null = null, first: Sheet | null = null;
    for (let k = 0; k < 12 && !sheet; k++) {
      const s = `${seed}-${tag}-${k}`;
      if (count(draftBlocks({ ...base, seed: s, avoid: used })) !== count(draftBlocks({ ...base, seed: s }))) continue;
      const made = makeSheet({ ...base, seed: s, avoid: used, avoidWords: words });
      first = first || made;
      if (!talks.has(made.talk)) sheet = made;
    }
    // a "Prata om" that every seed gives (the template has one for the step) comes back: better than a task twice
    sheet = sheet || first;
    if (!sheet) {
      let best = '', least = Infinity;
      for (let k = 0; k < TRIES && least > 0; k++) {
        const s = `${seed}-${tag}-x${k}`;
        const keys = draftBlocks({ ...base, seed: s }).flatMap((b) => (b.items as Item[]).map((it) => taskKey(b, it)));
        const clash = keys.filter((key) => used.has(key)).length;
        if (clash < least) { least = clash; best = s; }
      }
      sheet = makeSheet({ ...base, seed: best, avoidWords: words });
    }
    for (const b of sheet.blocks) for (const it of b.items as Item[]) used.add(taskKey(b, it));
    if (sheet.mystery) words.add(sheet.mystery.word);
    talks.add(sheet.talk);
    return sheet;
  };
  // "Utmaningen" is the template's own problem on every third sheet; between them the pupil makes a task and explains one
  const OPEN = [
    'Skriv en egen uppgift som passar till bladet. Byt med en kompis och lös varandras uppgifter.',
    'Välj den svåraste uppgiften på bladet. Förklara för en kompis hur du löste den – rita gärna.',
  ];
  const openEnded = (sheet: Sheet, i: number): Sheet => (i % 3 === 0 ? sheet : { ...sheet, challenge: { text: OPEN[(i % 3) - 1], answer: 'eget svar – låt eleven visa och förklara', open: true } });
  const recallOf = (st: Step, no: number): RecallFrom => ({ template: st.template, grade: gradeFor(st.template), level: st.level, focus: st.focus, from: `Från blad ${no}` });

  const steps = def.plans[length].map((key) => def.steps[key]);
  const order = rngFrom(`${seed}:booklet:${def.area}:${def.grade}:${length}`);
  const sheets: BookletSheet[] = steps.map((st, i) => {
    // "Minns du?" looks back: the sheet before, and from the fourth sheet on any of the three before it
    const back = i === 0 ? -1 : i < 3 ? i - 1 : i - 1 - order.int(0, 2);
    const first: RecallFrom = { ...def.before, grade: gradeFor(def.before.template), from: def.before.from || (sheetTemplate(def.before.template)!.title as string) };
    return { no: i + 1, role: i === 0 ? 'intro' : 'practice', step: st, sheet: openEnded(plan(st, `b${i + 1}`, back < 0 ? first : recallOf(steps[back], back + 1)), i) };
  });
  // the diagnosis: for every goal a few new tasks of the kind its sheet practised
  let n = 0;
  const groups: DiagnosisGroup[] = sheets.map(({ step: st, no, sheet }) => {
    const at = Math.min(st.check ?? 0, sheet.blocks.length - 1);
    const model = sheet.blocks[at];
    const want = diagnosisCount(model.kind, length, young);
    const base = { template: st.template, grade: sheet.grade, level: st.level, theme: req.theme, focus: { ...st.focus, goal: st.goal } };
    const items: Item[] = [];
    const answers = new Set<string>();
    let source = sheet;
    for (let k = 0; k < 40 && items.length < want; k++) {
      const made = makeSheet({ ...base, seed: `${seed}-d${no}-${k}`, avoid: used });
      const block = made.blocks[Math.min(at, made.blocks.length - 1)];
      if (block.kind !== model.kind) continue;
      for (const it of block.items as Item[]) {
        const key = taskKey(block, it);
        const answer = `${it.codable === false ? key : ''}${it.answer}`;
        if (items.length >= want || used.has(key) || answers.has(answer)) continue;
        used.add(key); answers.add(answer);
        items.push({ ...it, pic: undefined } as Item); // the diagnosis asks without the supporting picture
        if (items.length === 1) source = made;
      }
    }
    for (const it of items) it.n = ++n;
    return { goal: st.goal, sheetNo: no, source, block: { ...model, stage: undefined, items } as Block };
  });

  // after the diagnosis: the two sheets it leads to
  const mid = Math.floor(steps.length / 2);
  const repetition: BookletSheet = { no: length + 1, role: 'repetition', step: def.repetition, sheet: plan(def.repetition, 'rep', recallOf(steps[mid], mid + 1)) };
  const chStep = (length === 8 && def.challenge8) || (length === 6 && def.challenge6) || def.challenge;
  const challenge: BookletSheet = { no: length + 2, role: 'challenge', step: chStep, sheet: plan(chStep, 'utm', recallOf(steps[steps.length - 1], steps.length)) };

  const all = [...sheets, repetition, challenge];
  const lgr = new Map<string, CurriculumPoint>();
  for (const { sheet } of all) for (const p of sheet.lgr) lgr.set(p.id, p);
  return {
    area: def.area, grade: def.grade, length, theme: all[0].sheet.theme, seed, title: def.title, about: def.about,
    goals: sheets.map(({ step: st, no }) => ({ text: st.goal, sheetNo: no })),
    sheets, repetition, challenge,
    diagnosis: { groups, total: n, pass: Math.ceil(n * 0.8) },
    lgr: [...lgr.values()].sort((a, b) => a.id.localeCompare(b.id)),
    curriculum: CURRICULUM.name,
    watch: def.watch,
    pages: length + 5,
  };
}

/** The pages of the pupil's part, in order, with their page numbers (the cover is page 1). */
export function bookletPages(b: Booklet) {
  const n = b.sheets.length;
  return { cover: 1, sheet: (i: number) => 2 + i, diagnosis: 2 + n, repetition: 3 + n, challenge: 4 + n, summary: 5 + n };
}

/** The answer key holds this many sheets on a page; the teacher's part is the page "Till läraren" and the key. */
export const KEY_PER_PAGE = 5;
export const teacherPages = (b: Booklet) => 1 + Math.ceil((b.sheets.length + 3) / KEY_PER_PAGE);
