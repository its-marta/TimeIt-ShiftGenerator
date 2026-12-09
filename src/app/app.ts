import { Component, computed, inject, signal } from '@angular/core';
import { ScheduleGrid } from './components/schedule-grid/schedule-grid';
import { StaffLegend } from './components/staff-legend/staff-legend';
import { UnavailabilityModal } from './components/unavailability-modal/unavailability-modal';
import {
  DEFAULT_STAFF_COLORS,
  GeneratedSchedule,
  MAX_STAFF,
  StaffMember,
  StaffShiftRole,
  formatModificatoText,
} from './models/schedule.models';
import { DateUtilsService } from './services/date-utils.service';
import { PngExportService } from './services/png-export.service';
import { ShiftSolverService } from './services/shift-solver.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [StaffLegend, UnavailabilityModal, ScheduleGrid],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  private readonly dateUtils = inject(DateUtilsService);
  private readonly shiftSolver = inject(ShiftSolverService);
  private readonly pngExport = inject(PngExportService);

  private nextStaffCounter = 2;

  protected readonly startDateIso = signal<string>(
    this.dateUtils.formatIsoDate(new Date()),
  );

  protected readonly staff = signal<StaffMember[]>([
    {
      id: 'staff-1',
      name: 'Nome1',
      color: DEFAULT_STAFF_COLORS[0],
      unavailableDates: [],
    },
  ]);

  protected readonly editingMemberId = signal<string | null>(null);
  protected readonly savedSchedule = signal<GeneratedSchedule | null>(null);
  protected readonly workingSchedule = signal<GeneratedSchedule | null>(null);
  protected readonly modificatoCount = signal<number>(0);
  protected readonly staffChangedNotice = signal<boolean>(false);

  protected readonly alignedRange = computed(() => {
    const skeleton = this.dateUtils.buildThreeWeekSkeleton(this.startDateIso());
    const first = skeleton.weeks[0].days[0].headerLabel;
    const last = skeleton.weeks[2].days[6].headerLabel;
    return `${first} – ${last}`;
  });

  protected readonly editingMember = computed(() => {
    const id = this.editingMemberId();
    if (!id) return null;
    return this.staff().find((m) => m.id === id) ?? null;
  });

  protected readonly hasUnsavedChanges = computed(() => {
    const saved = this.savedSchedule();
    const working = this.workingSchedule();
    if (!saved || !working) return false;
    return !this.schedulesEqual(saved, working);
  });

  protected readonly modificatoText = computed(() => {
    const count = this.modificatoCount();
    return count > 0 ? formatModificatoText(count) : null;
  });

  onStartDateChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (!value) return;
    this.startDateIso.set(value);
  }

  onAddPerson(): void {
    const current = this.staff();
    if (current.length >= MAX_STAFF) return;

    const usedNames = new Set(current.map((s) => s.name.trim()));
    let defaultName = `Nome${current.length + 1}`;
    for (let idx = 1; idx <= MAX_STAFF + 1; idx++) {
      const candidate = `Nome${idx}`;
      if (!usedNames.has(candidate)) {
        defaultName = candidate;
        break;
      }
    }

    const usedColors = new Set(current.map((s) => s.color.toUpperCase()));
    const defaultColor =
      DEFAULT_STAFF_COLORS.find((c) => !usedColors.has(c.toUpperCase())) ??
      DEFAULT_STAFF_COLORS[current.length % DEFAULT_STAFF_COLORS.length];

    const newMember: StaffMember = {
      id: `staff-${this.nextStaffCounter++}`,
      name: defaultName,
      color: defaultColor,
      unavailableDates: [],
    };

    this.staff.set([...current, newMember]);
    this.syncSchedulesWithStaffChange(newMember.id, 'add');
  }

  onRemovePerson(id: string): void {
    const current = this.staff();
    if (current.length <= 1) return;
    this.staff.set(current.filter((m) => m.id !== id));
    if (this.editingMemberId() === id) {
      this.editingMemberId.set(null);
    }
    this.syncSchedulesWithStaffChange(id, 'remove');
  }

  onUpdateName(payload: { id: string; name: string }): void {
    this.staff.update((list) =>
      list.map((m) =>
        m.id === payload.id ? { ...m, name: payload.name } : m,
      ),
    );
  }

  onUpdateColor(payload: { id: string; color: string }): void {
    this.staff.update((list) =>
      list.map((m) =>
        m.id === payload.id ? { ...m, color: payload.color } : m,
      ),
    );
  }

  onOpenUnavailability(id: string): void {
    this.editingMemberId.set(id);
  }

  onSaveUnavailability(payload: { id: string; dates: string[] }): void {
    this.staff.update((list) =>
      list.map((m) =>
        m.id === payload.id ? { ...m, unavailableDates: payload.dates } : m,
      ),
    );
    this.editingMemberId.set(null);
  }

  onCancelUnavailability(): void {
    this.editingMemberId.set(null);
  }

  generateSchedule(): void {
    const generated = this.shiftSolver.generateSchedule(
      this.startDateIso(),
      this.staff(),
    );
    this.savedSchedule.set(this.cloneSchedule(generated));
    this.workingSchedule.set(this.cloneSchedule(generated));
    this.modificatoCount.set(0);
    this.staffChangedNotice.set(false);
  }

  onSetAssignment(payload: {
    weekIndex: number;
    dayIndex: number;
    staffId: string;
    role: StaffShiftRole;
  }): void {
    const current = this.workingSchedule();
    if (!current) return;

    const updated = this.cloneSchedule(current);
    updated.weeks[payload.weekIndex].days[payload.dayIndex].assignments[
      payload.staffId
    ] = payload.role;
    this.workingSchedule.set(updated);
  }

  onSwapAssignments(payload: {
    weekIndex: number;
    dayIndex: number;
    staffAId: string;
    staffBId: string;
  }): void {
    const current = this.workingSchedule();
    if (!current) return;

    const updated = this.cloneSchedule(current);
    const assignments =
      updated.weeks[payload.weekIndex].days[payload.dayIndex].assignments;
    const roleA = assignments[payload.staffAId] ?? null;
    const roleB = assignments[payload.staffBId] ?? null;
    assignments[payload.staffAId] = roleB;
    assignments[payload.staffBId] = roleA;
    this.workingSchedule.set(updated);
  }

  onClearDay(payload: { weekIndex: number; dayIndex: number }): void {
    const current = this.workingSchedule();
    if (!current) return;

    const updated = this.cloneSchedule(current);
    const assignments =
      updated.weeks[payload.weekIndex].days[payload.dayIndex].assignments;
    for (const key of Object.keys(assignments)) {
      assignments[key] = null;
    }
    this.workingSchedule.set(updated);
  }

  saveManualChanges(): void {
    const working = this.workingSchedule();
    if (!working || !this.hasUnsavedChanges()) return;
    this.savedSchedule.set(this.cloneSchedule(working));
    this.modificatoCount.update((c) => c + 1);
  }

  discardManualChanges(): void {
    const saved = this.savedSchedule();
    if (!saved) return;
    this.workingSchedule.set(this.cloneSchedule(saved));
  }

  downloadPng(): void {
    const schedule = this.workingSchedule();
    if (!schedule || this.hasUnsavedChanges()) return;
    this.pngExport.downloadSchedulePng(
      schedule,
      this.staff(),
      this.modificatoCount(),
    );
  }

  private syncSchedulesWithStaffChange(
    staffId: string,
    mode: 'add' | 'remove',
  ): void {
    const transform = (sched: GeneratedSchedule | null): GeneratedSchedule | null => {
      if (!sched) return null;
      const cloned = this.cloneSchedule(sched);
      for (const week of cloned.weeks) {
        for (const day of week.days) {
          if (mode === 'add') {
            day.assignments[staffId] = null;
          } else {
            delete day.assignments[staffId];
          }
        }
      }
      return cloned;
    };

    if (this.savedSchedule() || this.workingSchedule()) {
      this.savedSchedule.update(transform);
      this.workingSchedule.update(transform);
      this.staffChangedNotice.set(true);
    }
  }

  private cloneSchedule(sched: GeneratedSchedule): GeneratedSchedule {
    return {
      ...sched,
      warnings: [...sched.warnings],
      weeks: sched.weeks.map((w) => ({
        ...w,
        days: w.days.map((d) => ({
          ...d,
          assignments: { ...d.assignments },
        })),
      })),
    };
  }

  private schedulesEqual(a: GeneratedSchedule, b: GeneratedSchedule): boolean {
    if (a.alignedStartIso !== b.alignedStartIso) return false;
    for (let w = 0; w < a.weeks.length; w++) {
      for (let d = 0; d < a.weeks[w].days.length; d++) {
        const assignA = a.weeks[w].days[d].assignments;
        const assignB = b.weeks[w].days[d].assignments;
        const keys = new Set([
          ...Object.keys(assignA),
          ...Object.keys(assignB),
        ]);
        for (const k of keys) {
          if ((assignA[k] ?? null) !== (assignB[k] ?? null)) {
            return false;
          }
        }
      }
    }
    return true;
  }
}
