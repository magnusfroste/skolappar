// Class mode ("Klassläget"): the lesson code a teacher makes and pupils type. Pure helpers; the
// lessons themselves are kept by the store (server/store.mjs).
import { randomInt } from 'node:crypto';

// No look-alikes: no 0/O, 1/I/L. 31 signs, 6 places: about 887 million codes.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** A new random lesson code. */
export function newLessonCode(random = randomInt) {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[random(CODE_ALPHABET.length)];
  return code;
}

/** The code as typed ("abc 234", "abc-234") in its one form, or null when it cannot be a code. */
export function lessonCode(value) {
  if (typeof value !== 'string') return null;
  const c = value.toUpperCase().replace(/[\s-]/g, '');
  return CODE_RE.test(c) ? c : null;
}

export const LESSON_HOURS = 12;         // a lesson takes events this long after it starts
export const LESSON_KEEP_HOURS = 24;    // its counts are deleted this long after it ends
export const LESSON_MAX_APPS = 12;
// what the teacher sees per app – no level, no time, nothing per pupil
export const LESSON_EVENTS = new Set(['start', 'round_start', 'round_done', 'hint']);
// an average result is shown from this many finished rounds, so it is never one pupil's result
export const LESSON_MIN_ROUNDS_FOR_AVERAGE = 3;

// Class mode works for anyone with the address, but the site links to it (start page, app pages,
// sitemap, search engines) only once an admin turns this setting on in /admin – a quiet start.
export const CLASS_MODE_SETTING = 'class_mode_public';
export const classModeOpen = (store) => store.getSetting?.(CLASS_MODE_SETTING) === true;
