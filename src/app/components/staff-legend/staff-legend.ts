import { Component, input, output } from '@angular/core';
import { MAX_STAFF, StaffMember } from '../../models/schedule.models';

@Component({
  selector: 'app-staff-legend',
  standalone: true,
  templateUrl: './staff-legend.html',
  styleUrl: './staff-legend.scss',
})
export class StaffLegend {
  readonly staff = input.required<readonly StaffMember[]>();
  readonly maxStaff = MAX_STAFF;

  readonly addPerson = output<void>();
  readonly removePerson = output<string>();
  readonly updateName = output<{ id: string; name: string }>();
  readonly updateColor = output<{ id: string; color: string }>();
  readonly openUnavailability = output<string>();

  onNameInput(id: string, event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.updateName.emit({ id, name: inputEl.value });
  }

  onColorInput(id: string, event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    this.updateColor.emit({ id, color: inputEl.value });
  }

  onCardDoubleClick(event: MouseEvent, id: string): void {
    const target = event.target as HTMLElement | null;
    if (target?.closest('button') || target?.getAttribute('type') === 'color') {
      return;
    }
    if (target instanceof HTMLInputElement && target.type === 'text') {
      target.blur();
    }
    this.openUnavailability.emit(id);
  }
}
