// One icon per type of sheet (the types are the format's: server/content/stigen/README.md).
import { BookOpen, BookOpenText, ClipboardCheck, FlaskConical, ListChecks, Mountain, PencilLine, PenLine, Puzzle, RotateCcw, type LucideIcon } from 'lucide-react';

export const TYPE_ICON: Record<string, LucideIcon> = {
  teori: BookOpen, las: BookOpenText, ovning: PencilLine, skriv: PenLine, laboration: FlaskConical, diagnos: ClipboardCheck,
  repetition: RotateCcw, utmaning: Mountain, sammanfattning: ListChecks, projekt: Puzzle,
};
export const typeIcon = (typ: string): LucideIcon => TYPE_ICON[typ] || BookOpen;
