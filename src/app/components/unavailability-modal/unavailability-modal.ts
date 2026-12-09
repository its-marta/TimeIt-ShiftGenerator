import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  StaffMember,
  getStaffColumnLabel,
} from '../../models/schedule.models';
import { DateUtilsService } from '../../services/date-utils.service';

@Component({
  selector: 'app-unavailability-modal',
  standalone: true,
  templateUrl: './unavailability-modal.html',
  styleUrl: './unavailability-modal.scss',
})
export class UnavailabilityModal {
  private readonly dateUtils = inject(DateUtilsService);

  readonly member = input.required<StaffMember>();
  readonly allStaff = input.required<readonly StaffMember[]>();
  readonly startDateIso = input.required<string>();

  readonly saveDates = output<{ id: string; dates: string[] }>();
  readonly cancel = output<void>();

  protected readonly draftDates = signal<string[]>([]);
  protected readonly pickerDate = signal<string>('');
  protected readonly conflictMessage = signal<string | null>(null);

  protected readonly skeleton = computed(() =>
    this.dateUtils.buildThreeWeekSkeleton(this.startDateIso()),
  );

  protected readonly activePeriodDates = computed(() => {
    const set = new Set<string>();
    for (const week of this.skeleton().weeks) {
      for (const day of week.days) {
        set.add(day.dateIso);
      }
    }
    return set;
  });

  protected readonly takenByOthers = computed(() => {
    const currentId = this.member().id;
    const map = new Map<string, StaffMember>();
    for (const other of this.allStaff()) {
      if (other.id === currentId) continue;
      for (const dateIso of other.unavailableDates) {
        map.set(dateIso, other);
      }
    }
    return map;
  });

  protected readonly sortedDraftDates = computed(() =>
    [...this.draftDates()].sort(),
  );

  constructor() {
    effect(() => {
      const m = this.member();
      this.draftDates.set([...m.unavailableDates].sort());
      this.pickerDate.set('');
      this.conflictMessage.set(null);
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cancel.emit();
  }

  getOwnerLabel(owner: StaffMember): string {
    return getStaffColumnLabel(owner, this.allStaff());
  }

  formatDateLabel(dateIso: string): string {
    return this.dateUtils.formatFullItalianDate(dateIso);
  }

  isDateSelected(dateIso: string): boolean {
    return this.draftDates().includes(dateIso);
  }

  isDateOutsidePeriod(dateIso: string): boolean {
    return !this.activePeriodDates().has(dateIso);
  }

  togglePeriodDate(dateIso: string): void {
    const owner = this.takenByOthers().get(dateIso);
    if (owner) {
      const ownerName = owner.name.trim() || 'un altro operatore';
      this.conflictMessage.set(`Questa data è già presa da ${ownerName}`);
      return;
    }

    this.conflictMessage.set(null);
    const current = this.draftDates();
    if (current.includes(dateIso)) {
      this.draftDates.set(current.filter((d) => d !== dateIso));
    } else {
      this.draftDates.set([...current, dateIso].sort());
    }
  }

  onPickerChange(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.pickerDate.set(inputEl.value);
    this.conflictMessage.set(null);
  }

  addPickedDate(): void {
    const dateIso = this.pickerDate().trim();
    if (!dateIso) return;

    const owner = this.takenByOthers().get(dateIso);
    if (owner) {
      const ownerName = owner.name.trim() || 'un altro operatore';
      this.conflictMessage.set(`Questa data è già presa da ${ownerName}`);
      return;
    }

    this.conflictMessage.set(null);
    if (!this.draftDates().includes(dateIso)) {
      this.draftDates.set([...this.draftDates(), dateIso].sort());
    }
    this.pickerDate.set('');
  }

  removeDate(dateIso: string): void {
    this.conflictMessage.set(null);
    this.draftDates.set(this.draftDates().filter((d) => d !== dateIso));
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.cancel.emit();
    }
  }

  onSave(): void {
    this.saveDates.emit({
      id: this.member().id,
      dates: [...this.draftDates()].sort(),
    });
  }
}
