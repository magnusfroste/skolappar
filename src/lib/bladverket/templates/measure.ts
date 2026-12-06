// The clock, money, measuring length, perimeter and bar charts.
import type { Block, Chart, ChartQuestion, ClockItem, CoinItem, DrawItem, GridItem, RulerItem, ShapeItem, TemplateDef, WordItem } from '../types.ts';
import { ASK, byLevel, cap, distinct, duel, mistake, names, sv } from './util.ts';

// ---------- the clock ----------

const MINUTE_WORDS: Record<number, string> = {
  0: '', 5: 'fem över', 10: 'tio över', 15: 'kvart över', 20: 'tjugo över', 25: 'fem i halv', 30: 'halv',
  35: 'fem över halv', 40: 'tjugo i', 45: 'kvart i', 50: 'tio i', 55: 'fem i',
};
const hour12 = (h: number) => ((h - 1 + 12) % 12) + 1;

/** 3:25 -> "fem i halv 4"; 7:00 -> "7" ("klockan 7"). */
export function clockWords(h: number, m: number): string {
  const words = MINUTE_WORDS[m];
  if (!words) return String(hour12(h));
  const next = m >= 25;
  return `${words} ${hour12(next ? h + 1 : h)}`;
}
export const digital = (h: number, m: number) => `${hour12(h)}:${String(m).padStart(2, '0')}`;
const clockAnswer = (h: number, m: number) => (m === 0 ? `klockan ${hour12(h)}` : clockWords(h, m));

const minutesFor = (level: number) => byLevel(level, [[0, 30], [0, 15, 30, 45], [5, 10, 20, 25, 35, 40, 50, 55, 15, 45]]);

