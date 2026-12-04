import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSearch, readGrade } from '../search.mjs';
import { loadCurriculum } from '../curriculum.mjs';

const cat = (type, slug, name = slug) => ({ type, slug, name });
const app = (title, description, ages, subject, curriculum = []) => ({
  id: title, title, description, long_description: '', curriculum,
  categories: [...ages.map((a) => cat('age', a)), cat('subject', subject)],
});
const APPS = [
  app('Revolutionernas tid', 'Franska revolutionen och industriella revolutionen.', ['7-9'], 'samhalle'),
  app('Korsningslabbet', 'Arv och evolution: korsa ärtor.', ['7-9'], 'stem'),
  app('Flödeskollen', 'Källkritik i ditt flöde.', ['7-9'], 'sprak'),
  app('Källkollen', 'Källkritik för mellanstadiet.', ['3-6'], 'sprak'),
  app('Luffarschack med Kotten', 'Tre i rad.', ['fk-2'], 'matte'),
  app('Satsskogen', 'Hitta subjekt och predikat – satsdelar.', ['7-9'], 'sprak'),
  app('Ohm-labbet', 'Elektriska kretsar: spänning och ström.', ['7-9'], 'stem'),
  app('Hushållskassan', 'Planera en månads pengar.', ['7-9'], 'samhalle'),
];
const search = createSearch(loadCurriculum());
const titles = (q) => search(APPS, q).map((a) => a.title);

test('a school year is the age, not a word', () => {
  assert.deepEqual(readGrade('åk 8'), { rest: '', ages: ['7-9'] });
  assert.deepEqual(readGrade('årskurs 8 matte'), { rest: 'matte', ages: ['7-9'] });
  assert.deepEqual(readGrade('8an'), { rest: '', ages: ['7-9'] });
  assert.deepEqual(readGrade('Högstadiet'), { rest: '', ages: ['7-9'] });
  assert.deepEqual(readGrade('åk 5'), { rest: '', ages: ['3-6'] });
  assert.deepEqual(readGrade('åk 4-6 bråk'), { rest: 'brak', ages: ['3-6'] });
  assert.deepEqual(readGrade('100 kronor'), { rest: '100 kronor', ages: null });
  for (const q of ['åk 8', 'årskurs 8', '8an', 'högstadiet']) {
    assert.deepEqual(titles(q), ['Revolutionernas tid', 'Korsningslabbet', 'Flödeskollen', 'Satsskogen', 'Ohm-labbet', 'Hushållskassan'], q);
  }
  assert.deepEqual(titles('källkritik åk 8'), ['Flödeskollen']);
  assert.deepEqual(titles('luffarschack åk 8'), ['Luffarschack med Kotten'], 'none for that age: the others');
});

test('a word inside another is not a hit: evolution is not revolution', () => {
  assert.deepEqual(titles('evolution'), ['Korsningslabbet']);
  assert.deepEqual(titles('schack'), ['Luffarschack med Kotten'], 'the last part of a compound still is');
});

test("a pupil's words lead to the apps' words", () => {
  assert.deepEqual(titles('fake news'), ['Flödeskollen', 'Källkollen']);
  assert.deepEqual(titles('grammatik'), ['Satsskogen']);
  assert.deepEqual(titles('elektricitet'), ['Ohm-labbet']);
  assert.deepEqual(titles('budget'), ['Hushållskassan']);
  assert.deepEqual(titles('so'), ['Revolutionernas tid', 'Hushållskassan']);
  assert.deepEqual(titles('so åk 8'), ['Revolutionernas tid', 'Hushållskassan']);
  assert.deepEqual(titles('lu'), ['Luffarschack med Kotten']);
});
