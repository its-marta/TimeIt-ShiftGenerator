import {
  Component,
  computed,
  HostListener,
  input,
  output,
  signal,
} from '@angular/core';
import {
  DaySchedule,
  GeneratedSchedule,
  StaffMember,
  StaffShiftRole,
  TIME_SLOTS,
  getStaffColumnLabel,
} from '../../models/schedule.models';

export interface ActiveCellEditor {
  readonly weekIndex: number;
  readonly dayIndex: number;
  readonly staffId: string;
  readonly top: number;
  readonly left: number;
}

@Component({
  selector: 'app-schedule-grid',
  standalone: true,
  templateUrl: './schedule-grid.html',
  styleUrl: './schedule-grid.scss',
})
export class ScheduleGrid {
  readonly schedule = input.required<GeneratedSchedule>();
  readonly staff = input.required<readonly StaffMember[]>();
  readonly modificatoLabel = input<string | null>(null);

  readonly setAssignment = output<{
    weekIndex: number;
    dayIndex: number;
    staffId: string;
    role: StaffShiftRole;
  }>();

  readonly swapAssignments = output<{
    weekIndex: number;
    dayIndex: number;
    staffAId: string;
    staffBId: string;
  }>();

  readonly clearDay = output<{
    weekIndex: number;
    dayIndex: number;
  }>();

  protected readonly timeSlots = TIME_SLOTS;
  protected readonly editor = signal<ActiveCellEditor | null>(null);

  protected readonly staffShiftSummary = computed(() => {
    const sched = this.schedule();
    return this.staff().map((member) => {
      let total = 0;
      let ones = 0;
      let twos = 0;
      for (const week of sched.weeks) {
        for (const day of week.days) {
          const role = day.assignments[member.id];
          if (role === 1) {
            total++;
            ones++;
          } else if (role === 2) {
            total++;
            twos++;
          }
        }
      }
      return { member, total, ones, twos };
    });
  });

  protected readonly editorContext = computed(() => {
    const ed = this.editor();
    if (!ed) return null;
    const week = this.schedule().weeks[ed.weekIndex];
    const day = week?.days[ed.dayIndex];
    const member = this.staff().find((s) => s.id === ed.staffId);
    if (!week || !day || !member) return null;

    const currentRole = day.assignments[member.id] ?? null;
    const isMarkedUnavailable = member.unavailableDates.includes(day.dateIso);
    const others = this.staff().filter((s) => s.id !== member.id);

    return {
      ...ed,
      day,
      member,
      currentRole,
      isMarkedUnavailable,
      others,
    };
  });

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.editor.set(null);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.editor()) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest('.shift-editor-popover') ||
      target?.closest('.editable-col-cell')
    ) {
      return;
    }
    this.editor.set(null);
  }

  getColLabel(member: StaffMember): string {
    return getStaffColumnLabel(member, this.staff());
  }

  isSlotColored(
    day: DaySchedule,
    memberId: string,
    isExtendedOnly: boolean,
  ): boolean {
    const role = day.assignments[memberId];
    if (!role) return false;
    return !isExtendedOnly || day.isExtendedDay;
  }

  openEditor(
    event: MouseEvent,
    weekIndex: number,
    dayIndex: number,
    staffId: string,
  ): void {
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const popoverWidth = 240;
    const popoverHeight = 250;

    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - popoverWidth - 16),
    );
    const preferBelow = rect.bottom + popoverHeight < window.innerHeight - 12;
    const top = preferBelow
      ? rect.bottom + 6
      : Math.max(12, rect.top - popoverHeight - 6);

    this.editor.set({ weekIndex, dayIndex, staffId, top, left });
  }

  chooseRole(role: StaffShiftRole): void {
    const ctx = this.editorContext();
    if (!ctx) return;
    this.setAssignment.emit({
      weekIndex: ctx.weekIndex,
      dayIndex: ctx.dayIndex,
      staffId: ctx.staffId,
      role,
    });
    this.editor.set(null);
  }

  swapWith(otherId: string): void {
    const ctx = this.editorContext();
    if (!ctx) return;
    this.swapAssignments.emit({
      weekIndex: ctx.weekIndex,
      dayIndex: ctx.dayIndex,
      staffAId: ctx.staffId,
      staffBId: otherId,
    });
    this.editor.set(null);
  }

  clearEntireDay(): void {
    const ctx = this.editorContext();
    if (!ctx) return;
    this.clearDay.emit({
      weekIndex: ctx.weekIndex,
      dayIndex: ctx.dayIndex,
    });
    this.editor.set(null);
  }

  isActiveColumn(weekIndex: number, dayIndex: number, staffId: string): boolean {
    const ed = this.editor();
    return (
      ed !== null &&
      ed.weekIndex === weekIndex &&
      ed.dayIndex === dayIndex &&
      ed.staffId === staffId
    );
  }
}