export const klockan: TemplateDef = {
  id: 'klockan',
  variants: 3,
  make({ level, variant, theme, rng, focus }) {
    const taken = new Set<string>();
    const minutes = focus?.minutes?.length ? focus.minutes : minutesFor(level);
    const wholeOnly = minutes.every((m) => m === 0);
    const time = () => ({ h: rng.int(1, 12), m: rng.pick(minutes) });
    const read = (k: number): ClockItem[] => distinct(rng, k, () => {
      const { h, m } = time();
      return { h, m, mode: 'read' as const, answer: clockAnswer(h, m), note: digital(h, m) };
    }, (c) => c.answer, taken);
    const draw = (k: number): ClockItem[] => distinct(rng, k, () => {
      const { h, m } = time();
      return { h, m, mode: 'draw' as const, label: cap(clockAnswer(h, m)), answer: clockAnswer(h, m), codable: false, note: digital(h, m) };
    }, (c) => 'draw ' + c.answer, taken);
    const later = (k: number): WordItem[] => distinct(rng, k, () => {
      const { h, m } = time();
      // a sheet about whole hours only moves in whole hours ("halv" has not come yet)
      const add = wholeOnly ? rng.pick([60, 120, 180]) : byLevel(level, [rng.pick([60, 120, 30]), rng.pick([60, 30, 15, 45]), rng.pick([30, 45, 20, 90, 25])]);
      const t = h * 60 + m + add;
      const [who] = names(rng, 1);
      const place = rng.pick(theme.places);
      const dur = add === 60 ? 'en timme' : add === 120 ? 'två timmar' : add === 180 ? 'tre timmar' : add === 30 ? 'en halvtimme' : add === 90 ? 'en och en halv timme' : `${add} minuter`;
      const at = m === 0 ? clockAnswer(h, m) : `klockan ${clockAnswer(h, m)}`;
      return { text: `${who} är ${place} från ${at} och stannar i ${dur}. Vad är klockan då?`, answer: clockAnswer(Math.floor(t / 60), t % 60) };
    }, (w) => w.answer, taken);

    const toDigital = (k: number): GridItem[] => distinct(rng, k, () => {
      const { h, m } = time();
      return { prompt: `${cap(clockAnswer(h, m))} = □`, answer: digital(h, m) };
    }, (g) => g.answer, taken);
    const blocks: Block[] = variant === 0
      ? [{ stage: 'ova', kind: 'clocks', title: 'Vad är klockan?', items: read(3) }, { stage: 'prova', kind: 'clocks', title: 'Rita visarna', items: draw(3) }]
      : variant === 1
        ? [{ stage: 'ova', kind: 'clocks', title: 'Vad är klockan?', items: read(3) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: later(2) }]
        : [{ stage: 'ova', kind: 'clocks', title: 'Vad är klockan?', items: read(3) }, { stage: 'prova', kind: 'grid', title: 'Skriv tiden som på en digital klocka', cols: 2, items: toDigital(4) }];

    // the worked example shows the sheet's new thing: the last of a focus's minutes
    const ex = { h: rng.int(2, 10), m: focus?.minutes?.length ? minutes[minutes.length - 1] : byLevel(level, [30, 15, 25]) };
    const exWords = clockWords(ex.h, ex.m);
    const longHand = ex.m / 5;
    const cStart = { h: rng.int(2, 7), m: rng.pick([0, 15, 30]) };
    const cLen = byLevel(level, [90, 105, 135]);
    const cEnd = cStart.h * 60 + cStart.m + cLen;
    const durText = cLen === 90 ? '1 timme och 30 minuter' : cLen === 105 ? '1 timme och 45 minuter' : '2 timmar och 15 minuter';
    const exitT = [time(), time()];
    // "Vem har rätt?": "halv tre" is half an hour before three – the classic mix-up with the hour just passed
    const mh = rng.int(2, 10);
    // with a focus: a mix-up the sheet's own minutes can show
    const towards = [30, 45, 25, 35, 40, 50, 55].find((x) => minutes.includes(x));
    const mm = !focus?.minutes?.length ? (level === 3 ? 25 : 30) : towards ?? (wholeOnly ? 0 : minutes.find((x) => x > 0)!);
    const kind = mm === 0 ? 'hands' : mm < 25 ? 'past' : 'next';
    const pastAs: Record<number, string> = { 5: 'fem i', 10: 'tio i', 15: 'kvart i', 20: 'tjugo i' };
    const du = kind === 'hands' ? duel(rng, 'Klockan är 12.', `Klockan är ${hour12(mh)}.`)
      : kind === 'past' ? duel(rng, `Klockan är ${pastAs[mm]} ${hour12(mh)}.`, `Klockan är ${MINUTE_WORDS[mm]} ${hour12(mh)}.`)
        : duel(rng, `Klockan är ${MINUTE_WORDS[mm]} ${hour12(mh)}.`, `Klockan är ${MINUTE_WORDS[mm]} ${hour12(mh + 1)}.`);
    const one = time(), two = time();
    // a booklet's steps about time that passes and about digital time have their own mix-up and their own example
    const own = (() => {
      if (!focus) return null;
      const h = rng.int(2, 9);
      if (variant === 2 && minutes.includes(30)) {
        return mistake(rng, `Halv ${h + 1} skrivs ${h + 1}:30.`, `Halv ${h + 1} skrivs ${h}:30.`, `${h}:30`,
          `Svarar eleven ${h + 1}:30 har hen troligen skrivit timmen som sägs. Den digitala klockan visar timmen som har börjat – halv ${h + 1} är ${h}:30.`, { kind: 'clock', h, m: 30 });
      }
      if (variant === 1 && minutes.includes(45)) {
        return mistake(rng, `Kvart över ${h}.`, `Kvart över ${h + 1}.`, `kvart över ${h + 1}`,
          `Svarar eleven ”kvart över ${h}” har hen troligen flyttat den långa visaren men glömt att en ny timme börjar när den passerar 12.`, { kind: 'clock', h, m: 45 }, `Klockan är kvart i ${h + 1}. Vad är den en halvtimme senare?`);
      }
      if (variant === 1 && minutes.includes(30)) {
        return mistake(rng, `Halv ${h + 2}.`, `Klockan ${h + 1}.`, `klockan ${h + 1}`,
          `Svarar eleven ”halv ${h + 2}” har hen troligen lagt på en hel timme. En halvtimme är ett halvt varv för den långa visaren – från 6 upp till 12.`, { kind: 'clock', h, m: 30 }, `Klockan är halv ${h + 1}. Vad är den en halvtimme senare?`);
      }
      return null;
    })();
    const exAdd = wholeOnly ? 60 : 30;
    const exEnd = ex.h * 60 + ex.m + exAdd;
    const ownHowto = !focus ? null : variant === 1 ? {
      example: `${exAdd === 60 ? 'En timme' : 'En halvtimme'} efter ${ex.m === 0 ? `klockan ${hour12(ex.h)}` : exWords}?`,
      steps: [
        exAdd === 60 ? 'Långa visaren går ett helt varv.' : 'Långa visaren går ett halvt varv.',
        exAdd === 60 ? 'Den korta visaren går till nästa siffra.' : `Den hamnar på ${((ex.m + 30) % 60) / 5 || 12}.${ex.m >= 30 ? ' En ny timme börjar.' : ''}`,
        `Klockan blir ${clockAnswer(Math.floor(exEnd / 60), exEnd % 60).replace(/^klockan /, '')}.`,
      ],
      visual: { kind: 'clock' as const, h: ex.h, m: ex.m },
    } : variant === 2 ? {
      example: `Skriv ${ex.m === 0 ? `klockan ${hour12(ex.h)}` : exWords} som på en digital klocka.`,
      steps: [
        `Vilken timme har börjat? Den korta visaren har ${ex.m === 0 ? 'kommit till' : 'passerat'} ${hour12(ex.h)}.`,
        `Hur många minuter har gått? ${ex.m === 0 ? 'Inga: 00.' : `Den långa visaren pekar på ${longHand}: ${ex.m} minuter.`}`,
        `${cap(ex.m === 0 ? `klockan ${hour12(ex.h)}` : exWords)} = ${digital(ex.h, ex.m)}`,
      ],
      visual: { kind: 'clock' as const, h: ex.h, m: ex.m },
    } : null;
    return {
      goal: byLevel(level, ['Jag kan läsa klockan: hel och halv.', 'Jag kan läsa kvart över och kvart i.', 'Jag kan läsa klockan på fem minuter när.']),
      misconception: own || {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${clockAnswer(mh, mm)} (${digital(mh, mm)})`,
        wrong: kind === 'hands' ? 'Svarar eleven 12 har hen troligen läst den långa visaren som timvisare. Den korta visaren visar timmen.'
          : kind === 'past' ? `Svarar eleven ”${pastAs[mm]} ${hour12(mh)}” har hen troligen blandat ihop över och i. Den långa visaren är på väg bort från 12 – då är det över.`
            : `Svarar eleven ”${MINUTE_WORDS[mm]} ${hour12(mh)}” har hen troligen läst timmen som den korta visaren just passerat. På svenska räknar ”halv” mot nästa hel timme.`,
        visual: { kind: 'clock', h: mh, m: mm },
      },
      talk: focus && variant === 1 ? 'Hur lång är en halvtimme? Vad hinner man göra på en kvart – och vad tar en hel timme?'
        : focus && variant === 2 ? 'Var ser ni digitala klockor? Varför står det 14:30 ibland, när klockan är halv tre?'
        : focus && !minutes.includes(30) && (minutes.includes(15) || minutes.includes(45)) ? 'En kvart är en fjärdedel av en timme. Vad mer kan man dela i fjärdedelar? Hur många minuter är tre kvart?'
        : 'Varför säger vi ”halv tre” när klockan är 2:30? Hur säger man det på andra språk som finns i klassen?',
      howto: ownHowto || {
        example: 'Vad är klockan?',
        steps: ex.m === 0
          ? ['Den långa visaren pekar på 12 – hel timme.', `Den korta visaren pekar på ${hour12(ex.h)}.`, `Klockan är ${hour12(ex.h)}.`]
          : [
            `Den långa visaren pekar på ${longHand} – ${MINUTE_WORDS[ex.m]}.`,
            `Den korta visaren är mellan ${hour12(ex.h)} och ${hour12(ex.h + 1)}.`,
            `Klockan är ${exWords}.`,
          ],
        visual: { kind: 'clock', h: ex.h, m: ex.m },
      },
      hint: byLevel(level, [
        'Den korta visaren visar timmen. Den långa visar minuterna.',
        'Kvart över: den långa visaren pekar på 3. Kvart i: på 9.',
        'Varje siffra är 5 minuter för den långa visaren. Halv är när den pekar rakt ner.',
      ]),
      blocks,
      challenge: {
        text: `Filmen börjar ${clockAnswer(cStart.h, cStart.m)} och är ${durText} lång. Vad är klockan när filmen slutar?`,
        answer: clockAnswer(Math.floor(cEnd / 60), cEnd % 60),
      },
      exit: exitT.map(({ h, m }) => ({
        q: m === 0 ? `Långa visaren pekar på 12, korta på ${hour12(h)}. Vad är klockan?`
          : `Långa visaren pekar på ${m / 5}, korta mellan ${hour12(h)} och ${hour12(h + 1)}. Vad är klockan?`,
        answer: clockAnswer(h, m),
      })),
      // short enough for a later sheet's "Minns du?"
      recall: [
        { q: `En timme efter ${clockAnswer(one.h, one.m)}?`, answer: clockAnswer(one.h + 1, one.m) },
        { q: `En timme före ${clockAnswer(two.h, two.m)}?`, answer: clockAnswer(two.h - 1, two.m) },
      ],
    };
  },
};

// ---------- money ----------

const COINS = [1, 2, 5, 10];
const NOTES = [20, 50, 100, 200];

function purse(rng: TemplateInput['rng'], level: number, grade: number): number[] {
  const kinds = byLevel(level, [grade <= 1 ? [1, 2, 5] : COINS, [...COINS, 20, 50], [5, 10, 20, 50, 100, 200]]);
  let k = byLevel(level, [rng.int(3, 4), rng.int(3, 5), rng.int(3, 5)]);
  // the purse is drawn on one line beside its answer: a note is wider than a coin, so many notes means fewer pieces
  for (;;) {
    const out: number[] = [];
    for (let i = 0; i < k; i++) out.push(rng.pick(kinds));
    const width = out.reduce((w, v) => w + (v >= 20 ? 17 : 10) + 1.4, 0);
    if (width <= 56) return out.sort((a, b) => b - a);
    if (out.length > 3 && rng.chance(0.5)) k--;
  }
}
type TemplateInput = import('../types.ts').TemplateInput;

export const pengar: TemplateDef = {
  id: 'pengar',
  variants: 3,
  make({ grade, level, variant, theme, rng }) {
    const taken = new Set<string>();
    const coins = (k: number): CoinItem[] => distinct(rng, k, () => {
      const money = purse(rng, level, grade);
      const sum = money.reduce((a, b) => a + b, 0);
      return { money, answer: `${sum} kr` };
    }, (c) => c.answer, taken);
    const price = () => byLevel(level, [rng.int(3, 9), rng.int(12, 45), rng.int(25, 180)]);
    const shopping = (k: number): WordItem[] => distinct(rng, k, () => {
      const [a, b] = rng.shuffle(theme.shop).slice(0, 2);
      const [who] = names(rng, 1);
      const pa = price(), pb = price();
      return { text: `${who} köper ${a.name} för ${pa} kr och ${b.name} för ${pb} kr. Hur mycket kostar det tillsammans?`, answer: `${pa + pb} kr` };
    }, (w) => w.answer, taken);
    const change = (k: number): WordItem[] => distinct(rng, k, () => {
      const item = rng.pick(theme.shop);
      const pay = byLevel(level, [10, rng.pick([20, 50]), rng.pick([100, 200])]);
      const p = rng.int(Math.ceil(pay / 4), pay - 1);
      return { text: `${cap(item.def)} kostar ${p} kr. Du betalar med ${pay} kr. Hur mycket får du tillbaka?`, answer: `${pay - p} kr` };
    }, (w) => w.answer, taken);
    const sums = (k: number): GridItem[] => distinct(rng, k, () => {
      const a = price(), b = byLevel(level, [rng.int(2, 9), rng.int(5, 30), rng.int(15, 99)]);
      const minus = rng.chance(0.4) && a > b;
      return { prompt: `${a} kr ${minus ? '−' : '+'} ${b} kr = □ kr`, answer: `${minus ? a - b : a + b} kr` };
    }, (g) => g.answer, taken);

    const blocks: Block[] = variant === 0
      ? [{ stage: 'ova', kind: 'coins', title: 'Hur mycket pengar?', items: coins(4) }, { stage: 'prova', kind: 'words', title: 'Handla', items: shopping(2) }]
      : variant === 1
        ? [{ stage: 'ova', kind: 'coins', title: 'Hur mycket pengar?', items: coins(4) }, { stage: 'prova', kind: 'words', title: 'Växel tillbaka', items: change(2) }]
        : [{ stage: 'ova', kind: 'coins', title: 'Hur mycket pengar?', items: coins(4) }, { stage: 'prova', kind: 'grid', title: 'Räkna med kronor', cols: grade <= 3 ? 2 : 3, items: sums(grade <= 3 ? 2 : 3) }, { stage: 'prova', kind: 'words', title: 'Växel tillbaka', items: change(1) }];

    const exMoney = byLevel(level, [[5, 2, 1, 1], [20, 10, 5, 2], [100, 50, 20, 5]]);
    const exSum = exMoney.reduce((a, b) => a + b, 0);
    // challenge: pay an amount with only fives and twos (all the ways, in the key)
    const target = byLevel(level, [rng.pick([9, 11, 12, 13]), rng.pick([17, 19, 21, 23]), rng.pick([27, 31, 33, 37])]);
    const ways: string[] = [];
    for (let f = 0; f * 5 <= target; f++) if ((target - f * 5) % 2 === 0) { const t = (target - f * 5) / 2; ways.push(`${f} ${f === 1 ? 'femkrona' : 'femkronor'} och ${t} ${t === 1 ? 'tvåkrona' : 'tvåkronor'}`); }
    // "Vem har rätt?": most coins is not most money
    const [small, big, word] = byLevel(level, [[1, 5, 'enkronor'], [2, 20, 'tvåkronor'], [10, 100, 'tiokronor']] as [[number, number, string], [number, number, string], [number, number, string]]);
    const many = rng.int(3, Math.floor((big - 1) / small));
    const du = duel(rng, `Jag har ${many} ${word}. Jag har flest, så jag har mest pengar!`, `Jag har en ${big}-${big >= 20 ? 'lapp' : 'krona'}. Det är mest pengar!`);
    return {
      goal: byLevel(level, ['Jag kan räkna hur mycket pengar det är.', 'Jag kan räkna med mynt och sedlar upp till 100 kr.', 'Jag kan handla och räkna ut växeln.']),
      misconception: {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${big} kr är mer än ${many * small} kr`,
        wrong: `Svarar eleven ${du.wrongWho} har hen troligen räknat antalet mynt i stället för vad de är värda.`,
      },
      talk: 'Hur betalar man 37 kr med så få mynt och sedlar som möjligt? Finns det fler sätt?',
      howto: {
        example: 'Hur mycket pengar?',
        steps: [`Börja med det största: ${exMoney[0]} kr.`, `Räkna vidare, en i taget: ${exMoney.map((_, i) => exMoney.slice(0, i + 1).reduce((a, b) => a + b, 0)).join(', ')}.`, `Det är ${exSum} kr.`],
        visual: { kind: 'coins', money: exMoney },
      },
      hint: byLevel(level, ['Räkna de största mynten först, sen de små.', 'Lägg ihop sedlarna först. Sen mynten.', 'Växel: räkna uppåt från priset till det du betalar med.']),
      blocks,
      challenge: { text: `Du har bara femkronor och tvåkronor. Hur kan du betala exakt ${target} kr? Hitta fler sätt!`, answer: ways.join(' · ') },
      exit: [
        { q: `${exMoney.slice(1).join(' kr + ')} kr = □ kr`, answer: `${exSum - exMoney[0]} kr` },
        (() => { const pay = byLevel(level, [10, 20, 100]); const p = rng.int(Math.ceil(pay / 3), pay - 1); return { q: `Något kostar ${p} kr. Du betalar med ${pay} kr. Hur mycket får du tillbaka?`, answer: `${pay - p} kr` }; })(),
      ],
    };
  },
};

