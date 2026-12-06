// Fractions, decimals and percent. A fraction in a text is written {3/4}; the page draws it stacked.
import type { Block, CompareItem, FractionItem, GridItem, HundredItem, TemplateDef, WordItem } from '../types.ts';
import { ASK, avoiding, byLevel, cap, distinct, duel, gcd, mistake, names } from './util.ts';

const frac = (a: number, b: number) => `{${a}/${b}}`;
const cmp = (x: number, y: number) => (Math.abs(x - y) < 1e-9 ? '=' : x < y ? '<' : '>');
const NAMES_OF: Record<number, string> = { 2: 'halvor', 3: 'tredjedelar', 4: 'fjärdedelar', 5: 'femtedelar', 6: 'sjättedelar', 8: 'åttondelar', 10: 'tiondelar' };

// ---------- fractions ----------

export const brak: TemplateDef = {
  id: 'brak',
  variants: 3,
  make({ grade, level, variant, theme, rng, focus }) {
    const L = focus?.difficulty ?? Math.min(3, level + (grade >= 4 ? 1 : 0));
    const partsFor = focus?.parts?.length ? focus.parts : byLevel(L, [[2, 3, 4], [3, 4, 5, 6, 8], [4, 5, 6, 8, 10]]);
    // "a part of a number" keeps to small denominators unless the focus names its own
    const ofParts = focus?.parts?.length ? focus.parts : byLevel(L, [[2, 3, 4], [2, 3, 4, 5], [3, 4, 5, 6, 8]]);
    const taken = new Set<string>();
    const shapeFor = (parts: number): FractionItem['shape'] => (parts <= 4 ? rng.pick(['circle', 'rect', 'bar'] as const) : parts === 5 || parts === 10 ? rng.pick(['bar', 'circle'] as const) : rng.pick(['circle', 'rect', 'bar'] as const));
    const read = (k: number): FractionItem[] => distinct(rng, k, () => {
      const parts = rng.pick(partsFor);
      const shaded = L === 1 ? rng.int(1, parts - 1) : rng.int(1, parts - 1);
      const g = gcd(shaded, parts);
      // in a booklet the same fraction comes back on later sheets: the figure is turned, so it is a new picture each time
      // (a circle all the way round; a rectangle or a bar only as far as the shaded parts stay side by side)
      const shape = shapeFor(parts);
      const from = focus ? rng.int(0, shape === 'circle' ? parts - 1 : parts - shaded) : undefined;
      return { shape, parts, shaded, mode: 'read' as const, from: from || undefined, answer: frac(shaded, parts), note: g > 1 ? `= ${frac(shaded / g, parts / g)}` : undefined };
    }, (f) => f.answer, taken);
    const shade = (k: number): FractionItem[] => distinct(rng, k, () => {
      const parts = rng.pick(partsFor);
      const shaded = rng.int(1, parts - 1);
      return { shape: shapeFor(parts), parts, shaded, mode: 'shade' as const, label: `Färga ${frac(shaded, parts)}`, answer: frac(shaded, parts), codable: false };
    }, (f) => 'shade' + f.answer, new Set());
    const ofNumber = (k: number): GridItem[] => distinct(rng, k, () => {
      const b = rng.pick(ofParts);
      const a = L === 3 ? rng.int(b > 2 ? 2 : 1, b - 1) : 1;
      const whole = b * rng.int(2, focus ? 10 : L === 3 ? 9 : 6); // a booklet's sheet asks eight of these: more answers to tell apart
      return { prompt: `${frac(a, b)} av ${whole} = □`, answer: String((whole / b) * a) };
    }, (g) => g.answer, taken);
    const compare = (k: number): CompareItem[] => distinct(rng, k, () => {
      const kind = focus?.equal ? rng.pick([2, 2, 2, 0, 1]) : rng.int(0, L === 1 ? 1 : 2); // equal fractions with other numbers ({1/2} and {2/4}) wait for the second level
      let a1: number, b1: number, a2: number, b2: number;
      // the same fraction on both sides is no question; "=" comes from equal fractions with other numbers (kind 2)
      const big = partsFor.filter((p) => p > 2);
      if (kind === 0 && big.length) { b1 = rng.pick(big); b2 = b1; a1 = rng.int(1, b1 - 1); do a2 = rng.int(1, b2 - 1); while (a2 === a1); }
      else if (kind !== 2 && partsFor.length > 1) { a1 = 1; a2 = 1; b1 = rng.pick(partsFor); do b2 = rng.pick(partsFor); while (b2 === b1); }
      else { b1 = rng.pick([2, 3, 4]); const m = rng.int(2, 3); b2 = b1 * m; a1 = rng.int(1, b1 - 1); a2 = a1 * m + (focus?.equal && rng.chance(0.4) ? 0 : rng.int(-1, 1)); if (a2 <= 0 || a2 >= b2) a2 = a1 * m; }
      return { a: frac(a1, b1), b: frac(a2, b2), answer: cmp(a1 / b1, a2 / b2), codable: false };
    }, (c) => c.a + c.b, new Set());
    const words = (k: number): WordItem[] => distinct(rng, k, () => {
      const g = rng.pick(theme.groups);
      const b = rng.pick(focus?.parts?.length ? focus.parts.filter((x) => x <= 6).concat(focus.parts.every((x) => x > 6) ? focus.parts : []) : [2, 3, 4, 5]);
      const whole = b * rng.int(2, focus ? 10 : 6);
      const a = L === 3 ? rng.int(1, b - 1) : 1;
      const [who] = names(rng, 1);
      return { text: `${who} har ${whole} ${g.thing.pl}. ${cap(frac(a, b))} av dem är ${rng.pick(['nya', 'stora', 'blå', 'små'])}. Hur många är det?`, answer: String((whole / b) * a), unit: g.thing.pl };
    }, (w) => w.answer, taken);

    const ova: Block = { stage: 'ova', kind: 'fractions', title: 'Hur stor del är färgad?', items: read(4) };
    // a step of a booklet practises its own thing first: comparing, or a part of a number
    const blocks: Block[] = focus && variant === 1 && L >= 2
      ? [{ stage: 'ova', kind: 'grid', title: 'Bråk av ett antal', cols: 3, items: ofNumber(6) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(2) }]
      : focus && variant === 2
      ? [{ stage: 'ova', kind: 'compare', title: 'Vilket är störst? Skriv < > eller =', cols: 3, items: compare(6) }, { stage: 'prova', kind: 'fractions', title: 'Hur stor del är färgad?', items: read(4) }]
      : variant === 0
      ? [ova, { stage: 'prova', kind: 'fractions', title: 'Färga', items: shade(4) }]
      : variant === 1
        ? [ova, L === 1 ? { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) } : { stage: 'prova', kind: 'grid', title: 'Bråk av ett antal', cols: 3, items: ofNumber(grade >= 4 ? 6 : 3) }]
        : [ova, { stage: 'prova', kind: 'compare', title: 'Vilket är störst? Skriv < > eller =', cols: 3, items: compare(3) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) }];

    let eb = byLevel(L, [4, 6, 8]), ea = byLevel(L, [3, 5, 3]);
    if (focus?.parts?.length && !focus.parts.includes(eb)) { eb = focus.parts[focus.parts.length - 1]; ea = eb === 2 ? 1 : eb - 1 - (eb > 4 ? 1 : 0); }
    // the worked example follows what the sheet asks: a part of a number when that is its second half
    const exOf = variant === 1 && L >= 2;
    const xb = ofParts.includes(4) ? 4 : ofParts[0], xa = L === 3 ? xb - 1 : 1, xw = xb * 5;
    const w1 = rng.pick([4, 6, 8]); const p1 = 1, p2 = rng.int(1, w1 - 3);
    // "Vem har rätt?": a bigger number under the line read as a bigger part
    const [mb1, mb2] = rng.shuffle(focus?.parts && focus.parts.length >= 2 ? focus.parts : [2, 3, 4, 5, 6, 8]).slice(0, 2).sort((a, b) => a - b);
    const cmpEx = focus && variant === 2;
    const own = (() => {
      if (!focus) return null;
      if (variant === 1 && L === 3) {
        const b = rng.pick(ofParts.filter((x) => x > 2).length ? ofParts.filter((x) => x > 2) : [4]), a = b - 1, k = rng.int(3, 6);
        return mistake(rng, `${frac(a, b)} av ${b * k} är ${k}.`, `${frac(a, b)} av ${b * k} är ${a * k}.`, String(a * k),
          `Svarar eleven ${k} har hen troligen delat med nämnaren och stannat där. ${k} är en del – ${frac(a, b)} är ${a} sådana.`, { kind: 'fraction', shape: 'bar', parts: b, shaded: a });
      }
      if (variant === 1 && L >= 2) {
        const b = rng.pick(ofParts.filter((x) => x > 2).length ? ofParts.filter((x) => x > 2) : [4]), k = rng.pick([2, 3, 5, 6].filter((x) => x !== b));
        return mistake(rng, `${frac(1, b)} av ${b * k} är ${b}.`, `${frac(1, b)} av ${b * k} är ${k}.`, String(k),
          `Svarar eleven ${b} har hen troligen tagit nämnaren som svaret. ${frac(1, b)} av ${b * k} är ${b * k} delat i ${b} lika delar.`, { kind: 'fraction', shape: 'bar', parts: b, shaded: 1 });
      }
      if (variant === 2 && focus.equal) {
        return mistake(rng, `${frac(2, 4)} är större än ${frac(1, 2)}, för 2 och 4 är större än 1 och 2.`, `${frac(2, 4)} och ${frac(1, 2)} är lika stora.`, 'de är lika stora',
          `Svarar eleven att ${frac(2, 4)} är större har hen troligen jämfört talen var för sig. Två fjärdedelar är precis en halv.`, { kind: 'fraction', shape: 'bar', parts: 4, shaded: 2 });
      }
      if (variant === 0 && L >= 2) {
        const b = partsFor[partsFor.length - 1], a = Math.max(1, Math.floor(b / 2) - 1);
        return mistake(rng, `${frac(a, b - a)} är färgat: ${a} färgade och ${b - a} vita.`, `${frac(a, b)} är färgat: ${a} av ${b} delar.`, frac(a, b),
          `Svarar eleven ${frac(a, b - a)} har hen troligen jämfört de färgade delarna med de vita. Nämnaren är alla delar i helheten.`, { kind: 'fraction', shape: 'bar', parts: b, shaded: a });
      }
      return null;
    })();
    const du = duel(rng, `${frac(1, mb2)} är större än ${frac(1, mb1)}, för ${mb2} är större än ${mb1}.`, `${frac(1, mb1)} är större än ${frac(1, mb2)}.`);
    return {
      goal: byLevel(L, ['Jag kan skriva halvor, tredjedelar och fjärdedelar.', 'Jag kan skriva bråk som delar av en helhet.', 'Jag kan räkna bråk av ett antal och jämföra bråk.']),
      misconception: own || {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${frac(1, mb1)} är större`,
        wrong: `Svarar eleven att ${frac(1, mb2)} är störst har hen troligen jämfört talen under strecket som vanliga tal. Fler delar betyder mindre bitar.`,
        visual: { kind: 'fraction', shape: 'bar', parts: mb1, shaded: 1 },
      },
      talk: focus && variant === 1 && L >= 2 ? `Hur kan du kontrollera att ${frac(1, xb)} av ${xw} är ${xw / xb}? Visa med gånger.`
        : focus?.equal ? `Hitta tre bråk som är lika stora som ${frac(1, 2)}. Hur vet du att de är lika?`
        : focus && variant === 0 && L >= 2 ? 'Vad händer med delarna när nämnaren blir större? Förklara med en bild.'
        : `Vill du hellre ha ${frac(1, mb1)} eller ${frac(1, mb2)} av en pizza? Rita och övertyga en kompis.`,
      howto: focus?.equal ? {
        example: `Är ${frac(1, 2)} och ${frac(2, 4)} lika stora?`,
        steps: ['Dela varje halva i två lika delar. Då blir det 4 delar.', 'Den färgade halvan är nu 2 fjärdedelar – lika mycket som förut.', `${frac(1, 2)} = ${frac(2, 4)}`],
        visual: { kind: 'fraction', shape: 'bar', parts: 4, shaded: 2 },
      } : cmpEx ? {
        example: `Vilket är störst: ${frac(1, mb1)} eller ${frac(1, mb2)}?`,
        steps: ['Tänk dig två lika stora chokladkakor.', `Den ena delas i ${mb1} bitar, den andra i ${mb2}. Fler bitar blir mindre bitar.`, `${frac(1, mb1)} > ${frac(1, mb2)}`],
        visual: { kind: 'fraction', shape: 'bar', parts: mb1, shaded: 1 },
      } : focus && exOf ? {
        example: `${frac(xa, xb)} av ${xw} = ?`,
        steps: [`Dela ${xw} i ${xb} lika delar: ${xw} / ${xb} = ${xw / xb}`, xa === 1 ? `En del är ${xw / xb}.` : `Ta ${xa} sådana delar: ${xa} · ${xw / xb} = ${(xw / xb) * xa}`, `${frac(xa, xb)} av ${xw} = ${(xw / xb) * xa}`],
        visual: { kind: 'fraction', shape: 'bar', parts: xb, shaded: xa },
      } : {
        example: 'Hur stor del är färgad?',
        steps: [`Räkna alla delar: ${eb}. Det är nämnaren (under strecket).`, `Räkna de färgade: ${ea}. Det är täljaren (över strecket).`, `${frac(ea, eb)} är färgat – ${ea} ${NAMES_OF[eb]}.`],
        visual: { kind: 'fraction', shape: 'circle', parts: eb, shaded: ea },
      },
      hint: byLevel(L, ['Alla delar måste vara lika stora. Räkna dem först!', 'Ju fler delar en helhet delas i, desto mindre blir varje del.', `${frac(1, 4)} av 12: dela 12 i 4 lika delar. Varje del är 3.`]),
      blocks,
      challenge: { text: `En pizza är delad i ${w1} lika bitar. ${names(rng, 1)[0]} äter ${frac(p1, w1)} och en kompis äter ${frac(p2, w1)}. Hur stor del av pizzan är kvar?`, answer: frac(w1 - p1 - p2, w1) },
      exit: [
        (() => { const b = rng.pick(focus?.parts?.length ? focus.parts : [2, 3, 4]); return { q: `Hur många ${NAMES_OF[b]} är en hel?`, answer: String(b) }; })(),
        (() => { const b = rng.pick(focus?.parts?.length ? focus.parts : [2, 4, 5]); const w = b * rng.int(2, 5); return { q: `${frac(1, b)} av ${w} = □`, answer: String(w / b) }; })(),
      ],
    };
  },
};

// ---------- decimals ----------

/** hundredths -> "0,35", "1,4", "2" */
export function dec(h: number): string {
  const sign = h < 0 ? '−' : '';
  const a = Math.abs(h);
  const int = Math.floor(a / 100), rest = a % 100;
  if (!rest) return `${sign}${int}`;
  return `${sign}${int},${String(rest).padStart(2, '0').replace(/0$/, '')}`;
}

export const decimaltal: TemplateDef = {
  id: 'decimaltal',
  variants: 3,
  make({ level, variant, rng, focus }) {
    const taken = new Set<string>();
    // numbers are kept in hundredths, so every sum is exact
    const num = () => byLevel(level, [rng.int(1, 29) * 10, rng.int(5, 450) + (rng.chance(0.3) ? 0 : 0), rng.int(25, 950)]);
    const KINDS = ['add', 'sub', 'mul', 'div'];
    const kinds = focus?.kinds?.length ? focus.kinds.map((k) => KINDS.indexOf(k)).filter((k) => k >= 0) : null;
    const task = (): GridItem => {
      const kind = kinds ? rng.pick(kinds) : level === 3 ? rng.int(0, 3) : rng.int(0, 1);
      if (kind <= 1) {
        let a = num(), b = num();
        if (level === 2 && rng.chance(0.5)) b = rng.int(1, 9) * 10; // mixed tenths and hundredths
        if (kind === 1 && a < b) [a, b] = [b, a];
        if (kind === 1 && a === b) a += 10;
        if (a % 100 === 0 && b % 100 === 0) a += 10 * rng.int(1, 9); // a decimal number in every task
        return kind === 0 ? { prompt: `${dec(a)} + ${dec(b)} = □`, answer: dec(a + b) } : { prompt: `${dec(a)} − ${dec(b)} = □`, answer: dec(a - b) };
      }
      const k = rng.pick([10, 100]);
      const a = rng.int(2, 99) * (k === 100 ? 1 : rng.pick([1, 10]));
      if (kind === 2) return { prompt: `${dec(a)} · ${k} = □`, answer: dec(a * k) };
      const w = rng.int(3, 95) * 100;
      return { prompt: `${dec(w)} / ${k} = □`, answer: dec(w / k) };
    };
    const grid = (k: number) => distinct(rng, k, task, (t) => t.answer, taken);
    const compare = (k: number): CompareItem[] => distinct(rng, k, () => {
      let a: number, b: number;
      if (level === 1) { a = rng.int(1, 19) * 10; b = rng.int(1, 19) * 10; }
      else { a = rng.int(1, 9) * 10; b = a - rng.int(1, 9) + (rng.chance(0.5) ? rng.int(1, 15) : 0); if (b <= 0) b = a + 5; }
      // equal is never the same text twice: 0,5 and 0,50 (a zero at the end changes nothing)
      if (rng.chance(0.15) || a === b) return a % 10 === 0 && a % 100 !== 0
        ? { a: dec(a), b: `${dec(a)}0`, answer: '=', codable: false }
        : { a: dec(a), b: dec(a + 10), answer: '<', codable: false };
      return { a: dec(a), b: dec(b), answer: cmp(a, b), codable: false };
    }, (c) => c.a + c.b, new Set());
    const words = (k: number): WordItem[] => distinct(rng, k, () => {
      const [who] = names(rng, 1);
      const a = rng.int(5, 30) * 10 + (level >= 2 ? rng.int(0, 9) : 0), b = rng.int(3, 20) * 10 + (level >= 2 ? rng.int(0, 9) : 0);
      return rng.chance(0.5)
        ? { text: `${who} springer ${dec(a)} km på förmiddagen och ${dec(b)} km på eftermiddagen. Hur långt springer ${who} sammanlagt?`, answer: `${dec(a + b)} km` }
        : { text: `${who} har ${dec(Math.max(a, b) + 100)} liter saft och häller upp ${dec(Math.min(a, b))} liter. Hur mycket är kvar?`, answer: `${dec(Math.max(a, b) + 100 - Math.min(a, b))} liter` };
    }, (w) => w.answer, taken);

    // level 1 leans on pictures: tenths as a bar of ten
    const tenths = (k: number): FractionItem[] => distinct(rng, k, () => {
      const t = rng.int(1, 9);
      // in a booklet the tenths come back on several sheets: a circle of ten now and then, so no figure is seen twice
      const shape: FractionItem['shape'] = focus && rng.chance(0.35) ? 'circle' : 'bar';
      return { shape, parts: 10, shaded: t, from: focus ? rng.int(0, shape === 'circle' ? 9 : 10 - t) || undefined : undefined, mode: 'read' as const, as: 'decimal' as const, answer: dec(t * 10), note: `${t} tiondelar` };
    }, (f) => f.answer, taken);
    const ova: Block = level === 1 && focus?.pictures !== false
      ? { stage: 'ova', kind: 'fractions', title: 'Hur stor del är färgad? Skriv som decimaltal', items: tenths(4) }
      : { stage: 'ova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(6) };
    const blocks: Block[] = variant === 0
      ? [ova, level === 1 ? { stage: 'prova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(3) } : { stage: 'prova', kind: 'compare', title: 'Skriv < > eller =', cols: 3, items: compare(3) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) }]
      : variant === 1
        ? [ova, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(2) }]
        : [ova, { stage: 'prova', kind: 'compare', title: 'Skriv < > eller =', cols: 3, items: compare(3) }, { stage: 'prova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(3) }];

    const ea = byLevel(level, [40, 135, 245]), eb = byLevel(level, [70, 80, 190]);
    const only = kinds?.length ? kinds : null;
    const exMinus = only?.every((k) => k === 1), exTen = only?.every((k) => k >= 2);
    const mulEx = only?.includes(2);
    const mid1 = rng.int(1, 8) * 10;
    // "Vem har rätt?": more digits read as a bigger number
    const mt = rng.int(3, 8), mh = (mt - 1) * 10 + rng.int(1, 9);
    const du = duel(rng, `${dec(mh)} är större än ${dec(mt * 10)}, för ${mh} är större än ${mt}.`, `${dec(mt * 10)} är större än ${dec(mh)}.`);
    const own = (() => {
      if (!only) return null;
      if (only.every((k) => k === 0) && level === 1) {
        const a = rng.int(6, 9), b = rng.int(11 - a, 9);
        return mistake(rng, `${dec(a * 10)} + ${dec(b * 10)} = 0,${a + b}`, `${dec(a * 10)} + ${dec(b * 10)} = ${dec((a + b) * 10)}`, dec((a + b) * 10),
          `Svarar eleven 0,${a + b} har hen troligen lagt ihop tiondelarna som heltal, utan att växla tio tiondelar till en hel.`);
      }
      if (only.every((k) => k === 0)) {
        const a = rng.int(1, 4) * 100 + 50, b = rng.pick([15, 25, 35]);
        return mistake(rng, `${dec(a)} + ${dec(b)} = 0,${a / 10 + b}`, `${dec(a)} + ${dec(b)} = ${dec(a + b)}`, dec(a + b),
          `Svarar eleven 0,${a / 10 + b} har hen troligen ställt upp utan komma under komma, så att tiondelar hamnat under hundradelar.`);
      }
      if (only.every((k) => k === 1)) {
        const u = rng.int(1, 4), v = rng.int(u + 1, 9);
        return mistake(rng, `${dec((10 + u) * 10)} − ${dec(v * 10)} = ${dec(100 + (v - u) * 10)}`, `${dec((10 + u) * 10)} − ${dec(v * 10)} = ${dec((10 + u - v) * 10)}`, dec((10 + u - v) * 10),
          `Svarar eleven ${dec(100 + (v - u) * 10)} har hen troligen tagit den mindre siffran från den större i stället för att växla en hel till tio tiondelar.`);
      }
      if (only.every((k) => k === 3)) {
        const n = rng.int(2, 9) * 10 + rng.int(1, 9);
        return mistake(rng, `${n} / 10 = ${Math.floor(n / 10)}`, `${n} / 10 = ${dec(n * 10)}`, dec(n * 10),
          `Svarar eleven ${Math.floor(n / 10)} har hen troligen strukit sista siffran. Delat med 10 flyttar varje siffra ett steg åt höger – entalen blir tiondelar.`);
      }
      if (only.includes(2)) {
        const n = rng.int(2, 9) * 10 + rng.int(1, 9);
        return mistake(rng, `${dec(n * 10)} · 10 = ${dec(n * 10)}0`, `${dec(n * 10)} · 10 = ${n}`, String(n),
          `Svarar eleven ${dec(n * 10)}0 har hen troligen ”lagt till en nolla” som med heltal. Gånger 10 flyttar varje siffra ett steg åt vänster.`);
      }
      return null;
    })();
    return {
      goal: byLevel(level, ['Jag kan skriva och räkna med tiondelar.', 'Jag kan räkna med tiondelar och hundradelar.', 'Jag kan räkna decimaltal gånger och delat med 10 och 100.']),
      misconception: own || {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${dec(mt * 10)} = ${dec(mt * 10)}0 > ${dec(mh)}`,
        wrong: `Svarar eleven att ${dec(mh)} är störst har hen troligen läst decimalerna som ett heltal: fler siffror verkar större.`,
      },
      talk: kinds?.some((k) => k >= 2) ? 'Vad händer med siffrorna när ett tal blir tio gånger större? Visa 3,4 · 10 med pengar eller med en platsvärdestabell.'
        : kinds?.length ? 'När räknar man med decimaltal utanför skolan? Hitta på en uppgift med pengar eller längd och lös den tillsammans.'
        : 'Rita en tallinje från 0 till 1 på tavlan. Var hamnar 0,5 och 0,45? Låt eleverna placera ut egna tal.',
      howto: exTen ? {
        example: mulEx ? '3,45 · 10 = ?' : '34,5 / 10 = ?',
        steps: mulEx
          ? ['Gånger 10: varje siffra blir värd tio gånger mer.', 'Siffrorna flyttar ett steg åt vänster: 3,45 blir 34,5.', '3,45 · 10 = 34,5 och 3,45 · 100 = 345']
          : ['Delat med 10: varje siffra blir värd en tiondel.', 'Siffrorna flyttar ett steg åt höger: 34,5 blir 3,45.', '34,5 / 10 = 3,45 och 345 / 100 = 3,45'],
      } : exMinus ? {
        example: `${dec(ea + eb)} − ${dec(eb)} = ?`,
        steps: [
          'Skriv talen under varandra – komma under komma.',
          `${dec(ea + eb)} är ${ea + eb} hundradelar, ${dec(eb)} är ${eb}.`,
          `${dec(ea + eb)} − ${dec(eb)} = ${dec(ea)}`,
        ],
        visual: level === 1 ? { kind: 'fraction', shape: 'bar', parts: 10, shaded: Math.min(9, ea / 10) } : { kind: 'hundred', shaded: ea % 100 || 35 },
      } : {
        example: `${dec(ea)} + ${dec(eb)} = ?`,
        steps: [
          'Skriv talen under varandra – komma under komma.',
          `${dec(ea)} är ${ea} hundradelar${level === 1 ? ` (${ea / 10} tiondelar)` : ''}, ${dec(eb)} är ${eb}${level === 1 ? ` (${eb / 10} tiondelar)` : ''}.`,
          `${dec(ea)} + ${dec(eb)} = ${dec(ea + eb)}`,
        ],
        visual: level === 1 ? { kind: 'fraction', shape: 'bar', parts: 10, shaded: ea / 10 } : { kind: 'hundred', shaded: ea % 100 || 35 },
      },
      hint: byLevel(level, ['0,1 är en tiondel. Tio tiondelar blir 1 hel.', '0,5 är större än 0,45 – fyll på med en nolla: 0,50 och 0,45.', 'Gånger 10: varje siffra flyttar ett steg åt vänster.']),
      blocks,
      challenge: level === 1
        ? { text: `Vilket tal ligger mitt emellan ${dec(mid1)} och ${dec(mid1 + 20)}?`, answer: dec(mid1 + 10) }
        : level === 2
          ? { text: `Vilket tal ligger mitt emellan ${dec(mid1)} och ${dec(mid1 + 10)}?`, answer: dec(mid1 + 5) }
          : { text: 'Hur många 0,25 behövs för att få 3?', answer: '12' },
      exit: avoiding(null, () => grid(2)).map((t) => ({ q: t.prompt, answer: t.answer })), // a booklet's "no task twice" is about the tasks, not the slip
    };
  },
};

