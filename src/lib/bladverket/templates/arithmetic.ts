// Plus and minus, the multiplication table, division and number patterns.
import type { Block, GridItem, SequenceItem, TemplateDef, TemplateInput, WordItem } from '../types.ts';
import { ASK, avoiding, byLevel, distinct, duel, mistake, names, sv } from './util.ts';

// ---------- plus and minus with tens crossing ----------

/** One plus or minus task that crosses a ten, at a difficulty from 1 to 4. */
function crossing(rng: TemplateInput['rng'], difficulty: number, op: '+' | '-'): { a: number; b: number; c: number } {
  for (;;) {
    let a: number, b: number;
    if (difficulty === 0) {
      // the friends of ten, the step before crossing: 7 + 3, 10 − 4, and ten and some more: 10 + 6
      if (op === '+') { if (rng.chance(0.5)) { a = rng.int(1, 9); b = 10 - a; } else { a = 10; b = rng.int(1, 9); } }
      else { a = 10; b = rng.int(1, 9); }
      return { a, b, c: op === '+' ? a + b : a - b };
    }
    if (difficulty === 1) {
      // within 20: 8 + 5, 14 - 6
      if (op === '+') { a = rng.int(3, 9); b = rng.int(11 - a, 9); }
      else { a = rng.int(11, 18); b = rng.int(a - 9, 9); }
    } else if (difficulty === 2) {
      // two digits and one: 47 + 8, 53 - 7
      const tens = rng.int(1, 8) * 10;
      const u = rng.int(1, 9);
      a = tens + u;
      if (op === '+') b = rng.int(Math.max(2, 10 - u), 9);
      else { if (u === 9 || a < 20) continue; b = rng.int(u + 1, 9); }
    } else if (difficulty === 3) {
      // two digits and two: 47 + 38, 82 - 47 (both cross a ten)
      if (op === '+') {
        a = rng.int(12, 79); b = rng.int(11, 89);
        if ((a % 10) + (b % 10) < 10 || a + b > 100 || b % 10 === 0) continue;
      } else {
        a = rng.int(31, 99); b = rng.int(11, a - 10);
        if (b % 10 <= a % 10) continue;
      }
    } else {
      // three digits: 365 + 248, 512 - 276
      if (op === '+') {
        a = rng.int(105, 689); b = rng.int(106, 399);
        if ((a % 10) + (b % 10) < 10 || a + b > 999) continue;
      } else {
        a = rng.int(301, 950); b = rng.int(108, a - 100);
        if (b % 10 <= a % 10) continue;
      }
    }
    const c = op === '+' ? a + b : a - b;
    // it must really cross a ten: the ones overflow (plus) or must borrow (minus)
    const crosses = op === '+' ? (a % 10) + (b % 10) >= 10 && a + b > 10 : b % 10 > a % 10;
    if (c <= 0 || !crosses || (difficulty <= 2 && b > 9)) continue;
    return { a, b, c };
  }
}

const pmDifficulty = (grade: number, level: number) => Math.min(4, level + (grade >= 4 ? 1 : 0));