// ---------- measuring length ----------


export const mata: TemplateDef = {
  id: 'mata',
  variants: 3,
  make({ grade, level, variant, rng }) {
    const taken = new Set<string>();
    const length = () => byLevel(level, [rng.int(3, 14) * 10, rng.int(4, 28) * 5, rng.int(25, 140)]);
    const answerFor = (mm: number) => (level === 3 ? `${mm} mm` : mm % 10 === 0 ? `${mm / 10} cm` : `${sv(mm / 10)} cm`);
    const rulers = (k: number): RulerItem[] => distinct(rng, k, () => {
      // level 3: the thing does not start at 0 – read both ends
      const start = level === 3 ? rng.int(1, 3) * 10 : 0;
      const mm = Math.min(length(), 140 - start); // the ruler on the sheet is 14 cm
      return { mm, start, answer: answerFor(mm), note: level === 3 ? `${sv(mm / 10)} cm` : `${mm} mm` };
    }, (r) => r.answer, taken);
    const drawLines = (k: number): DrawItem[] => distinct(rng, k, () => {
      const mm = byLevel(level, [rng.int(3, 12) * 10, rng.int(5, 24) * 5, rng.int(25, 120)]);
      const label = level === 3 ? `${mm} mm` : mm % 10 === 0 ? `${mm / 10} cm` : `${sv(mm / 10)} cm`;
      return { text: `Rita en linje som är ${label} lång. Börja vid pricken.`, answer: label, area: 'line' as const, codable: false };
    }, (d) => 'draw' + d.answer, new Set());
    const units = (k: number): GridItem[] => distinct(rng, k, () => {
      const kind = rng.int(0, level === 3 ? 3 : 1);
      if (kind === 0) { const c = rng.int(2, 15); return { prompt: `${c} cm = □ mm`, answer: `${c * 10} mm` }; }
      if (kind === 1) { const c = rng.int(2, 15) * 10; return { prompt: `${c} mm = □ cm`, answer: `${c / 10} cm` }; }
      if (kind === 2) { const m = rng.int(2, 9); return { prompt: `${m} m = □ cm`, answer: `${m * 100} cm` }; }
      const c = rng.int(12, 98); return { prompt: `${c} mm = □ cm`, answer: `${sv(c / 10)} cm` };
    }, (g) => g.answer, taken);

    let blocks: Block[];
    let items: RulerItem[];
    if (variant === 0) {
      items = rulers(3);
      // the pencils carry the numbers of their tasks (the rulers are the sheet's first tasks: 1, 2, 3)
      const sorted = items.map((r, i) => ({ ...r, L: i + 1 })).sort((a, b) => b.mm - a.mm);
      const diff = sorted[0].mm - sorted[sorted.length - 1].mm;
      const fmt = (mm: number) => (level === 3 ? `${mm} mm` : mm % 10 === 0 ? `${mm / 10} cm` : `${sv(mm / 10)} cm`);
      blocks = [
        { stage: 'ova', kind: 'rulers', title: 'Hur långa är pennorna?', items },
        { stage: 'prova', kind: 'words', title: 'Jämför', items: [
          { text: `Vilken penna är längst – nummer 1, 2 eller 3? Hur mycket längre är den än den kortaste?`, answer: `nr ${sorted[0].L}, ${fmt(diff)}` },
        ] },
      ];
    } else if (variant === 1) {
      items = rulers(2);
      blocks = [{ stage: 'ova', kind: 'rulers', title: 'Hur långa är pennorna?', items }, { stage: 'prova', kind: 'draw', title: 'Rita med linjalen', items: drawLines(2) }];
    } else {
      items = rulers(level === 1 || grade <= 3 ? 2 : 3);
      blocks = level === 1
        ? [{ stage: 'ova', kind: 'rulers', title: 'Hur långa är pennorna?', items }, { stage: 'prova', kind: 'draw', title: 'Rita med linjalen', items: drawLines(2) }]
        : [{ stage: 'ova', kind: 'rulers', title: 'Hur långa är pennorna?', items }, { stage: 'prova', kind: 'grid', title: 'Byt enhet', cols: 3, items: units(3) }];
    }
    const exMm = byLevel(level, [60, 75, 83]);
    const a = rng.int(3, 6), times = rng.int(2, 3);
    // "Vem har rätt?": reading the end without looking at where the thing starts
    const ms = rng.int(1, 3) * 10, ml = rng.int(4, 9) * 10;
    const du = duel(rng, `Pennan är ${(ms + ml) / 10} cm.`, `Pennan är ${ml / 10} cm.`);
    const exStart = level === 3 ? 20 : 0;
    return {
      goal: byLevel(level, ['Jag kan mäta med linjal i hela centimeter.', 'Jag kan mäta i centimeter och halva centimeter.', 'Jag kan mäta i millimeter, även när starten inte är 0.']),
      misconception: {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${ml / 10} cm`,
        wrong: `Svarar eleven ${(ms + ml) / 10} cm har hen troligen läst av där pennan slutar utan att se att den börjar vid ${ms / 10}, inte vid 0.`,
        visual: { kind: 'ruler', mm: ml, start: ms },
      },
      talk: 'Mät bänken med händerna först. Varför får vi olika svar – och varför behöver vi centimeter?',
      howto: {
        example: 'Hur lång är pennan?',
        steps: level === 3
          ? ['Pennan börjar vid 2 cm = 20 mm.', `Den slutar vid ${exStart + exMm} mm.`, `${exStart + exMm} − ${exStart} = ${exMm} mm.`]
          : ['Lägg linjalens 0 vid ena änden.', 'Läs av där den andra änden slutar.', `Pennan är ${answerFor(exMm)}.`],
        visual: { kind: 'ruler', mm: exMm, start: exStart },
      },
      hint: byLevel(level, ['Börja alltid vid 0 – inte vid kanten på linjalen!', 'Ett litet streck mitt emellan två siffror är en halv centimeter.', '1 cm = 10 mm. Räkna de hela centimetrarna först, sen de små strecken.']),
      blocks,
      challenge: { text: `En mask är ${a} cm lång. En annan mask är ${times === 2 ? 'dubbelt' : 'tre gånger'} så lång. Hur många millimeter är de tillsammans?`, answer: `${(a + a * times) * 10} mm` },
      exit: [{ q: 'Hur många millimeter är 1 centimeter?', answer: '10 mm' }, (() => { const x = rng.int(4, 9), y = rng.int(10, 15); return { q: `En penna är ${y} cm och en annan ${x} cm. Hur mycket längre är den första?`, answer: `${y - x} cm` }; })()],
    };
  },
};

// ---------- perimeter ----------

function shapeItem(rng: TemplateInput['rng'], level: number, grade: number): ShapeItem {
  const big = grade >= 5 ? 14 : 9;
  const kinds = byLevel(level, [['rect', 'square', 'triangle'], ['rect', 'square', 'triangle', 'lshape', 'pentagon'], ['rect', 'square', 'lshape', 'hexagon', 'missing']]);
  const kind = rng.pick(kinds);
  if (kind === 'square') {
    const s = rng.int(2, big - 2);
    return { shape: 'square', w: s, h: s, sides: level === 1 ? [s, s, s, s] : [s, null, null, null], answer: `${4 * s} cm`, ask: level === 1 ? undefined : 'kvadrat' };
  }
  if (kind === 'rect' || kind === 'missing') {
    let w = rng.int(3, big), h = rng.int(2, Math.min(big - 1, 7));
    if (w < h) [w, h] = [h, w]; // the long side is drawn across: "the short side" is the one standing
    if (w === h) w += 1;
    if (kind === 'missing') {
      // the perimeter is given, one side is missing
      return { shape: 'rect', w, h, sides: [w, null, null, null], ask: `Omkretsen är ${2 * (w + h)} cm`, answer: `${h} cm` };
    }
    return { shape: 'rect', w, h, sides: level === 1 ? [w, h, w, h] : [w, h, null, null], answer: `${2 * (w + h)} cm` };
  }
  if (kind === 'triangle') {
    for (;;) {
      const a = rng.int(3, big), b = rng.int(3, big), c = rng.int(3, big);
      if (a + b <= c + 1 || a + c <= b + 1 || b + c <= a + 1) continue;
      return { shape: 'triangle', sides: [a, b, c], answer: `${a + b + c} cm` };
    }
  }
  if (kind === 'lshape') {
    // outer w x h with a w2 x h2 corner taken away: six sides
    const w = rng.int(5, big), h = rng.int(4, Math.min(big, 8));
    const w2 = rng.int(2, w - 2), h2 = rng.int(2, h - 2); // a notch deep enough for its two labels
    // clockwise from the top left corner: top, down into the notch, across it, down the right, bottom, left
    const sides = [w - w2, h2, w2, h - h2, w, h];
    return { shape: 'lshape', w, h, sides: level === 3 ? [null, h2, w2, null, w, h] : sides, answer: `${2 * (w + h)} cm` };
  }
  const n = kind === 'pentagon' ? 5 : 6;
  const s = rng.int(2, 7);
  return { shape: kind as 'pentagon' | 'hexagon', sides: [s, ...Array(n - 1).fill(null)], ask: 'alla sidor lika långa', answer: `${n * s} cm` };
}

export const omkrets: TemplateDef = {
  id: 'omkrets',
  variants: 3,
  make({ grade, level, variant, theme, rng }) {
    const taken = new Set<string>();
    const shapes = (k: number): ShapeItem[] => distinct(rng, k, () => shapeItem(rng, level, grade), (s) => s.answer, taken);
    const fences = (k: number): WordItem[] => distinct(rng, k, () => {
      let w = rng.int(4, 30) * (grade >= 5 ? 2 : 1), h = rng.int(3, 20);
      if (h > w) [w, h] = [h, w];
      if (h === w) w += 1;
      const place = rng.pick(['en rabatt', 'en sandlåda', 'en hage', 'en innergård', 'en gräsmatta']);
      return level === 3
        ? { text: `${cap(place)} är ${w} m lång och ${h} m bred. Hur långt är det runt? Hur stor är arean?`, answer: `${2 * (w + h)} m, ${w * h} m²` }
        : { text: `${cap(place)} är ${w} m lång och ${h} m bred. Hur långt är det runt hela?`, answer: `${2 * (w + h)} m` };
    }, (w) => w.answer, taken);
    const per = byLevel(level, [10, 12, 16]);
    const draw: DrawItem[] = [{ text: `Rita en rektangel med omkretsen ${per} cm. Varje ruta är 1 cm.`, answer: `t.ex. ${per / 2 - 2} cm och 2 cm`, area: 'grid', codable: false }];
    const drawTwo: DrawItem[] = [{ text: `Rita två olika rektanglar med omkretsen ${per} cm. Varje ruta är 1 cm.`, answer: `t.ex. ${per / 2 - 2} cm och 2 cm, ${per / 2 - 1} cm och 1 cm`, area: 'grid', codable: false }];

    const blocks: Block[] = variant === 0
      ? [{ stage: 'ova', kind: 'shapes', title: 'Hur lång är omkretsen?', items: shapes(3) }, { stage: 'prova', kind: 'words', title: 'Runt hela', items: fences(2) }]
      : variant === 1
        ? [{ stage: 'ova', kind: 'shapes', title: 'Hur lång är omkretsen?', items: shapes(3) }, { stage: 'prova', kind: 'draw', title: 'Rita själv', items: draw }]
        : [{ stage: 'ova', kind: 'shapes', title: 'Hur lång är omkretsen?', items: shapes(3) }, { stage: 'prova', kind: 'draw', title: 'Rita själv', items: drawTwo }];
    const ew = rng.int(4, 6), eh = rng.int(2, 3);
    const cs = rng.int(4, 9);
    const cw = rng.int(6, 10), cOther = rng.int(2, cw - 1);
    // "Vem har rätt?": multiplying the sides (area) instead of going round
    let mw = rng.int(3, 7);
    const mh = rng.int(2, 5);
    if (mw * mh === 2 * (mw + mh) || mw === mh) mw += 1;
    const du = duel(rng, `Omkretsen är ${mw * mh} cm, för ${mw} · ${mh} = ${mw * mh}.`, `Omkretsen är ${2 * (mw + mh)} cm.`);
    return {
      goal: byLevel(level, ['Jag kan räkna ut omkretsen – hela vägen runt.', 'Jag kan räkna ut omkretsen av olika figurer.', 'Jag kan hitta en sida som saknas när jag vet omkretsen.']),
      misconception: {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${2 * (mw + mh)} cm`,
        wrong: `Svarar eleven ${mw * mh} cm har hen troligen blandat ihop omkrets med area (multiplicerat sidorna).`,
        visual: { kind: 'shape', item: { shape: 'rect', w: mw, h: mh, sides: [mw, mh, null, null], answer: '' } },
      },
      talk: 'Kan två figurer ha samma omkrets men se helt olika ut? Rita två på rutat papper och jämför.',
      howto: {
        example: 'Hur lång är omkretsen?',
        steps: ['Omkrets är hela vägen runt figuren.', `Lägg ihop alla sidor: ${ew} + ${eh} + ${ew} + ${eh} = ${2 * (ew + eh)}`, `Omkretsen är ${2 * (ew + eh)} cm.`],
        visual: { kind: 'shape', item: { shape: 'rect', w: ew, h: eh, sides: [ew, eh, ew, eh], answer: '' } },
      },
      hint: byLevel(level, ['Sätt en prick där du börjar och gå runt. Bocka av varje sida!', 'I en rektangel är motstående sidor lika långa.', 'Saknas en sida? Ta omkretsen minus det du vet – och dela med två.']),
      blocks,
      challenge: level === 3
        ? { text: `En rektangel har omkretsen ${2 * (cw + cOther)} cm. Ena sidan är ${cw} cm. Hur lång är den andra?`, answer: `${cOther} cm` }
        : { text: `En kvadrat har omkretsen ${4 * cs} cm. Hur lång är en sida?`, answer: `${cs} cm` },
      exit: [
        (() => { const s = rng.int(3, 8); return { q: `En kvadrat har sidan ${s} cm. Omkrets?`, answer: `${4 * s} cm` }; })(),
        (() => { const w = rng.int(4, 9), h = rng.int(2, 3); return { q: `En rektangel är ${w} cm och ${h} cm. Omkrets?`, answer: `${2 * (w + h)} cm` }; })(),
      ],
    };
  },
};

