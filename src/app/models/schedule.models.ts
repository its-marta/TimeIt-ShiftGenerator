export type ShiftRole = 1 | 2;
export type StaffShiftRole = ShiftRole | null;

export interface TimeSlot {
  readonly label: string;
  readonly isExtendedOnly: boolean;
}

export const TIME_SLOTS: readonly TimeSlot[] = [
  { label: '14:30 - 16:00', isExtendedOnly: false },
  { label: '16:00 - 17:30', isExtendedOnly: false },
  { label: '17:30 - 19:00', isExtendedOnly: false },
  { label: '19:00 - 20:30', isExtendedOnly: false },
  { label: '20:30 - 22:00', isExtendedOnly: false },
  { label: '22:00 - 23:30', isExtendedOnly: false },
  { label: '23:30 - 1:00', isExtendedOnly: true },
];

export const DAY_SHORT_NAMES: readonly string[] = [
  'Lun',
  'Mar',
  'Mer',
  'Gio',
  'Ven',
  'Sab',
  'Dom',
];

export const DEFAULT_STAFF_COLORS: readonly string[] = [
  '#00FFFF',
  '#00FF00',
  '#9933FF',
];

export const MAX_STAFF = 3;
export const WEEKS_COUNT = 3;
export const DAYS_PER_WEEK = 7;

export interface StaffMember {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly unavailableDates: readonly string[];
}

export interface DaySchedule {
  readonly dateIso: string;
  readonly dayIndex: number; // 0 = Lun .. 6 = Dom
  readonly weekIndex: number; // 0 .. 2
  readonly headerLabel: string; // e.g. "Lun 07/12"
  readonly shortDate: string; // e.g. "07/12"
  readonly isExtendedDay: boolean; // true on Ven/Sab/Dom
  readonly assignments: Record<string, StaffShiftRole>;
}

export interface WeekSchedule {
  readonly weekIndex: number;
  readonly rangeLabel: string; // e.g. "07/12-13/12"
  readonly days: DaySchedule[];
}

export interface GeneratedSchedule {
  readonly alignedStartIso: string;
  readonly alignedEndIso: string;
  readonly weeks: WeekSchedule[];
  readonly warnings: string[];
}

/**
 * Produces a concise (max 5 chars) column header label while disambiguating
 * names that share the same prefix (e.g. "Nome1", "Nome2", "Nome3").
 */
export function getStaffColumnLabel(
  member: StaffMember,
  allStaff: readonly StaffMember[] = [],
): string {
  const clean = member.name.trim();
  if (!clean) {
    return '?';
  }
  if (clean.length <= 5) {
    return clean;
  }

  const base = clean.slice(0, 4);
  const hasPrefixCollision = allStaff.some(
    (other) =>
      other.id !== member.id &&
      other.name.trim().length > 5 &&
      other.name.trim().slice(0, 4).toLowerCase() === base.toLowerCase(),
  );

  if (hasPrefixCollision) {
    const suffix = clean.slice(-1);
    return `${clean.slice(0, 4)}${suffix}`;
  }
  return clean.slice(0, 5);
}

export function formatModificatoText(count: number): string {
  return count === 1 ? 'Modificato: 1 volta' : `Modificato: ${count} volte`;
}
