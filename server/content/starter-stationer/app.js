'use strict';
// The content of the app: change this file. core.js (stations, stars, sound, quiz, result) stays as it is.
// Example: the solar system. Two stations and a quiz; every station ends with a result and stars.

const PLANETS = ['Merkurius', 'Venus', 'Jorden', 'Mars', 'Jupiter', 'Saturnus', 'Uranus', 'Neptunus'];

// The quiz: [question, the right answer, three wrong ones, the explanation shown after a right answer]
const BANK = [
  ['Vilken planet är störst?', 'Jupiter', 'Saturnus', 'Jorden', 'Neptunus', 'Jupiter är så stor att alla andra planeter skulle få plats i den.'],
  ['Vilken planet ligger närmast solen?', 'Merkurius', 'Venus', 'Mars', 'Jorden', 'Merkurius går ett varv runt solen på bara 88 dygn.'],
  ['Vad är solen?', 'En stjärna', 'En planet', 'En måne', 'En komet', 'Solen är en stjärna – en jättelik klot av glödande gas.'],
  ['Hur lång tid tar det för jorden att gå ett varv runt solen?', 'Ett år', 'Ett dygn', 'En månad', 'Tio år', 'Ett varv runt solen = ett år. Ett varv runt sin egen axel = ett dygn.'],
  ['Vilken planet kallas den röda planeten?', 'Mars', 'Venus', 'Jupiter', 'Merkurius', 'Mars marken innehåller järnoxid – rost – som gör den röd.'],
  ['Vilken planet har de tydligaste ringarna?', 'Saturnus', 'Mars', 'Jorden', 'Venus', 'Saturnus ringar är gjorda av is och sten.'],
  ['Varför har vi dag och natt?', 'Jorden snurrar runt sin egen axel', 'Solen slocknar på natten', 'Månen skymmer solen', 'Jorden går runt solen', 'Den sida av jorden som är vänd mot solen har dag.'],
  ['Hur många planeter finns i vårt solsystem?', 'Åtta', 'Sju', 'Nio', 'Tolv', 'Pluto räknas sedan 2006 som en dvärgplanet.'],
  ['Vilken planet är varmast?', 'Venus', 'Merkurius', 'Mars', 'Jupiter', 'Venus tjocka atmosfär stänger inne värmen – över 400 grader.'],
];

// game() from core.js: every station is { id, max (most stars), start }, the quiz { id: 'quiz', bank, n }
const G = game({ id: 'solsystemet', stations: [
  { id: 'order', max: 6, start: startOrder },
  { id: 'fast', max: 8, start: startFast },
  { id: 'quiz', bank: BANK, n: 8 },
] });
const { feedback, finish, choices } = G;

// Station 1: which planet comes after – choices, an explanation, the next question, a result
function startOrder() {
  const qs = shuffle([0, 1, 2, 3, 4, 5, 6]).slice(0, 6); let i = 0; let got = 0;
  const show = () => {
    const k = qs[i]; $('order-count').textContent = `${i + 1}/${qs.length}`; $('order-fb').textContent = '';
    $('order-q').innerHTML = `Vilken planet kommer efter <b>${PLANETS[k]}</b>, längre ut från solen?`;
    const wrong = shuffle(PLANETS.filter((p) => p !== PLANETS[k + 1] && p !== PLANETS[k])).slice(0, 3);
    choices($('order-choices'), [PLANETS[k + 1], ...wrong], (first) => {
      if (first) got++;
      feedback($('order-fb'), true, `Rätt! Ordningen: ${PLANETS.join(' – ')}.`);
      setTimeout(() => { i++; if (i < qs.length) show(); else { $('order-q').textContent = ''; finish('order', got, qs.length, $('order-choices'), 'rätt på första försöket.'); } }, 1800);
    }, () => feedback($('order-fb'), false, 'Inte riktigt – tänk på ordningen från solen och ut.'));
  };
  show();
}

// Station 2: true or false against the clock – a time to beat
function startFast() {
  const facts = shuffle([['Jorden är den tredje planeten från solen.', true], ['Månen är en planet.', false], ['Jupiter är större än Jorden.', true],
    ['Solen går runt jorden.', false], ['Mars har två små månar.', true], ['Saturnus är en stenplanet.', false], ['Neptunus ligger längst ut.', true], ['Venus är kallast.', false]]);
  let i = 0; let got = 0; const t0 = performance.now(); let timer = 0;
  const tick = () => { $('fast-time').textContent = `⏱️ ${fmt((performance.now() - t0) / 1000, 1)} s`; timer = requestAnimationFrame(tick); };
  G.cleanups.push(() => cancelAnimationFrame(timer));   // stopped when the child leaves the station
  const answer = (said) => {
    const [, truth] = facts[i]; if (said === truth) got++;
    feedback($('fast-fb'), said === truth, said === truth ? 'Rätt!' : `Nej – det är ${truth ? 'sant' : 'falskt'}.`);
    i++; if (i < facts.length) show();
    else { cancelAnimationFrame(timer); $('fast-true').disabled = $('fast-false').disabled = true; $('fast-q').textContent = '';
      finish('fast', got, facts.length, $('fast-fb'), `rätt på ${fmt((performance.now() - t0) / 1000, 1)} sekunder. Kan du slå det?`); }
  };
  const show = () => { $('fast-count').textContent = `${i + 1}/${facts.length}`; $('fast-q').textContent = facts[i][0]; };
  $('fast-true').onclick = () => answer(true); $('fast-false').onclick = () => answer(false); $('fast-true').disabled = $('fast-false').disabled = false;
  tick(); show();
}