export const plusMinus: TemplateDef = {
  id: 'plus-minus',
  variants: 3,
  make({ grade, level, variant, theme, rng, focus }) {
    const d = focus?.difficulty ?? pmDifficulty(grade, level);
    const ops = focus?.ops?.length ? focus.ops : (['+', '-'] as const);
    const pickOp = (): '+' | '-' => (ops.length === 1 ? ops[0] : rng.chance(0.5) ? '+' : '-');
    const taken = new Set<string>();
    const task = (missing = false): GridItem => {
      const op = pickOp();
      const { a, b, c } = crossing(rng, d, op);
      const sign = op === '+' ? '+' : '−';
      // level 1 leans on pictures: dots in ten-frames
      const pic = d <= 1 && !missing && a + b <= 20 ? { kind: 'tens' as const, a, b, op } : undefined;
      // the friends of ten are asked as the number that fills the ten: 7 + □ = 10
      if (d === 0 && op === '+' && c === 10) return { prompt: `${sv(a)} + □ = 10`, answer: sv(b), pic: missing ? undefined : { kind: 'tens' as const, a, b: 0, op: '+' as const } };
      if (missing) return { prompt: `${sv(a)} ${sign} □ = ${sv(c)}`, answer: sv(b) };
      return { prompt: `${sv(a)} ${sign} ${sv(b)} = □`, answer: sv(c), pic };
    };
    const words = (k: number): WordItem[] => distinct(rng, k, () => {
      const [who] = names(rng, 1);
      const thing = rng.pick(theme.things);
      const place = rng.pick(theme.places);
      const op = pickOp();
      const { a, b, c } = crossing(rng, Math.min(d, 3), op);
      const text = op === '+'
        ? `${who} har ${sv(a)} ${thing.pl} ${place}. ${who} får ${sv(b)} till. Hur många ${thing.pl} har ${who} nu?`
        : `${who} har ${sv(a)} ${thing.pl} ${place}. ${who} ger bort ${sv(b)}. Hur många ${thing.pl} har ${who} kvar?`;
      return { text, answer: sv(c), unit: thing.pl };
    }, (w) => w.answer, taken);
    const grid = (k: number, missing = false) => distinct(rng, k, () => task(missing), (t) => t.answer, taken);

    // åk 4–6 write smaller and get more tasks: the page has the room
    const more = grade >= 4 ? 3 : 0;
    const blocks: Block[] = variant === 0
      ? [{ stage: 'ova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(6 + more) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(2) }]
      : variant === 1
        ? [{ stage: 'ova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(6 + more) }, { stage: 'prova', kind: 'grid', title: 'Vilket tal fattas?', cols: 3, items: grid(3, true) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1 + more / 3) }]
        : [{ stage: 'ova', kind: 'grid', title: 'Räkna', cols: 3, items: grid(d === 1 ? 6 : 9 + more) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1 + more / 3) }];

    // the worked example: a plus shown in steps (a minus when the sheet is only minus)
    const minusOnly = ops.length === 1 && ops[0] === '-';
    const ex = d === 0 ? { a: 7, b: 3, c: 10 } : crossing(rng, d, minusOnly ? '-' : '+');
    const down = ex.a % 10; // minus: first down to the whole ten
    const steps = d === 0
      ? ['Rita 7 prickar i en tioruta.', 'Hur många rutor är tomma? 3.', '7 + 3 = 10. Talen 7 och 3 är tiokamrater.']
      : minusOnly && d <= 2
      ? [`Gå först ner till hela tian: ${sv(ex.a)} − ${down} = ${sv(ex.a - down)}`,
        `Sen resten: ${sv(ex.a - down)} − ${ex.b - down} = ${sv(ex.c)}`]
      : minusOnly
      ? [`Ta bort tiotalen först: ${sv(ex.a)} − ${sv(ex.b - (ex.b % 10))} = ${sv(ex.a - (ex.b - (ex.b % 10)))}`,
        `Sen entalen: ${sv(ex.a - (ex.b - (ex.b % 10)))} − ${ex.b % 10} = ${sv(ex.c)}`,
        `${sv(ex.a)} − ${sv(ex.b)} = ${sv(ex.c)}`]
      : d === 1 || d === 2
      ? [`Gör först en hel tia: ${sv(ex.a)} + ${sv(10 - (ex.a % 10))} = ${sv(ex.a + 10 - (ex.a % 10))}`,
        `Sen resten: ${sv(ex.a + 10 - (ex.a % 10))} + ${sv(ex.b - (10 - (ex.a % 10)))} = ${sv(ex.c)}`]
      : d === 3
        ? [`Tiotal: ${sv(ex.a - (ex.a % 10))} + ${sv(ex.b - (ex.b % 10))} = ${sv(ex.a - (ex.a % 10) + ex.b - (ex.b % 10))}`,
          `Ental: ${ex.a % 10} + ${ex.b % 10} = ${(ex.a % 10) + (ex.b % 10)}`,
          `Tillsammans: ${sv(ex.c)}`]
        : [`Hundratal: ${sv(ex.a - (ex.a % 100))} + ${sv(ex.b - (ex.b % 100))} = ${sv(ex.a - (ex.a % 100) + ex.b - (ex.b % 100))}`,
          `Tiotal och ental: ${sv(ex.a % 100)} + ${sv(ex.b % 100)} = ${sv((ex.a % 100) + (ex.b % 100))}`,
          `Tillsammans: ${sv(ex.c)}`];

    // the challenge: two numbers from their sum and difference
    const big = byLevel(level, [rng.int(6, 12), rng.int(15, 40), rng.int(40, 90)]);
    const small = rng.int(2, big - 2);
    const exitTasks = [task(), task()];
    // "Vem har rätt?": taking the smaller digit from the bigger instead of exchanging a ten
    const m = crossing(rng, Math.max(1, Math.min(d, 3)), '-');
    const digitsWrong = (x: number, y: number) => {
      let out = 0, place = 1;
      while (x > 0 || y > 0) { out += Math.abs((x % 10) - (y % 10)) * place; x = Math.floor(x / 10); y = Math.floor(y / 10); place *= 10; }
      return out;
    };
    const wrongValue = digitsWrong(m.a, m.b);
    const du = duel(rng, `${sv(m.a)} − ${sv(m.b)} = ${sv(wrongValue)}`, `${sv(m.a)} − ${sv(m.b)} = ${sv(m.c)}`);
    // a booklet meets the area's mistakes one at a time: each step has the one that belongs to it
    const own = (() => {
      if (!focus) return null;
      if (d === 0) {
        const a = rng.int(6, 8);
        return mistake(rng, `${a} + □ = 10. I rutan ska det stå ${a + 10}.`, `${a} + □ = 10. I rutan ska det stå ${10 - a}.`, String(10 - a),
          `Svarar eleven ${a + 10} har hen troligen lagt ihop talen hen ser i stället för att fråga vad som fattas till 10.`);
      }
      const x = crossing(rng, Math.min(d, 3), '+');
      if (variant === 1) {
        return mistake(rng, `${sv(x.a)} + □ = ${sv(x.c)}. I rutan ska det stå ${sv(x.a + x.c)}.`, `${sv(x.a)} + □ = ${sv(x.c)}. I rutan ska det stå ${sv(x.b)}.`, sv(x.b),
          `Svarar eleven ${sv(x.a + x.c)} har hen troligen läst likhetstecknet som ”nu kommer svaret” och lagt ihop talen. Likhetstecknet betyder lika mycket på båda sidor.`);
      }
      if (ops.length === 1 && ops[0] === '+') {
        if (d === 1) return mistake(rng, `${x.a} + ${x.b} = ${x.c - 1}`, `${x.a} + ${x.b} = ${x.c}`, String(x.c),
          `Svarar eleven ${x.c - 1} har hen troligen räknat vidare från ${x.a} och räknat med ${x.a} själv – ett steg för lite.`);
        const glued = `${Math.floor(x.a / 10) + Math.floor(x.b / 10)}${(x.a % 10) + (x.b % 10)}`;
        return mistake(rng, `${x.a} + ${x.b} = ${glued}`, `${x.a} + ${x.b} = ${x.c}`, String(x.c),
          `Svarar eleven ${glued} har hen troligen skrivit tiotalen och entalen var för sig, utan att växla tio ental till ett tiotal.`);
      }
      return null;
    })();
    return {
      goal: d === 0 ? 'Jag kan tiokamraterna.' : d === 1 ? 'Jag kan räkna plus och minus över tian.' : d === 2 ? 'Jag kan räkna över ett helt tiotal.' : d === 3 ? 'Jag kan räkna plus och minus med två tvåsiffriga tal.' : 'Jag kan räkna plus och minus med tresiffriga tal.',
      misconception: own || {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${sv(m.c)}`,
        wrong: `Svarar eleven ${sv(wrongValue)} har hen troligen tagit den mindre siffran från den större (${m.b % 10} − ${m.a % 10}) i stället för att växla ett tiotal.`,
      },
      talk: `Hur många olika sätt kan klassen hitta att räkna ${sv(ex.a)} ${minusOnly ? '−' : '+'} ${sv(ex.b)}? Låt tre elever visa var sitt på tavlan.`,
      howto: {
        example: d === 0 ? '7 + □ = 10' : `${sv(ex.a)} ${minusOnly ? '−' : '+'} ${sv(ex.b)} = ?`, steps,
        visual: d === 0 ? undefined
          : minusOnly ? (d <= 2 ? { kind: 'numberline', from: ex.a, hops: [-down, -(ex.b - down)] } : undefined)
          : d <= 2 ? { kind: 'numberline', from: ex.a, hops: [10 - (ex.a % 10), ex.b - (10 - (ex.a % 10))] } : undefined,
      },
      hint: byLevel(level, [
        'Vilket tal blir 10 tillsammans med det första? Ta det först!',
        'Hoppa till närmaste hela tiotal först – sen är det lätt.',
        'Räkna tiotalen för sig och entalen för sig.',
      ]),
      blocks,
      challenge: {
        text: `Jag tänker på två tal. Lägger jag ihop dem blir det ${sv(big + small)}. Skillnaden mellan dem är ${sv(big - small)}. Vilka är talen?`,
        answer: `${sv(big)} och ${sv(small)}`,
      },
      exit: exitTasks.map((t) => ({ q: t.prompt, answer: t.answer })),
    };
  },
};

// ---------- the multiplication table ----------

export const gangertabellen: TemplateDef = {
  id: 'gangertabellen',
  variants: 3,
  make({ grade, level, variant, theme, rng, focus }) {
    const tables = focus?.tables?.length ? focus.tables : grade >= 4
      ? byLevel(level, [[2, 3, 4, 5], [6, 7, 8, 9], [3, 4, 6, 7, 8, 9]])
      : byLevel(level, [[2, 5, 10], [3, 4, 6], [7, 8, 9]]);
    const taken = new Set<string>();
    const pair = () => {
      const a = rng.pick(tables);
      // one table alone has ten facts: 1 · 7 is one of them, or the sheet runs out of different answers
      const b = rng.int((level === 1 && grade <= 3) || tables.length === 1 ? 1 : 2, 10);
      return rng.chance(0.5) ? { a, b } : { a: b, b: a };
    };
    const pics = level === 1 && grade <= 3;
    // the repetition goes back to what multiplication means: the same number added several times
    const asAdd = focus?.form === 'add';
    const plain = (k: number, used = taken): GridItem[] => distinct(rng, k, () => {
      if (asAdd) {
        const per = rng.pick(tables), groups = rng.int(2, per >= 10 ? 4 : 5);
        return { prompt: `${Array(groups).fill(per).join(' + ')} = □`, answer: String(groups * per), pic: per <= 6 ? { kind: 'groups' as const, groups, per } : undefined };
      }
      const { a, b } = pair();
      return { prompt: `${a} · ${b} = □`, answer: String(a * b), pic: pics && a <= 5 && b <= 6 && a * Math.min(b, 3) <= 12 ? { kind: 'groups' as const, groups: a, per: b } : undefined }; // (five groups of three or more are wider than a third of the page)
    }, (t) => t.answer, used);
    const missing = (k: number): GridItem[] => distinct(rng, k, () => {
      const { a, b } = pair();
      return rng.chance(0.5)
        ? { prompt: `${a} · □ = ${a * b}`, answer: String(b) }
        : { prompt: `□ · ${b} = ${a * b}`, answer: String(a) };
    }, (t) => t.answer, taken);
    const words = (k: number): WordItem[] => distinct(rng, k, () => {
      const g = rng.pick(theme.groups);
      const { a, b } = pair();
      const boxes = Math.max(a, 2);
      const per = Math.max(b, 2);
      return {
        text: `Det finns ${boxes} ${g.box.pl}. I varje ${g.box.sg} finns ${per} ${g.thing.pl}. Hur många ${g.thing.pl} är det sammanlagt?`,
        answer: String(boxes * per), unit: g.thing.pl,
      };
    }, (w) => w.answer, taken);

    // åk 4–6 write smaller and get more tasks: the page has the room
    const more = grade >= 4 ? 3 : 0;
    const blocks: Block[] = variant === 0
      ? [{ stage: 'ova', kind: 'grid', title: 'Räkna', cols: 3, items: plain(6 + more) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(2) }]
      : variant === 1
        ? [{ stage: 'ova', kind: 'grid', title: 'Räkna', cols: 3, items: plain(6 + more) }, { stage: 'prova', kind: 'grid', title: 'Vilket tal fattas?', cols: 3, items: missing(3) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1 + more / 3) }]
        : [{ stage: 'ova', kind: 'grid', title: asAdd ? 'Plus flera gånger – det är gånger' : 'Räkna', cols: asAdd ? 2 : 3, items: plain(pics || asAdd ? 6 : 9 + more) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1 + more / 3) }];

    const ea = rng.pick(tables.length > 1 ? tables.filter((t) => t !== 10) : tables) || 4;
    const eb = rng.int(3, 4);
    const N = byLevel(level, [rng.pick([12, 16, 20, 18]), rng.pick([24, 36, 30]), rng.pick([48, 72, 60, 36])]);
    const pairs: string[] = [];
    for (let x = 1; x * x <= N; x++) if (N % x === 0 && N / x <= 12 && x > 1) pairs.push(`${x} · ${N / x}`);
    const ma = rng.pick(tables.filter((t) => t > 2 && t < 10)) || (focus?.tables ? tables[0] : 3);
    let mb = rng.int(3, 9);
    if (mb === ma) mb = ma === 9 ? 7 : ma + 1; // two different factors, or there is nothing to turn round
    const du = level === 1
      ? duel(rng, `${ma} · ${mb} = ${ma + mb}`, `${ma} · ${mb} = ${ma * mb}`)
      : duel(rng, `${Math.max(ma, mb)} · ${Math.min(ma, mb)} är mer än ${Math.min(ma, mb)} · ${Math.max(ma, mb)}.`, `De är lika mycket, ${ma * mb}.`);
    return {
      goal: `Jag kan ${`${tables.join('-, ')}-tabellen`.replace(/, (\d+)-tabellen$/, ' och $1-tabellen')}.`,
      // in a booklet the sheet about the missing number has that sheet's own mistake
      misconception: focus && variant === 1 ? mistake(rng, `${ma} · □ = ${ma * mb}. I rutan ska det stå ${ma * mb - ma}.`, `${ma} · □ = ${ma * mb}. I rutan ska det stå ${mb}.`, String(mb),
        `Svarar eleven ${ma * mb - ma} har hen troligen räknat minus i stället för att fråga: ${ma} gånger vad blir ${ma * mb}?`) : {
        claims: du.claims, ask: ASK, answer: level === 1 ? `${du.rightWho}: ${ma * mb}` : `${du.rightWho}: båda är ${ma * mb}`,
        wrong: level === 1
          ? `Svarar eleven ${ma + mb} har hen troligen blandat ihop gånger med plus: ${ma} · ${mb} är ${ma} grupper med ${mb} i varje.`
          : `Svarar eleven att ${Math.max(ma, mb)} · ${Math.min(ma, mb)} är mer har hen troligen inte sett att talen i en multiplikation kan byta plats – det blir lika mycket.`,
      },
      talk: `Varför blir ${ma} · ${mb} lika mycket som ${mb} · ${ma}? Rita prickar i rader och kolumner och vänd på papperet.`,
      howto: {
        example: `${eb} · ${ea} = ?`,
        steps: [`${eb} · ${ea} betyder ${eb} grupper med ${ea} i varje.`, `${Array(eb).fill(ea).join(' + ')} = ${eb * ea}`, `${eb} · ${ea} = ${eb * ea}`],
        visual: { kind: 'numberline', from: 0, hops: Array(eb).fill(ea) },
      },
      hint: focus?.tables ? tableHint(tables) : byLevel(level, [
        '5-tabellen slutar alltid på 0 eller 5. Och 10-tabellen alltid på 0!',
        'Dubbla 3-tabellen, så får du 6-tabellen: 3 · 4 = 12, så 6 · 4 = 24.',
        '9-tabellen: siffrorna i svaret blir 9 tillsammans. 7 · 9 = 63 och 6 + 3 = 9.',
      ]),
      blocks,
      challenge: { text: `Hitta så många sätt du kan: □ · □ = ${N}`, answer: pairs.join(', ') },
      // a sheet about one table may have used all its facts: the exit slip asks two of them again
      exit: avoiding(null, () => plain(2, tables.length === 1 ? new Set() : taken)).map((t) => ({ q: t.prompt, answer: t.answer })),
    };
  },
};

/** The trick that fits the tables a sheet is about. */
function tableHint(tables: number[]): string {
  const has = (...t: number[]) => t.every((x) => tables.includes(x));
  if (tables.length === 1) {
    const one: Record<number, string> = {
      2: '2-tabellen är dubbelt: 2 · 7 är 7 + 7.',
      3: '3-tabellen: dubbelt och en till. 3 · 6 är 12 + 6.',
      4: '4-tabellen är dubbelt och dubbelt igen: 4 · 6 är 12 + 12.',
      5: '5-tabellen slutar alltid på 0 eller 5.',
      6: '6-tabellen är dubbla 3-tabellen: 3 · 4 = 12, så 6 · 4 = 24.',
      7: '7 · 8 = 56 – tänk 5, 6, 7, 8. Resten kan du vända på: 7 · 3 är 3 · 7.',
      8: '8-tabellen är dubbla 4-tabellen: 4 · 6 = 24, så 8 · 6 = 48.',
      9: '9-tabellen: siffrorna i svaret blir 9 tillsammans. 7 · 9 = 63 och 6 + 3 = 9.',
      10: '10-tabellen: skriv talet och sätt en nolla efter.',
    };
    return one[tables[0]] || 'Byt plats på talen om det är lättare: 7 · 3 är lika mycket som 3 · 7.';
  }
  if (has(3, 6)) return 'Dubbla 3-tabellen, så får du 6-tabellen: 3 · 4 = 12, så 6 · 4 = 24.';
  if (has(4, 8)) return 'Dubbla 4-tabellen, så får du 8-tabellen: 4 · 6 = 24, så 8 · 6 = 48.';
  if (has(5) || has(10)) return '5-tabellen slutar alltid på 0 eller 5. Och 10-tabellen alltid på 0!';
  if (has(9)) return '9-tabellen: siffrorna i svaret blir 9 tillsammans. 7 · 9 = 63 och 6 + 3 = 9.';
  return 'Byt plats på talen om det är lättare: 7 · 3 är lika mycket som 3 · 7.';
}

// ---------- division ----------

export const division: TemplateDef = {
  id: 'division',
  variants: 3,
  make({ grade, level, variant, theme, rng }) {
    const divisors = byLevel(level, [[2, 3, 4, 5], grade >= 5 ? [3, 4, 5, 6, 7] : [2, 3, 4, 5], [6, 7, 8, 9]]);
    const withRest = level >= 2;
    const taken = new Set<string>();
    const make = (rest: boolean) => {
      const d = rng.pick(divisors);
      const q = rng.int(2, level === 3 && grade >= 5 ? 14 : 10);
      const r = rest ? rng.int(1, d - 1) : 0;
      return { n: d * q + r, d, q, r };
    };
    const fmt = (q: number, r: number) => (r ? `${q} rest ${r}` : String(q));
    const grid = (k: number, rest: boolean, used = taken): GridItem[] => distinct(rng, k, () => {
      const x = make(rest);
      return { prompt: rest ? `${x.n} / ${x.d} = □ rest □` : `${x.n} / ${x.d} = □`, answer: fmt(x.q, x.r), pic: level === 1 && x.n <= 20 ? { kind: 'dots' as const, n: x.n } : undefined };
    }, (t) => t.answer, used);
    const backwards = (k: number): GridItem[] => distinct(rng, k, () => {
      const x = make(false);
      return { prompt: `${x.d} · □ = ${x.n}   så   ${x.n} / ${x.d} = □`, answer: String(x.q) };
    }, (t) => t.answer, taken);
    const words = (k: number): WordItem[] => distinct(rng, k, () => {
      const g = rng.pick(theme.groups);
      const x = make(withRest && rng.chance(0.7));
      return {
        text: x.r
          ? `${x.n} ${g.thing.pl} ska delas lika i ${x.d} ${g.box.pl}. Hur många blir det i varje ${g.box.sg}? Hur många blir över?`
          : `${x.n} ${g.thing.pl} ska delas lika i ${x.d} ${g.box.pl}. Hur många blir det i varje ${g.box.sg}?`,
        answer: x.r ? `${x.q} i varje, ${x.r} över` : String(x.q),
        unit: x.r ? undefined : g.thing.pl,
      };
    }, (w) => w.answer, taken);

    const title = withRest ? 'Dela – hur mycket blir över?' : 'Dela';
    const restCols = withRest ? 2 : 3; // "□ rest □" is two boxes: two tasks on a row
    const blocks: Block[] = variant === 0
      ? [{ stage: 'ova', kind: 'grid', title, cols: restCols, items: grid(6, withRest) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(2) }]
      : variant === 1
        ? [{ stage: 'ova', kind: 'grid', title, cols: restCols, items: grid(6, withRest) }, { stage: 'prova', kind: 'grid', title: 'Gångertabellen hjälper', cols: 2, items: backwards(2) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) }]
        : withRest
          ? [{ stage: 'ova', kind: 'grid', title: 'Dela utan rest', cols: 3, items: grid(3, false) }, { stage: 'ova', kind: 'grid', title: 'Dela med rest', cols: 2, items: grid(grade <= 3 ? 2 : 4, true) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) }]
          : [{ stage: 'ova', kind: 'grid', title: 'Gångertabellen hjälper', cols: 2, items: backwards(4) }, { stage: 'prova', kind: 'grid', title: 'Dela', cols: 3, items: grid(3, false) }, { stage: 'prova', kind: 'words', title: 'Läs och räkna', items: words(1) }];

    const ed = rng.pick(divisors.filter((d) => d <= 5).length ? divisors.filter((d) => d <= 5) : divisors);
    const eq = 3;
    const er = withRest ? rng.int(1, ed - 1) : 0;
    const en = ed * eq + er;
    const cd = rng.pick(divisors), cq = rng.int(4, 9), cr = rng.int(1, cd - 1);
    // "Vem har rätt?": a remainder bigger than the divisor (level 1: dividing read as taking away)
    const md = rng.pick([3, 4, 5]), mq = rng.int(3, 6), mr = withRest ? rng.int(1, md - 1) : 0, mn = md * mq + mr;
    const du = withRest
      ? duel(rng, `${mn} / ${md} = ${mq - 1} rest ${mr + md}`, `${mn} / ${md} = ${mq} rest ${mr}`)
      : duel(rng, `${mn} / ${md} = ${mn - md}`, `${mn} / ${md} = ${mq}`);
    return {
      goal: withRest ? 'Jag kan dela och säga hur mycket som blir över.' : 'Jag kan dela lika.',
      misconception: {
        claims: du.claims, ask: ASK, answer: `${du.rightWho}: ${fmt(mq, mr)}`,
        wrong: withRest
          ? `Svarar eleven ${mq - 1} rest ${mr + md} har hen troligen inte sett att resten måste vara mindre än ${md} – då får en ${md}:a till plats.`
          : `Svarar eleven ${mn - md} har hen troligen blandat ihop delat med och minus.`,
      },
      talk: 'Hur kan du kontrollera ett svar i division med hjälp av gånger? Visa med ett eget exempel.',
      howto: {
        example: `${en} / ${ed} = ?`,
        steps: er
          ? [`Hur många ${ed}:or får plats i ${en}?`, `${eq} · ${ed} = ${eq * ed}`, `${en} − ${eq * ed} = ${er} blir över`, `${en} / ${ed} = ${eq} rest ${er}`]
          : [`Hur många ${ed}:or får plats i ${en}?`, `${eq} · ${ed} = ${en}`, `${en} / ${ed} = ${eq}`],
        visual: { kind: 'numberline', from: 0, hops: Array(eq).fill(ed) },
      },
      hint: byLevel(level, [
        'Tänk baklänges: vilket tal gånger 4 blir 20?',
        'Resten måste alltid vara mindre än talet du delar med.',
        'Ta den största gångertabells-produkten som får plats. Resten är det som blir över.',
      ]),
      blocks,
      challenge: { text: `Jag tänker på ett tal. Delar jag det med ${cd} blir det ${cq} rest ${cr}. Vilket tal tänker jag på?`, answer: String(cd * cq + cr) },
      // the slip's two tasks differ from each other, not from the sheet: the quotients without a rest are few
      exit: grid(2, withRest, new Set()).map((t) => ({ q: t.prompt, answer: t.answer })),
    };
  },
};

// ---------- patterns ----------

type Rule = { label: string; next: (prev: number, i: number) => number };

function rulesFor(grade: number, level: number, rng: TemplateInput['rng']): Rule {
  const step = (k: number): Rule => ({ label: `${k > 0 ? '+' : '−'}${Math.abs(k)}`, next: (p) => p + k });
  if (level === 1) return step(rng.pick(grade <= 1 ? [1, 2, 2, 5, -1, 10] : [2, 5, 10, -2, 3, -10]));
  if (level === 2) return step(rng.pick(grade <= 2 ? [3, 4, -3, -5, 5, 4] : [3, 4, 6, -4, -6, 25, 9, -5]));
  const kind = rng.int(0, 3);
  if (kind === 0) return { label: 'öka med 1 mer varje gång', next: (p, i) => p + i + 1 };
  if (kind === 1) return { label: '·2', next: (p) => p * 2 };
  if (kind === 2) { const a = rng.int(3, 5), b = rng.int(1, 2); return { label: `+${a}, −${b}`, next: (p, i) => (i % 2 === 0 ? p + a : p - b) }; }
  return step(rng.pick(grade >= 4 ? [11, 15, 19, -7, -9, 12] : [7, 8, -6, 11]));
}

function sequence(grade: number, level: number, rng: TemplateInput['rng'], length = 7) {
  for (;;) {
    const rule = rulesFor(grade, level, rng);
    const top = grade <= 1 ? 30 : grade <= 2 ? 100 : grade <= 3 ? 200 : 1000;
    let start = rule.label === '·2' ? rng.int(1, 5) : rng.int(level === 1 ? 0 : 1, Math.max(5, Math.floor(top / 3)));
    if (rule.label.startsWith('−')) start = rng.int(Math.floor(top / 3), top - 1);
    const seq = [start];
    for (let i = 0; i < length - 1; i++) seq.push(rule.next(seq[i], i));
    if (seq.some((x) => x < 0 || x > top)) continue;
    return { seq, rule };
  }
}

export const monster: TemplateDef = {
  id: 'monster',
  variants: 3,
  make({ grade, level, variant, rng }) {
    const taken = new Set<string>();
    const numeric = (k: number): SequenceItem[] => distinct(rng, k, () => {
      const { seq } = sequence(grade, level, rng);
      const holes = level === 1 ? [rng.int(3, 6)] : rng.shuffle([1, 2, 3, 4, 5, 6]).slice(0, 2).sort((a, b) => a - b);
      if (level === 3 && rng.chance(0.4)) holes[0] = 0;
      if (new Set(holes.map((i) => seq[i])).size !== holes.length) return { seq: [], answer: '' };
      const shown: (number | null)[] = seq.map((x, i) => (holes.includes(i) ? null : x));
      return { seq: shown, answer: holes.map((i) => sv(seq[i])).join(' och ') };
    }, (t) => t.answer, taken).filter((t) => t.answer);
    const SHAPES = ['●', '▲', '■', '◆', '★'];
    const shapes = (k: number): SequenceItem[] => distinct(rng, k, () => {
      const unit = rng.shuffle(SHAPES).slice(0, level === 1 ? 2 : 3);
      const pattern = level === 1 ? unit : level === 2 ? [unit[0], unit[1], unit[1], unit[2]].slice(0, rng.chance(0.5) ? 3 : 4) : [unit[0], unit[1], unit[2], unit[2], unit[1]];
      const total = Math.max(7, pattern.length + 4); // the whole pattern once and the start of it again: room for ten boxes
      const seq = Array.from({ length: total }, (_, i) => pattern[i % pattern.length]);
      return { seq: [...seq, null], answer: pattern[total % pattern.length], codable: false };
    }, (t) => t.seq.join('') , new Set());
    const ruleWords = (k: number): WordItem[] => distinct(rng, k, () => {
      const { seq, rule } = sequence(grade, Math.min(level, 2), rng, 5);
      return { text: `${seq.slice(0, 4).map((x) => sv(x)).join(', ')}, … Vilken är regeln? Vilket blir nästa tal?`, answer: `${rule.label}, ${sv(seq[4])}` };
    }, (w) => w.answer, taken);

    const blocks: Block[] = variant === 0
      ? [{ stage: 'ova', kind: 'sequences', title: 'Vilka tal fattas?', items: numeric(4) }, { stage: 'prova', kind: 'words', title: 'Hitta regeln', items: ruleWords(2) }]
      : variant === 1
        ? (level === 1
          ? [{ stage: 'ova', kind: 'sequences', title: 'Rita nästa figur', items: shapes(3) }, { stage: 'prova', kind: 'sequences', title: 'Vilka tal fattas?', items: numeric(3) }]
          : [{ stage: 'ova', kind: 'sequences', title: 'Vilka tal fattas?', items: numeric(3) }, { stage: 'prova', kind: 'sequences', title: 'Rita nästa figur', items: shapes(2) }, { stage: 'prova', kind: 'words', title: 'Hitta regeln', items: ruleWords(1) }])
        : [{ stage: 'ova', kind: 'sequences', title: 'Vilka tal fattas?', items: numeric(5) }, { stage: 'prova', kind: 'words', title: 'Hitta regeln', items: ruleWords(1) }];

    const ex = sequence(grade, Math.min(level, 2), rng, 5);
    const diff = ex.seq[1] - ex.seq[0];
    // challenge: the growing pattern's 8th number
    const s0 = rng.int(1, 5);
    const grow = [s0];
    for (let i = 0; i < 7; i++) grow.push(grow[i] + i + 1);
    // the exit slip and "Minns du?" get short sequences with one hole: they must fit a narrow box on one line
    const exit: SequenceItem[] = distinct(rng, 2, () => {
      const { seq } = sequence(grade, Math.min(level, 2), rng, 5);
      const hole = rng.int(2, 4);
      return { seq: seq.map((x, i) => (i === hole ? null : x)), answer: sv(seq[hole]) };
    }, (t) => t.answer, taken);
    // "Vem har rätt?": looking only at the first step
    const m0 = rng.int(2, 5);
    const doubling = [m0, m0 * 2, m0 * 4, m0 * 8];
    const stepped = level === 1 ? (() => { const st = rng.pick([2, 5, 10]); const b = rng.int(1, 5) * st; return [b, b + st, b + 2 * st, b + 3 * st]; })() : doubling;
    const du = level === 1
      ? duel(rng, `Nästa tal är ${stepped[3] + 1}.`, `Nästa tal är ${stepped[3] + (stepped[1] - stepped[0])}.`)
      : duel(rng, `Nästa tal är ${doubling[3] + (doubling[1] - doubling[0])}.`, `Nästa tal är ${doubling[3] * 2}.`);
    const shownSeq = level === 1 ? stepped : doubling;
    return {
      goal: level === 1 ? 'Jag kan fortsätta ett mönster.' : 'Jag kan hitta regeln i en talföljd.',
      misconception: {
        claims: du.claims.map((c) => ({ ...c, says: `${shownSeq.join(', ')}, … ${c.says}` })), ask: ASK,
        answer: level === 1 ? `${du.rightWho}: ${stepped[3] + (stepped[1] - stepped[0])}` : `${du.rightWho}: ${doubling[3] * 2} (·2)`,
        wrong: level === 1
          ? `Svarar eleven ${stepped[3] + 1} har hen troligen räknat ett steg vidare i stället för att följa regeln +${stepped[1] - stepped[0]}.`
          : `Svarar eleven ${doubling[3] + (doubling[1] - doubling[0])} har hen troligen bara tittat på det första steget (+${doubling[1] - doubling[0]}), inte på alla.`,
      },
      talk: 'Hitta på ett eget mönster med en hemlig regel. Kan en kompis lista ut regeln? Hur många tal behöver man se för att vara säker?',
      howto: {
        example: `${ex.seq.slice(0, 3).map((x) => sv(x)).join(', ')}, □`,
        steps: [`Hur mycket ändras talet varje gång? ${sv(ex.seq[1])} − ${sv(ex.seq[0])} = ${sv(diff)}`.replace('= -', '= −'), `Regeln är ${diff > 0 ? '+' : '−'}${Math.abs(diff)}`, `${sv(ex.seq[2])} ${diff > 0 ? '+' : '−'} ${Math.abs(diff)} = ${sv(ex.seq[3])}`],
        visual: { kind: 'sequence', seq: ex.seq.slice(0, 4) },
      },
      hint: byLevel(level, [
        'Titta på två tal bredvid varandra. Hur långt är det mellan dem?',
        'Ibland blir talen mindre – då är regeln minus.',
        'Är skillnaden inte lika varje gång? Titta på skillnaderna – de kan också bilda ett mönster!',
      ]),
      blocks,
      challenge: { text: `Fortsätt mönstret: ${grow.slice(0, 5).join(', ')}, … Vilket är det 8:e talet?`, answer: String(grow[7]) },
      exit: exit.map((t) => ({ q: t.seq.map((x) => (x == null ? '□' : sv(x as number))).join(', '), answer: t.answer })),
    };
  },
};
