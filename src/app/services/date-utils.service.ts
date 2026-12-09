import { Injectable } from '@angular/core';
import {
  DAY_SHORT_NAMES,
  DAYS_PER_WEEK,
  DaySchedule,
  WEEKS_COUNT,
  WeekSchedule,
} from '../models/schedule.models';

export interface ThreeWeekSkeleton {
  readonly alignedStartIso: string;
  readonly alignedEndIso: string;
  readonly weeks: WeekSchedule[];
}

@Injectable({ providedIn: 'root' })
export class DateUtilsService {
  /**
   * Parses a YYYY-MM-DD string at local noon to avoid DST midnight shifts.
   */
  parseIsoDate(iso: string): Date {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!match) {
      throw new Error(`Formato data ISO non valido: "${iso}"`);
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      throw new Error(`Data non valida: "${iso}"`);
    }
    return date;
  }

  formatIsoDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  addDays(iso: string, offset: number): string {
    const date = this.parseIsoDate(iso);
    date.setDate(date.getDate() + offset);
    return this.formatIsoDate(date);
  }

  /**
   * Aligns any date to the Monday of its ISO week (Mon..Sun).
   */
  alignToMonday(iso: string): string {
    const date = this.parseIsoDate(iso);
    const jsDay = date.getDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
    const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
    date.setDate(date.getDate() + diffToMonday);
    return this.formatIsoDate(date);
  }

  formatDayMonth(iso: string): string {
    const date = this.parseIsoDate(iso);
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    return `${d}/${m}`;
  }

  formatFullItalianDate(iso: string): string {
    const date = this.parseIsoDate(iso);
    const dayIndex = date.getDay() === 0 ? 6 : date.getDay() - 1;
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const y = date.getFullYear();
    return `${DAY_SHORT_NAMES[dayIndex]} ${d}/${m}/${y}`;
  }

  buildThreeWeekSkeleton(selectedStartIso: string): ThreeWeekSkeleton {
    const alignedStartIso = this.alignToMonday(selectedStartIso);
    const alignedEndIso = this.addDays(
      alignedStartIso,
      WEEKS_COUNT * DAYS_PER_WEEK - 1,
    );

    const weeks: WeekSchedule[] = [];
    for (let w = 0; w < WEEKS_COUNT; w++) {
      const days: DaySchedule[] = [];
      for (let d = 0; d < DAYS_PER_WEEK; d++) {
        const dateIso = this.addDays(alignedStartIso, w * DAYS_PER_WEEK + d);
        const shortDate = this.formatDayMonth(dateIso);
        days.push({
          dateIso,
          dayIndex: d,
          weekIndex: w,
          headerLabel: `${DAY_SHORT_NAMES[d]} ${shortDate}`,
          shortDate,
          isExtendedDay: d >= 4,
          assignments: {},
        });
      }
      const rangeLabel = `${days[0].shortDate}-${days[DAYS_PER_WEEK - 1].shortDate}`;
      weeks.push({
        weekIndex: w,
        rangeLabel,
        days,
      });
    }

    return {
      alignedStartIso,
      alignedEndIso,
      weeks,
    };
  }
}
