import { TestBed } from '@angular/core/testing';
import {
  GeneratedSchedule,
  StaffMember,
} from '../models/schedule.models';
import { ShiftSolverService } from './shift-solver.service';

describe('ShiftSolverService', () => {
  let service: ShiftSolverService;

  const makeStaff = (count: number): StaffMember[] =>
    [
      { id: 's1', name: 'Ma', color: '#00FFFF', unavailableDates: [] },
      { id: 's2', name: 'Pi', color: '#00FF00', unavailableDates: [] },
      { id: 's3', name: 'Ant', color: '#9933FF', unavailableDates: [] },
    ].slice(0, count);

  const countPersonShifts = (
    schedule: GeneratedSchedule,
    staffId: string,
  ): number => {
    let total = 0;
    for (const week of schedule.weeks) {
      for (const day of week.days) {
        if (day.assignments[staffId] !== null) {
          total++;
        }
      }
    }
    return total;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ShiftSolverService);
  });

  it('assigns 12 shifts per person for 3 staff with valid weekend & coverage rules', () => {
    const staff = makeStaff(3);
    const schedule = service.generateSchedule('2026-12-07', staff, () => 0);

    expect(schedule.warnings).toHaveLength(0);
    for (const member of staff) {
      expect(countPersonShifts(schedule, member.id)).toBe(12);
    }

    for (const week of schedule.weeks) {
      // Lun (0), Ven (4), Sab (5), Dom (6) always have both 1 and 2
      for (const d of [0, 4, 5, 6]) {
        const roles = Object.values(week.days[d].assignments).filter(
          (r) => r !== null,
        );
        expect(roles).toContain(1);
        expect(roles).toContain(2);
        expect(roles).toHaveLength(2);
      }

      // Each person has 1 prima copertura (1) on Ven/Sab/Dom each week
      for (const member of staff) {
        const weekendOnes = [4, 5, 6].filter(
          (d) => week.days[d].assignments[member.id] === 1,
        ).length;
        expect(weekendOnes).toBe(1);

        // No consecutive 1s or consecutive 2s in Ven-Sab-Dom
        for (const d of [4, 5]) {
          const curr = week.days[d].assignments[member.id];
          const next = week.days[d + 1].assignments[member.id];
          if (curr !== null && next !== null) {
            expect(curr).not.toBe(next);
          }
        }
      }
    }

    // Check weekend roles vary across the 3 weeks for each person
    for (const member of staff) {
      const weekendRoleDays = schedule.weeks.map((w) =>
        [4, 5, 6]
          .filter((d) => w.days[d].assignments[member.id] !== null)
          .map((d) => `${d}:${w.days[d].assignments[member.id]}`)
          .join(','),
      );
      expect(new Set(weekendRoleDays).size).toBe(3);
    }
  });

  it('strictly respects unavailability dates for 3 staff while keeping rules intact', () => {
    const staff: StaffMember[] = [
      {
        id: 's1',
        name: 'Ma',
        color: '#00FFFF',
        unavailableDates: ['2026-12-11', '2026-12-14', '2026-12-23'],
      },
      {
        id: 's2',
        name: 'Pi',
        color: '#00FF00',
        unavailableDates: ['2026-12-12', '2026-12-18'],
      },
      {
        id: 's3',
        name: 'Ant',
        color: '#9933FF',
        unavailableDates: ['2026-12-13', '2026-12-21'],
      },
    ];

    const schedule = service.generateSchedule('2026-12-07', staff, () => 0);
    expect(schedule.warnings).toHaveLength(0);

    for (const member of staff) {
      expect(countPersonShifts(schedule, member.id)).toBe(12);
      for (const week of schedule.weeks) {
        for (const day of week.days) {
          if (member.unavailableDates.includes(day.dateIso)) {
            expect(day.assignments[member.id]).toBeNull();
          }
        }
      }
    }
  });

  it('distributes 2 staff shifts with double coverage on Lun/Ven/Sab/Dom and rotation on Mar/Mer/Gio', () => {
    const staff = makeStaff(2);
    const schedule = service.generateSchedule('2026-12-07', staff, () => 0);

    expect(schedule.warnings).toHaveLength(0);
    const s1Count = countPersonShifts(schedule, 's1');
    const s2Count = countPersonShifts(schedule, 's2');
    expect(s1Count + s2Count).toBe(33);
    expect(Math.abs(s1Count - s2Count)).toBeLessThanOrEqual(1);

    for (const week of schedule.weeks) {
      for (const d of [0, 4, 5, 6]) {
        const roles = Object.values(week.days[d].assignments).filter(
          (r) => r !== null,
        );
        expect(roles).toContain(1);
        expect(roles).toContain(2);
      }
      for (const d of [1, 2, 3]) {
        const roles = Object.values(week.days[d].assignments).filter(
          (r) => r !== null,
        );
        expect(roles).toEqual([1]);
      }
      // No consecutive 1s or 2s in Ven-Sab-Dom
      for (const member of staff) {
        for (const d of [4, 5]) {
          expect(week.days[d].assignments[member.id]).not.toBe(
            week.days[d + 1].assignments[member.id],
          );
        }
      }
    }
  });

  it('assigns all available days as role 1 for a single staff member', () => {
    const staff: StaffMember[] = [
      {
        id: 's1',
        name: 'Nome1',
        color: '#00FFFF',
        unavailableDates: ['2026-12-09', '2026-12-25'],
      },
    ];
    const schedule = service.generateSchedule('2026-12-07', staff);

    expect(countPersonShifts(schedule, 's1')).toBe(19);
    expect(schedule.warnings).toHaveLength(1);
    expect(schedule.weeks[0].days[2].assignments['s1']).toBeNull();
    expect(schedule.weeks[2].days[4].assignments['s1']).toBeNull();
  });
});
