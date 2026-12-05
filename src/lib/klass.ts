// Class mode ("Klassläget"): a teacher's lesson, the pupils' page and the teacher's view.
// The teacher's key lives in the address's #fragment (never sent to the server, never in a log or
// an analytics page view) and goes to the server only as the X-Lesson-Key header.
import { api } from '@/lib/api';
import type { ThumbnailCategory } from '@/lib/cardFrame';

export interface LessonApp {
  id: string;
  title: string;
  url: string;
  image_url: string | null;
  categories: ThumbnailCategory[];
}

export interface Lesson {
  code: string;
  ends_at: string;
  active: boolean;
  apps: LessonApp[];
}

export interface LessonAppCounts extends LessonApp {
  opened: number;
  rounds_started: number;
  rounds_done: number;
  average_result: number | null;
  hints: number;
  events_last_minute: number;
  reports_rounds: boolean;
}

export interface LessonView {
  code: string;
  created_at: string;
  ends_at: string;
  active: boolean;
  apps: LessonAppCounts[];
}

export interface NewLesson extends LessonView {
  key: string;
}

const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/;

/** The code as typed, in its one form, or null. */
export function lessonCode(value: string | null | undefined): string | null {
  const c = String(value || '').toUpperCase().replace(/[\s-]/g, '');
  return CODE_RE.test(c) ? c : null;
}

/** "ABC234" shown as "ABC 234" – easier to read from the board. */
export const showCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** The app's address with the lesson's code, kept with what the address already has. */
export function playUrl(appUrl: string, code: string): string {
  try {
    const u = new URL(appUrl);
    u.searchParams.set('klass', code);
    return u.toString();
  } catch {
    return appUrl;
  }
}

export const teacherPath = (code: string, key: string) => `/klass/${code}#nyckel=${encodeURIComponent(key)}`;
export const pupilPath = (code: string) => `/k/${code}`;

export const startLesson = (appIds: string[]) => api.post<NewLesson>('/api/lessons', { app_ids: appIds });
export const getLesson = (code: string) => api.get<Lesson>(`/api/lessons/${code}`);
export const getLessonView = (code: string, key: string) => api.get<LessonView>(`/api/lessons/${code}/view`, { 'X-Lesson-Key': key });
export const endLesson = (code: string, key: string) => api.post<LessonView>(`/api/lessons/${code}/end`, undefined, { 'X-Lesson-Key': key });

// The teacher's own lessons, in this browser only, so a closed tab does not lose the view.
const SAVED = 'skolappar-lektioner';
export interface SavedLesson { code: string; key: string; ends_at: string; titles: string[] }

export function savedLessons(): SavedLesson[] {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED) || '[]') as SavedLesson[];
    return Array.isArray(list) ? list.filter((l) => l && lessonCode(l.code) && Date.parse(l.ends_at) > Date.now()) : [];
  } catch {
    return [];
  }
}

export function saveLesson(l: SavedLesson) {
  try {
    localStorage.setItem(SAVED, JSON.stringify([l, ...savedLessons().filter((x) => x.code !== l.code)].slice(0, 10)));
  } catch { /* private mode: the link is still on the page */ }
}

export function forgetLesson(code: string) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(savedLessons().filter((x) => x.code !== code)));
  } catch { /* nothing kept */ }
}