// ---------- percent ----------

/** The worked example for "p % av …": the way that fits the percentage. */
function ofExample(p: number, frac: (a: number, b: number) => string): import('../types.ts').Howto {
  const visual = { kind: 'hundred' as const, shaded: p };
  if (p === 50) return { example: '50 % av 80 = ?', steps: [`50 % är hälften: ${frac(1, 2)}`, '80 / 2 = 40', '50 % av 80 = 40'], visual };
  if (p === 25) return { example: '25 % av 80 = ?', steps: [`25 % är en fjärdedel: ${frac(1, 4)}`, '80 / 4 = 20', '25 % av 80 = 20'], visual };
  if (p === 10) return { example: '10 % av 80 = ?', steps: [`10 % är en tiondel: ${frac(1, 10)}`, '80 / 10 = 8', '10 % av 80 = 8'], visual };
  if (p === 75) return { example: '75 % av 80 = ?', steps: ['25 % av 80 är 80 / 4 = 20', '75 % är tre sådana: 3 · 20 = 60', '75 % av 80 = 60'], visual };
  if (p % 10 === 0) return { example: `${p} % av 80 = ?`, steps: ['Börja med 10 %: 80 / 10 = 8', `${p} % är ${p / 10} sådana: ${p / 10} · 8 = ${(p / 10) * 8}`, `${p} % av 80 = ${(p / 10) * 8}`], visual };
  return { example: `${p} % av 200 = ?`, steps: ['Börja med 10 %: 200 / 10 = 20', `${p % 10 === 5 && p > 5 ? `${p - 5} % är ${((p - 5) / 10) * 20} och 5 % är hälften av 10 %: 10` : '5 % är hälften av 10 %: 10'}`, `${p} % av 200 = ${(p * 200) / 100}`], visual };
}