// ---------- bar charts ----------

function makeChart(rng: TemplateInput['rng'], level: number, grade: number, theme: TemplateInput['theme']): Chart {
  const step = byLevel(level, [1, 2, grade >= 4 ? 10 : 5]);
  const top = byLevel(level, [10, 20, grade >= 4 ? 100 : 50]);
  const n = level === 1 ? 4 : 5;
  const values = rng.shuffle(Array.from({ length: top / step }, (_, i) => (i + 1) * step)).slice(0, n);
  return {
    caption: theme.chart.caption,
    bars: theme.chart.labels.slice(0, n).map((label, i) => ({ label, value: values[i] })),
    step: level === 1 ? 1 : step, max: top,
  };
}

export const diagram: TemplateDef = {
  id: 'diagram',
  variants: 3,
  make({ grade, level, variant, theme, rng }) {
    const chart = makeChart(rng, level, grade, theme);
    const unit = theme.chart.unit;
    const bars = chart.bars;
    const byValue = [...bars].sort((a, b) => b.value - a.value);
    const total = bars.reduce((s, b) => s + b.value, 0);
    const lower = (s: string) => s.toLocaleLowerCase('sv');
    const pool: ChartQuestion[] = [];
    for (const b of rng.shuffle(bars).slice(0, 3)) pool.push({ q: `Hur många ${unit.pl} visar stapeln ${b.label}?`, answer: String(b.value) });
    pool.push({ q: 'Vilken stapel är högst?', answer: byValue[0].label });
    pool.push({ q: 'Vilken stapel är lägst?', answer: byValue[byValue.length - 1].label });
    const [x, y] = rng.shuffle(bars).slice(0, 2).sort((a, b) => b.value - a.value);
    pool.push({ q: `Hur mycket högre är stapeln ${x.label} än stapeln ${y.label}?`, answer: String(x.value - y.value) });
    if (level >= 2) {
      const [p, q] = rng.shuffle(bars).slice(0, 2);
      pool.push({ q: `Hur mycket är ${p.label} och ${q.label} tillsammans?`, answer: String(p.value + q.value) });
    }
    if (level === 3) {
      const double = bars.find((b) => bars.some((c) => c !== b && c.value * 2 === b.value));
      if (double) pool.push({ q: `Vilken stapel är dubbelt så hög som en annan?`, answer: double.label });
      pool.push({ q: `Hur mycket ska stapeln ${byValue[byValue.length - 1].label} växa för att bli lika hög som ${byValue[0].label}?`, answer: String(byValue[0].value - byValue[byValue.length - 1].value) });
    }
    // every answer different (the secret code needs it)
    const seen = new Set<string>();
    const questions = pool.filter((p) => (seen.has(p.answer) ? false : (seen.add(p.answer), true)));
    const want = [7, 5, 6][variant] ?? 6;
    const readQs = questions.filter((p) => pool.indexOf(p) < 5).slice(0, variant === 1 ? 3 : 4);
    const compareQs = rng.shuffle(questions.filter((p) => pool.indexOf(p) >= 5)).slice(0, variant === 2 || grade <= 3 ? 1 : 2);
    const ordered = readQs;

    // a table to draw from (variant 1): same labels, other numbers
    const other = makeChart(rng, level, grade, theme);
    const blocks: Block[] = [{ stage: 'ova', kind: 'chart', title: 'Läs diagrammet', chart, items: ordered }];
    // layout 2 ends with a question of the pupil's own, in the same block (one heading less on a full page)
    const own: WordItem[] = variant === 2 ? [{ text: 'Skriv en egen fråga om diagrammet. Byt med en kompis och svara!', answer: 'Egen fråga', codable: false }] : [];
    if (variant !== 1) blocks.push({ stage: 'prova', kind: 'words', title: variant === 2 ? 'Jämför och fråga' : 'Jämför staplarna', items: [...compareQs.map((c) => ({ text: c.q, answer: c.answer })), ...own] });
    if (variant === 1) blocks.push({ stage: 'prova', kind: 'drawchart', title: 'Rita staplarna', chart: { ...other, caption: 'Rita ett eget diagram' }, items: [{ answer: other.bars.map((b) => `${b.label} ${b.value}`).join(', '), codable: false }] });

    const ex = { caption: 'Exempel', bars: [{ label: 'A', value: 3 * chart.step }, { label: 'B', value: 5 * chart.step }, { label: 'C', value: 2 * chart.step }], step: chart.step, max: 6 * chart.step };
    const lowest = byValue[byValue.length - 1];
    // the lowest bar grows; the amount is chosen so that no two bars end up equal
    const add = [2, 3, 4, 5, 6, 7].map((k) => k * chart.step).find((a) => !bars.some((b) => b !== lowest && b.value === lowest.value + a)) ?? chart.step;
    const newOrder = bars.map((b) => ({ ...b, value: b === lowest ? b.value + add : b.value })).sort((a, b) => b.value - a.value);
    // "Vem har rätt?": counting bars instead of reading them
    const du = duel(rng, `Det är ${bars.length} ${unit.pl}, för det är ${bars.length} staplar.`, `Det är ${total} ${unit.pl}.`);
    return {
      goal: byLevel(level, ['Jag kan läsa av ett stapeldiagram.', 'Jag kan jämföra och lägga ihop staplar.', 'Jag kan läsa diagram med skala och räkna skillnader.']),
      misconception: {
        claims: du.claims, ask: `Hur många ${unit.pl} är det sammanlagt i diagrammet? ${ASK}`, answer: `${du.rightWho}: ${total}`,
        wrong: `Svarar eleven ${bars.length} har hen troligen räknat staplarna i stället för att läsa av hur höga de är.`,
      },
      talk: 'Vad vill klassen veta om sig själv? Gör en snabb undersökning med handuppräckning och rita diagrammet tillsammans.',
      howto: {
        example: 'Hur mycket har B?',
        steps: ['Gå upp till toppen av stapeln.', 'Gå rakt åt vänster till talet.', `B har ${5 * chart.step}.`],
        visual: { kind: 'chart', chart: ex },
      },
      hint: byLevel(level, ['Lägg en linjal vågrätt från toppen av stapeln till siffrorna.', 'Varje linje är 2 steg. Mitt emellan två linjer är det udda talet.', `Titta på skalan: varje linje är ${chart.step}.`]),
      blocks,
      challenge: { text: `${cap(lower(lowest.label))} får ${add} till. Vilken stapel blir då näst högst?`, answer: newOrder[1].label },
      exit: [
        { q: 'Titta på diagrammet. Vilken stapel är lägst?', answer: lowest.label },
        { q: `Hur mycket högre är stapeln ${byValue[0].label} än stapeln ${byValue[1].label}?`, answer: String(byValue[0].value - byValue[1].value) },
      ],
    };
  },
};