export const procent: TemplateDef = {
  id: 'procent',
  variants: 3,
  make({ level, variant, theme, rng, focus }) {
    const taken = new Set<string>();
    const pct = (x: number) => `${x}\u00a0%`; // a space that never breaks before the sign
    const only = focus?.kinds?.length ? focus.kinds : null;
    const numbersOnly = level === 3 || focus?.pictures === false;
    const shadedFor = () => byLevel(level, [rng.pick([10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90]), rng.int(5, 95), rng.int(1, 99)]);
    const read = (k: number): HundredItem[] => distinct(rng, k, () => {
      const s = shadedFor();
      return { shaded: s, mode: 'read' as const, answer: pct(s), note: `${s}/100 = ${dec(s)}` };
    }, (h) => h.answer, taken);
    const shade = (k: number): HundredItem[] => distinct(rng, k, () => {
      const s = byLevel(level, [rng.pick([10, 20, 30, 40, 50, 60, 70]), rng.int(5, 60), rng.int(5, 60)]);
      return { shaded: s, mode: 'shade' as const, label: `Färga ${pct(s)}`, answer: pct(s), codable: false };
    }, (h) => 'shade' + h.answer, new Set());
    const of = (): GridItem => {
      const p = focus?.percents?.length ? rng.pick(focus.percents) : byLevel(level, [rng.pick([10, 50, 100]), rng.pick([10, 20, 25, 50]), rng.pick([5, 15, 20, 25, 30, 40, 75])]);
      const base = p === 1 ? rng.int(1, 9) * 100 : p === 25 || p === 75 ? rng.int(2, 20) * 4 : p === 5 || p === 15 ? rng.int(2, 20) * 20 : rng.int(2, 30) * 10;
      return { prompt: `${pct(p)} av ${base} = □`, answer: String((base * p) / 100) };
    };
    const convert = (): GridItem => {
      const kind = rng.int(0, 2);
      if (kind === 0) { const [a, b] = rng.pick([[1, 2], [1, 4], [3, 4], [1, 10], [1, 5], [2, 5], [3, 10]]); return { prompt: `${frac(a, b)} = □ %`, answer: pct((a / b) * 100) }; }
      if (kind === 1) { const s = rng.int(1, 99); return { prompt: `${dec(s)} = □ %`, answer: pct(s) }; }
      const s = rng.pick([10, 20, 25, 30, 40, 50, 60, 75, 80, 90]); return { prompt: `${pct(s)} = □ (decimaltal)`, answer: dec(s) };
    };
    const allConvert = !!only?.every((k) => k === 'convert');
    const grid = (k: number) => {
      // "40 % = □ (decimaltal)" is the widest task: three of them do not fit beside each other, so a grid of three
      // in a row has two at most (a sheet of nothing but conversions has two in a row instead)
      let wide = 0;
      return distinct(rng, k, () => (only ? (rng.pick(only) === 'convert' ? convert() : of()) : level === 1 ? (rng.chance(0.5) ? of() : convert()) : rng.chance(0.6) ? of() : convert()),
        (g) => (!allConvert && g.prompt.includes('(decimaltal)') && ++wide > 2 ? '' : g.answer), taken);
    };
    const words = (k: number): WordItem[] => distinct(rng, k, () => {
      const item = rng.pick(theme.shop);
      // a focus may ask for one kind of story: 'rabatt' (the new price) or 'andel' (how many percent a part is)
      const story = only?.includes('rabatt') ? 'rabatt' : only?.includes('andel') ? 'andel' : null;
      if (story === 'rabatt' || (!story && level >= 2 && rng.chance(0.5))) {
        const p = rng.pick(focus?.percents?.length ? focus.percents.filter((x) => [10, 20, 25, 50].includes(x)).concat(10).slice(0, 4) : [10, 20, 25, 50]);
        const price = p === 25 ? rng.int(5, 40) * 20 : rng.int(5, 40) * 10;
        return { text: `${cap(item.def)} kostar ${price} kr. Det är ${pct(p)} rabatt. Vad kostar ${item.def} nu?`, answer: `${price - (price * p) / 100} kr` };
      }
      if (level === 3 || story === 'andel') {
        const total = rng.pick([20, 25, 40, 50]);
        const part = total === 25 ? rng.int(1, 24) : total === 40 ? rng.int(1, 19) * 2 : total === 20 ? rng.int(1, 19) : rng.int(1, 49);
        return { text: `${part} av ${total} elever har varit ${rng.pick(theme.places)}. Hur många procent är det?`, answer: pct((part * 100) / total) };
      }
      const p = rng.pick([10, 50]);
      const price = rng.int(2, 30) * 10;
      return { text: `${cap(item.def)} kostar ${price} kr. Den blir ${pct(p)} billigare. Hur många kronor billigare?`, answer: `${(price * p) / 100} kr` };
    }, (w) => w.answer, taken);

    // level 3 is abstract and applied: it practises the calculation, the hundred squares come later
    // three of "40 % = □ (decimaltal)" are wider than a row: a sheet of nothing else has two in a row
    const gridCols = allConvert ? 2 : 3; // (its six fill three rows, so there is no second round)
    const ova: Block = numbersOnly
      ? { stage: 'ova', kind: 'grid', title: 'Räkna', cols: gridCols, items: grid(6) }
      : { stage: 'ova', kind: 'hundreds', title: 'Hur många procent är färgat?', items: read(3) };
    const blocks: Block[] = numbersOnly
      ? [ova, ...(variant === 0 ? [{ stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(2) } as Block]
        : variant === 1 ? [{ stage: 'prova', kind: 'hundreds', title: 'Färga', items: shade(3) } as Block, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) } as Block]
          : [{ stage: 'prova', kind: 'hundreds', title: 'Färga', items: shade(3) } as Block, ...(gridCols === 2 ? [] : [{ stage: 'prova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(3) } as Block])])]
      : variant === 0
      ? [ova, { stage: 'prova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(3) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) }]
      : variant === 1
        ? [ova, { stage: 'prova', kind: 'hundreds', title: 'Färga', items: shade(3) }]
        : [ova, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(2) }];

    const es = byLevel(level, [40, 35, 25]);
    const cp = rng.int(2, 9) * 100;
    const after = (cp * 90) / 100;
    // "Vem har rätt?": percent read as an amount, without its whole
    const big = rng.int(2, 5) * 100, smallW = rng.pick([20, 50, 30, 40]);
    const du = level === 1
      ? duel(rng, '50 % av 10 är 50.', '50 % av 10 är 5.')
      : duel(rng, `10 % av ${big} kr och 10 % av ${smallW} kr är lika mycket – det är ju 10 % båda gångerna.`, `10 % av ${big} kr är ${big / 10} kr, men 10 % av ${smallW} kr är ${smallW / 10} kr.`);
    const own = (() => {
      if (!only) return null;
      if (only.includes('rabatt')) {
        const price = rng.pick([200, 300, 400, 600]), p = rng.pick([10, 20, 25]);
        return mistake(rng, `${price} kr med ${pct(p)} rabatt blir ${(price * p) / 100} kr.`, `${price} kr med ${pct(p)} rabatt blir ${price - (price * p) / 100} kr.`, `${price - (price * p) / 100} kr`,
          `Svarar eleven ${(price * p) / 100} kr har hen troligen räknat ut rabatten och glömt att dra den från priset.`);
      }
      if (only.includes('andel')) {
        const part = rng.int(6, 12) * 2;
        return mistake(rng, `${part} av 50 elever är ${pct(part)}.`, `${part} av 50 elever är ${pct(part * 2)}.`, pct(part * 2),
          `Svarar eleven ${pct(part)} har hen troligen tagit antalet som procent. Procent är hundradelar: ${part} av 50 är lika mycket som ${part * 2} av 100.`);
      }
      if (only.every((k) => k === 'convert')) {
        const t = rng.int(2, 8);
        return mistake(rng, `${dec(t * 10)} = ${pct(t)}`, `${dec(t * 10)} = ${pct(t * 10)}`, pct(t * 10),
          `Svarar eleven ${pct(t)} har hen troligen läst decimalen som procenttalet. ${dec(t * 10)} är ${t} tiondelar – det är ${t * 10} hundradelar.`);
      }
      if (focus?.percents?.includes(20)) {
        const base = rng.pick([40, 60, 80]);
        return mistake(rng, `20 % av ${base} är ${base / 20}, för ${base} / 20 = ${base / 20}.`, `20 % av ${base} är ${base / 5}.`, String(base / 5),
          `Svarar eleven ${base / 20} har hen troligen delat med procenttalet. Det stämmer bara för 10 % – 20 % är två tiondelar.`);
      }
      return null;
    })();
    return {
      goal: byLevel(level, ['Jag kan visa procent som hundradelar.', 'Jag kan byta mellan procent, bråk och decimaltal.', 'Jag kan räkna procent av ett tal och rabatt.']),
      misconception: own || {
        claims: du.claims, ask: ASK, answer: level === 1 ? `${du.rightWho}: 5` : `${du.rightWho}: ${big / 10} kr och ${smallW / 10} kr`,
        wrong: level === 1
          ? 'Svarar eleven 50 har hen troligen tagit procenttalet som svaret. Procent är alltid en del av en helhet.'
          : `Svarar eleven att det blir lika mycket har hen troligen glömt att procent alltid är av en helhet – samma procent av olika helheter blir olika mycket.`,
        visual: level === 1 ? { kind: 'hundred', shaded: 50 } : undefined,
      },
      talk: only?.includes('rabatt') ? 'Är 50 % rabatt på en tröja alltid mer värt än 20 % på en jacka? Vad behöver man veta?'
        : only?.every((k) => k === 'convert') ? 'Hälften, 50 %, 0,5 och en halv – varför har vi så många sätt att säga samma sak? När passar vilket?'
        : 'Var ser ni procent utanför skolan? Ta med en reklamlapp eller ett kvitto och räkna på den tillsammans.',
      howto: only?.includes('rabatt')
        ? { example: 'En tröja för 200 kr har 25 % rabatt.', steps: ['Räkna ut rabatten: 25 % av 200 = 50', 'Dra bort den från priset: 200 − 50 = 150', 'Tröjan kostar 150 kr.'], visual: { kind: 'hundred', shaded: 25 } }
        : only?.includes('andel')
        ? { example: '12 av 25 – hur många procent?', steps: ['Procent är hundradelar: gör om till 100.', '25 · 4 = 100, så 12 · 4 = 48', '12 av 25 = 48 %'], visual: { kind: 'hundred', shaded: 48 } }
        : only?.every((k) => k === 'convert')
        ? { example: `${frac(1, 4)} = ? %`, steps: ['Procent betyder hundradelar.', `${frac(1, 4)} = ${frac(25, 100)} = 0,25`, `${frac(1, 4)} = 25 %`], visual: { kind: 'hundred', shaded: 25 } }
        : focus?.percents?.length && numbersOnly ? ofExample(focus.percents[0], frac)
        : level === 3
        ? { example: '25 % av 80 = ?', steps: [`25 % är en fjärdedel: ${frac(1, 4)}`, '80 / 4 = 20', '25 % av 80 = 20'], visual: { kind: 'hundred', shaded: 25 } }
        : { example: 'Hur många procent är färgat?', steps: ['Rutan har 100 små rutor.', `${es} av dem är färgade.`, `${es} av 100 = ${pct(es)}`], visual: { kind: 'hundred', shaded: es } },
      hint: byLevel(level, ['Procent betyder hundradelar. 1 % är 1 ruta av 100.', '10 % får du om du delar med 10. 50 % är hälften.', '25 % är en fjärdedel. Dela med 4!']),
      blocks,
      challenge: level === 1
        ? (() => { const s = rng.pick([35, 45, 65, 15]); return { text: `${pct(s)} av en ruta är färgad. Hur många procent är inte färgat?`, answer: pct(100 - s) }; })()
        : { text: `En tröja kostar ${cp} kr. Först blir den 10 % billigare. Sen blir det nya priset 10 % billigare till. Vad kostar tröjan nu?`, answer: `${after - after / 10} kr` },
      exit: avoiding(null, () => grid(2)).map((t) => ({ q: t.prompt, answer: t.answer })), // a booklet's "no task twice" is about the tasks, not the slip
    };
  },
};
