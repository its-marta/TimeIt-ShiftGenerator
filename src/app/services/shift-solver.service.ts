import { Injectable, inject } from '@angular/core';
import {
  DAYS_PER_WEEK,
  GeneratedSchedule,
  StaffMember,
  StaffShiftRole,
  WEEKS_COUNT,
  WeekSchedule,
} from '../models/schedule.models';
import { DateUtilsService } from './date-utils.service';

type DayPair = readonly [number | null, number | null];

interface WeekendCandidate {
  readonly days: readonly [DayPair, DayPair, DayPair]; // Ven, Sab, Dom
  readonly hardViolations: number;
  readonly balancePenalty: number;
}

interface WeekdayCandidate {
  readonly days: readonly [DayPair, DayPair, DayPair, DayPair]; // Lun, Mar, Mer, Gio
  readonly counts: readonly number[];
  readonly onesCounts: readonly number[];
  readonly doubleWeekdaysCount: number; // out of Mar/Mer/Gio
  readonly doubleWeekdayMask: number; // bitmask of Mar(1), Mer(2), Gio(4)
  readonly localPenalty: number;
}

interface ThreeWeekWeekendPlan {
  readonly weeks: readonly [WeekendCandidate, WeekendCandidate, WeekendCandidate];
  readonly score: number;
}

@Injectable({ providedIn: 'root' })
export class ShiftSolverService {
  private readonly dateUtils = inject(DateUtilsService);

  generateSchedule(
    selectedStartIso: string,
    staff: readonly StaffMember[],
    rng: () => number = Math.random,
  ): GeneratedSchedule {
    const skeleton = this.dateUtils.buildThreeWeekSkeleton(selectedStartIso);
    const warnings: string[] = [];

    if (staff.length === 0) {
      return {
        alignedStartIso: skeleton.alignedStartIso,
        alignedEndIso: skeleton.alignedEndIso,
        weeks: skeleton.weeks,
        warnings: ['Aggiungi almeno una persona nella legenda per generare i turni.'],
      };
    }

    const avail = this.buildAvailabilityMatrix(skeleton.weeks, staff);

    let grid: DayPair[][];
    if (staff.length === 1) {
      grid = this.solveOneStaff(avail, warnings);
    } else if (staff.length === 2) {
      grid = this.solveTwoStaff(avail, rng, warnings);
    } else {
      grid = this.solveThreeStaff(avail, rng, warnings);
    }

    const filledWeeks: WeekSchedule[] = skeleton.weeks.map((week, w) => ({
      ...week,
      days: week.days.map((day, d) => {
        const [firstIdx, secondIdx] = grid[w][d];
        const assignments: Record<string, StaffShiftRole> = {};
        for (const member of staff) {
          assignments[member.id] = null;
        }
        if (firstIdx !== null) {
          assignments[staff[firstIdx].id] = 1;
        }
        if (secondIdx !== null) {
          assignments[staff[secondIdx].id] = 2;
        }
        return {
          ...day,
          assignments,
        };
      }),
    }));

    return {
      alignedStartIso: skeleton.alignedStartIso,
      alignedEndIso: skeleton.alignedEndIso,
      weeks: filledWeeks,
      warnings,
    };
  }

  private buildAvailabilityMatrix(
    weeks: readonly WeekSchedule[],
    staff: readonly StaffMember[],
  ): number[][][] {
    const unavailableSets = staff.map((s) => new Set(s.unavailableDates));
    return weeks.map((week) =>
      week.days.map((day) => {
        const available: number[] = [];
        for (let i = 0; i < staff.length; i++) {
          if (!unavailableSets[i].has(day.dateIso)) {
            available.push(i);
          }
        }
        return available;
      }),
    );
  }

  private getDayPairOptions(
    available: readonly number[],
    requireTwo: boolean,
  ): DayPair[] {
    if (available.length === 0) {
      return [[null, null]];
    }
    if (available.length === 1 || !requireTwo) {
      return available.map((p) => [p, null] as const);
    }
    const pairs: DayPair[] = [];
    for (let i = 0; i < available.length; i++) {
      for (let j = 0; j < available.length; j++) {
        if (i !== j) {
          pairs.push([available[i], available[j]] as const);
        }
      }
    }
    return pairs;
  }

  // =========================================================================
  // 1 PERSONA
  // =========================================================================

  private solveOneStaff(avail: number[][][], warnings: string[]): DayPair[][] {
    let missedDays = 0;
    const grid = avail.map((week) =>
      week.map((dayAvail) => {
        if (dayAvail.length > 0) {
          return [dayAvail[0], null] as const;
        }
        missedDays++;
        return [null, null] as const;
      }),
    );
    if (missedDays > 0) {
      warnings.push(
        `${missedDays} giorn${missedDays === 1 ? 'o resta scoperto' : 'i restano scoperti'} perché l'unico operatore è segnato assente.`,
      );
    }
    return grid;
  }

  // =========================================================================
  // 2 PERSONE
  // =========================================================================

  private solveTwoStaff(
    avail: number[][][],
    rng: () => number,
    warnings: string[],
  ): DayPair[][] {
    const n = 2;
    const weekendPlans = this.buildBestWeekendPlansTwoStaff(avail, rng);

    let bestScore = Number.POSITIVE_INFINITY;
    let bestGrid: DayPair[][] | null = null;

    for (const weekendPlan of weekendPlans.slice(0, 6)) {
      const weekdayOptionsByWeek = [0, 1, 2].map((w) =>
        this.buildWeekdayCandidatesTwoStaff(avail[w], rng),
      );

      for (const wd0 of weekdayOptionsByWeek[0]) {
        for (const wd1 of weekdayOptionsByWeek[1]) {
          for (const wd2 of weekdayOptionsByWeek[2]) {
            const candidateGrid: DayPair[][] = [
              [...wd0.days, ...weekendPlan.weeks[0].days],
              [...wd1.days, ...weekendPlan.weeks[1].days],
              [...wd2.days, ...weekendPlan.weeks[2].days],
            ];
            const score =
              weekendPlan.score +
              this.scoreFullSchedule(candidateGrid, n, [0, 0], true, rng);
            if (score < bestScore) {
              bestScore = score;
              bestGrid = candidateGrid;
            }
          }
        }
      }
    }

    const result = bestGrid ?? this.fallbackEmptyGrid();
    this.collectCoverageWarnings(result, avail, n, warnings);
    return result;
  }

  private buildBestWeekendPlansTwoStaff(
    avail: number[][][],
    rng: () => number,
  ): ThreeWeekWeekendPlan[] {
    const weekly: WeekendCandidate[][] = [0, 1, 2].map((w) => {
      const venOpts = this.getDayPairOptions(avail[w][4], true);
      const sabOpts = this.getDayPairOptions(avail[w][5], true);
      const domOpts = this.getDayPairOptions(avail[w][6], true);

      const candidates: WeekendCandidate[] = [];
      for (const v of venOpts) {
        for (const s of sabOpts) {
          for (const d of domOpts) {
            const days = [v, s, d] as const;
            let hard = 0;
            // Avoid consecutive 1s or consecutive 2s in Ven-Sab-Dom when both work
            for (let i = 0; i < 2; i++) {
              if (days[i][0] !== null && days[i][0] === days[i + 1][0]) {
                hard++;
              }
              if (days[i][1] !== null && days[i][1] === days[i + 1][1]) {
                hard++;
              }
            }
            candidates.push({ days, hardViolations: hard, balancePenalty: 0 });
          }
        }
      }
      const minHard = Math.min(...candidates.map((c) => c.hardViolations));
      return candidates.filter((c) => c.hardViolations === minHard);
    });

    const plans: ThreeWeekWeekendPlan[] = [];
    for (const w0 of weekly[0]) {
      for (const w1 of weekly[1]) {
        for (const w2 of weekly[2]) {
          let score =
            (w0.hardViolations + w1.hardViolations + w2.hardViolations) * 10000;
          score += this.scoreWeekendVariety([w0, w1, w2], 2);
          score += rng() * 0.5;
          plans.push({ weeks: [w0, w1, w2], score });
        }
      }
    }
    plans.sort((a, b) => a.score - b.score);
    return plans;
  }

  private buildWeekdayCandidatesTwoStaff(
    weekAvail: number[][],
    rng: () => number,
  ): WeekdayCandidate[] {
    const lunOpts = this.getDayPairOptions(weekAvail[0], true);
    const marOpts = this.getDayPairOptions(weekAvail[1], false);
    const merOpts = this.getDayPairOptions(weekAvail[2], false);
    const gioOpts = this.getDayPairOptions(weekAvail[3], false);

    const list: WeekdayCandidate[] = [];
    for (const lun of lunOpts) {
      for (const mar of marOpts) {
        for (const mer of merOpts) {
          for (const gio of gioOpts) {
            const days = [lun, mar, mer, gio] as const;
            const counts = [0, 0];
            const ones = [0, 0];
            for (const pair of days) {
              if (pair[0] !== null) {
                counts[pair[0]]++;
                ones[pair[0]]++;
              }
              if (pair[1] !== null) {
                counts[pair[1]]++;
              }
            }
            let localPenalty = Math.abs(counts[0] - counts[1]) * 40;
            for (let i = 0; i < 3; i++) {
              if (days[i][0] !== null && days[i][0] === days[i + 1][0]) {
                localPenalty += 30;
              }
            }
            localPenalty += rng() * 0.1;
            list.push({
              days,
              counts,
              onesCounts: ones,
              doubleWeekdaysCount: 0,
              doubleWeekdayMask: 0,
              localPenalty,
            });
          }
        }
      }
    }
    list.sort((a, b) => a.localPenalty - b.localPenalty);
    return list;
  }

  // =========================================================================
  // 3 PERSONE (Regola principale: 12 turni a testa sulle 3 settimane)
  // =========================================================================

  private solveThreeStaff(
    avail: number[][][],
    rng: () => number,
    warnings: string[],
  ): DayPair[][] {
    const n = 3;
    const availTotals = [0, 1, 2].map((p) => {
      let count = 0;
      for (let w = 0; w < WEEKS_COUNT; w++) {
        for (let d = 0; d < DAYS_PER_WEEK; d++) {
          if (avail[w][d].includes(p)) count++;
        }
      }
      return count;
    });

    // Compute feasible target shifts (normally [12, 12, 12])
    const maxCoverageSlots = avail.reduce((acc, week) => {
      return (
        acc +
        week.reduce((wAcc, dayAvail, d) => {
          const isMandatoryDouble = d === 0 || d >= 4;
          const cap = isMandatoryDouble ? 2 : 1;
          return wAcc + Math.min(cap, dayAvail.length);
        }, 0)
      );
    }, 0);
    // Normally 24 mandatory (Lun/Ven/Sab/Dom) + 9 weekdays (Mar/Mer/Gio) + 3 extra weekday 2s = 36
    const desiredTotal = Math.min(36, maxCoverageSlots + 3);
    const targetShifts = this.distributeTargetShifts(availTotals, desiredTotal);

    const weekendPlans = this.buildBestWeekendPlansThreeStaff(avail, rng);

    let bestScore = Number.POSITIVE_INFINITY;
    let bestGrid: DayPair[][] | null = null;

    // Evaluate top weekend plans with branch-and-bound weekday search
    const topWeekendPlans = weekendPlans.slice(0, 4);
    const weekdayPools = [0, 1, 2].map((w) =>
      this.buildWeekdayCandidatesThreeStaff(avail[w], rng),
    );

    for (const weekendPlan of topWeekendPlans) {
      if (weekendPlan.score >= bestScore) break;
      const weekendCounts = this.countWeekendShifts(weekendPlan.weeks, n);
      const result = this.searchBestThreeWeekCombination(
        weekendPlan,
        weekendCounts,
        weekdayPools,
        targetShifts,
        rng,
        bestScore,
      );
      if (result && result.score < bestScore) {
        bestScore = result.score;
        bestGrid = result.grid;
      }
    }

    const finalGrid = bestGrid ?? this.fallbackEmptyGrid();
    this.collectCoverageWarnings(finalGrid, avail, n, warnings);
    this.collectThreeStaffRuleWarnings(finalGrid, targetShifts, warnings);
    return finalGrid;
  }

  private distributeTargetShifts(
    availTotals: readonly number[],
    desiredTotal: number,
  ): number[] {
    const targets = [0, 0, 0];
    let remaining = Math.min(
      desiredTotal,
      availTotals[0] + availTotals[1] + availTotals[2],
    );
    while (remaining > 0) {
      let bestIdx = -1;
      for (let p = 0; p < 3; p++) {
        if (targets[p] < availTotals[p]) {
          if (bestIdx === -1 || targets[p] < targets[bestIdx]) {
            bestIdx = p;
          }
        }
      }
      if (bestIdx === -1) break;
      targets[bestIdx]++;
      remaining--;
    }
    return targets;
  }

  private buildBestWeekendPlansThreeStaff(
    avail: number[][][],
    rng: () => number,
  ): ThreeWeekWeekendPlan[] {
    const weeklyCandidates: WeekendCandidate[][] = [0, 1, 2].map((w) => {
      const venOpts = this.getDayPairOptions(avail[w][4], true);
      const sabOpts = this.getDayPairOptions(avail[w][5], true);
      const domOpts = this.getDayPairOptions(avail[w][6], true);

      const candidates: WeekendCandidate[] = [];
      for (const v of venOpts) {
        for (const s of sabOpts) {
          for (const d of domOpts) {
            const days = [v, s, d] as const;
            const ones = [0, 0, 0];
            const total = [0, 0, 0];
            let hard = 0;

            for (let i = 0; i < 3; i++) {
              const pair = days[i];
              if (pair[0] !== null) {
                ones[pair[0]]++;
                total[pair[0]]++;
              }
              if (pair[1] !== null) {
                total[pair[1]]++;
              }
            }

            // Rule: no consecutive 1s or consecutive 2s in Ven/Sab/Dom
            for (let i = 0; i < 2; i++) {
              if (days[i][0] !== null && days[i][0] === days[i + 1][0]) {
                hard++;
              }
              if (days[i][1] !== null && days[i][1] === days[i + 1][1]) {
                hard++;
              }
            }

            // Rule: every person gets 1 prima copertura (1) on Ven/Sab/Dom
            for (let p = 0; p < 3; p++) {
              hard += Math.abs(ones[p] - 1);
            }

            let balancePenalty = 0;
            for (let p = 0; p < 3; p++) {
              balancePenalty += Math.abs(total[p] - 2);
            }

            candidates.push({ days, hardViolations: hard, balancePenalty });
          }
        }
      }

      const minHard = Math.min(...candidates.map((c) => c.hardViolations));
      const filtered = candidates.filter((c) => c.hardViolations === minHard);
      // If many fallback candidates exist, prefer best balanced ones
      filtered.sort((a, b) => a.balancePenalty - b.balancePenalty);
      return filtered.slice(0, 24);
    });

    const plans: ThreeWeekWeekendPlan[] = [];
    for (const w0 of weeklyCandidates[0]) {
      for (const w1 of weeklyCandidates[1]) {
        for (const w2 of weeklyCandidates[2]) {
          const hard =
            w0.hardViolations + w1.hardViolations + w2.hardViolations;
          const bal =
            w0.balancePenalty + w1.balancePenalty + w2.balancePenalty;
          const varietyScore = this.scoreWeekendVariety([w0, w1, w2], 3);
          const score =
            hard * 100000 + bal * 2000 + varietyScore + rng() * 0.5;
          plans.push({ weeks: [w0, w1, w2], score });
        }
      }
    }
    plans.sort((a, b) => a.score - b.score);
    return plans;
  }

  private scoreWeekendVariety(
    weeks: readonly WeekendCandidate[],
    staffCount: number,
  ): number {
    let penalty = 0;
    for (let p = 0; p < staffCount; p++) {
      for (let d = 0; d < 3; d++) {
        let countRole1 = 0;
        let countRole2 = 0;
        let countAny = 0;
        for (const w of weeks) {
          if (w.days[d][0] === p) {
            countRole1++;
            countAny++;
          } else if (w.days[d][1] === p) {
            countRole2++;
            countAny++;
          }
        }
        if (countRole1 > 1) penalty += (countRole1 - 1) * 600;
        if (countRole2 > 1) penalty += (countRole2 - 1) * 500;
        if (staffCount === 3 && countAny === 3) penalty += 250;
      }
    }
    // Discourage identical weekend tuples across consecutive or any two weeks
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        if (this.sameWeekendPattern(weeks[i], weeks[j])) {
          penalty += 800;
        }
      }
    }
    return penalty;
  }

  private sameWeekendPattern(
    a: WeekendCandidate,
    b: WeekendCandidate,
  ): boolean {
    for (let d = 0; d < 3; d++) {
      if (a.days[d][0] !== b.days[d][0] || a.days[d][1] !== b.days[d][1]) {
        return false;
      }
    }
    return true;
  }

  private countWeekendShifts(
    weeks: readonly WeekendCandidate[],
    staffCount: number,
  ): number[][] {
    return weeks.map((w) => {
      const counts = new Array<number>(staffCount).fill(0);
      for (const pair of w.days) {
        if (pair[0] !== null) counts[pair[0]]++;
        if (pair[1] !== null) counts[pair[1]]++;
      }
      return counts;
    });
  }

  private buildWeekdayCandidatesThreeStaff(
    weekAvail: number[][],
    rng: () => number,
  ): WeekdayCandidate[] {
    const lunOpts = this.getDayPairOptions(weekAvail[0], true);
    const marSingle = this.getDayPairOptions(weekAvail[1], false);
    const marDouble = this.getDayPairOptions(weekAvail[1], true);
    const merSingle = this.getDayPairOptions(weekAvail[2], false);
    const merDouble = this.getDayPairOptions(weekAvail[2], true);
    const gioSingle = this.getDayPairOptions(weekAvail[3], false);
    const gioDouble = this.getDayPairOptions(weekAvail[3], true);

    const byBucket = new Map<string, WeekdayCandidate[]>();

    // Generate for 0, 1, or 2 double weekdays on Mar/Mer/Gio (1 is strongly preferred)
    const doubleCombos: readonly [boolean, boolean, boolean][] = [
      [false, false, false], // 0 doubles (fallback)
      [true, false, false], // Mar double
      [false, true, false], // Mer double
      [false, false, true], // Gio double
      [true, true, false], // 2 doubles (fallback)
      [true, false, true],
      [false, true, true],
    ];

    for (const [dMar, dMer, dGio] of doubleCombos) {
      const marOpts = dMar ? marDouble : marSingle;
      const merOpts = dMer ? merDouble : merSingle;
      const gioOpts = dGio ? gioDouble : gioSingle;
      const doubleCount = (dMar ? 1 : 0) + (dMer ? 1 : 0) + (dGio ? 1 : 0);
      const mask = (dMar ? 1 : 0) | (dMer ? 2 : 0) | (dGio ? 4 : 0);

      for (const lun of lunOpts) {
        for (const mar of marOpts) {
          for (const mer of merOpts) {
            for (const gio of gioOpts) {
              const days = [lun, mar, mer, gio] as const;
              const counts = [0, 0, 0];
              const ones = [0, 0, 0];

              for (const pair of days) {
                if (pair[0] !== null) {
                  counts[pair[0]]++;
                  ones[pair[0]]++;
                }
                if (pair[1] !== null) {
                  counts[pair[1]]++;
                }
              }

              let localPenalty = 0;
              // Prefer consecutive 1s avoided in Mon-Thu
              for (let i = 0; i < 3; i++) {
                if (days[i][0] !== null && days[i][0] === days[i + 1][0]) {
                  localPenalty += 45;
                }
              }
              // Slight preference for balanced weekday load
              const maxC = Math.max(...counts);
              const minC = Math.min(...counts);
              localPenalty += (maxC - minC) * 15;
              localPenalty += Math.abs(doubleCount - 1) * 250;
              localPenalty += rng() * 0.5;

              const key = `${doubleCount}|${mask}|${counts.join(',')}`;
              const bucket = byBucket.get(key) ?? [];
              bucket.push({
                days,
                counts,
                onesCounts: ones,
                doubleWeekdaysCount: doubleCount,
                doubleWeekdayMask: mask,
                localPenalty,
              });
              byBucket.set(key, bucket);
            }
          }
        }
      }
    }

    // Keep diverse top candidates per (doubleCount, doubleMask, staffCountTuple)
    const pruned: WeekdayCandidate[] = [];
    for (const bucket of byBucket.values()) {
      bucket.sort((a, b) => a.localPenalty - b.localPenalty);
      const limit = bucket[0].doubleWeekdaysCount === 1 ? 4 : 2;
      pruned.push(...bucket.slice(0, limit));
    }
    pruned.sort((a, b) => a.localPenalty - b.localPenalty);
    return pruned;
  }

  private searchBestThreeWeekCombination(
    weekendPlan: ThreeWeekWeekendPlan,
    weekendCounts: number[][],
    weekdayPools: readonly WeekdayCandidate[][],
    targetShifts: readonly number[],
    rng: () => number,
    globalBestScore: number,
  ): { grid: DayPair[][]; score: number } | null {
    const desiredExtraDoubles = Math.max(
      0,
      targetShifts[0] + targetShifts[1] + targetShifts[2] - 33,
    );

    let bestScore = globalBestScore;
    let bestGrid: DayPair[][] | null = null;

    // Index week 2 candidates by doubleCount and exact (c0,c1,c2) counts for O(1) lookup
    const w2ByExactKey = new Map<string, WeekdayCandidate[]>();
    const w2ByDoubleCount = new Map<number, WeekdayCandidate[]>();
    for (const wd2 of weekdayPools[2]) {
      const exactKey = `${wd2.doubleWeekdaysCount}|${wd2.counts[0]},${wd2.counts[1]},${wd2.counts[2]}`;
      const listExact = w2ByExactKey.get(exactKey) ?? [];
      listExact.push(wd2);
      w2ByExactKey.set(exactKey, listExact);

      const listDc = w2ByDoubleCount.get(wd2.doubleWeekdaysCount) ?? [];
      listDc.push(wd2);
      w2ByDoubleCount.set(wd2.doubleWeekdaysCount, listDc);
    }

    const runSearch = (exactTargetOnly: boolean): void => {
      for (const wd0 of weekdayPools[0]) {
        const w0Total0 = weekendCounts[0][0] + wd0.counts[0];
        const w0Total1 = weekendCounts[0][1] + wd0.counts[1];
        const w0Total2 = weekendCounts[0][2] + wd0.counts[2];
        const w0Bal =
          (Math.abs(w0Total0 - 4) +
            Math.abs(w0Total1 - 4) +
            Math.abs(w0Total2 - 4)) *
            350 +
          Math.abs(wd0.doubleWeekdaysCount - 1) * 250;

        if (weekendPlan.score + w0Bal >= bestScore) continue;

        for (const wd1 of weekdayPools[1]) {
          const extraUsed01 = wd0.doubleWeekdaysCount + wd1.doubleWeekdaysCount;
          if (extraUsed01 > desiredExtraDoubles) continue;

          const w1Total0 = weekendCounts[1][0] + wd1.counts[0];
          const w1Total1 = weekendCounts[1][1] + wd1.counts[1];
          const w1Total2 = weekendCounts[1][2] + wd1.counts[2];
          const w1Bal =
            (Math.abs(w1Total0 - 4) +
              Math.abs(w1Total1 - 4) +
              Math.abs(w1Total2 - 4)) *
              350 +
            Math.abs(wd1.doubleWeekdaysCount - 1) * 250;

          if (weekendPlan.score + w0Bal + w1Bal >= bestScore) continue;

          const neededDoublesInW2 = desiredExtraDoubles - extraUsed01;
          let candidatesW2: WeekdayCandidate[] | undefined;

          if (exactTargetOnly) {
            const needC0 = targetShifts[0] - w0Total0 - w1Total0 - weekendCounts[2][0];
            const needC1 = targetShifts[1] - w0Total1 - w1Total1 - weekendCounts[2][1];
            const needC2 = targetShifts[2] - w0Total2 - w1Total2 - weekendCounts[2][2];
            if (
              needC0 < 0 ||
              needC1 < 0 ||
              needC2 < 0 ||
              needC0 > 4 ||
              needC1 > 4 ||
              needC2 > 4
            ) {
              continue;
            }
            candidatesW2 = w2ByExactKey.get(
              `${neededDoublesInW2}|${needC0},${needC1},${needC2}`,
            );
          } else {
            candidatesW2 = w2ByDoubleCount.get(neededDoublesInW2);
          }

          if (!candidatesW2 || candidatesW2.length === 0) continue;

          for (const wd2 of candidatesW2) {
            const total0 = w0Total0 + w1Total0 + weekendCounts[2][0] + wd2.counts[0];
            const total1 = w0Total1 + w1Total1 + weekendCounts[2][1] + wd2.counts[1];
            const total2 = w0Total2 + w1Total2 + weekendCounts[2][2] + wd2.counts[2];

            const targetDev =
              Math.abs(total0 - targetShifts[0]) +
              Math.abs(total1 - targetShifts[1]) +
              Math.abs(total2 - targetShifts[2]);

            const w2Bal =
              (Math.abs(weekendCounts[2][0] + wd2.counts[0] - 4) +
                Math.abs(weekendCounts[2][1] + wd2.counts[1] - 4) +
                Math.abs(weekendCounts[2][2] + wd2.counts[2] - 4)) *
                350 +
              Math.abs(wd2.doubleWeekdaysCount - 1) * 250;

            if (
              weekendPlan.score + w0Bal + w1Bal + w2Bal + targetDev * 20000 >=
              bestScore
            ) {
              continue;
            }

            const grid: DayPair[][] = [
              [...wd0.days, ...weekendPlan.weeks[0].days],
              [...wd1.days, ...weekendPlan.weeks[1].days],
              [...wd2.days, ...weekendPlan.weeks[2].days],
            ];

            let score =
              weekendPlan.score +
              this.scoreFullSchedule(grid, 3, targetShifts, false, rng);

            // Encourage distinct extra double weekdays across the 3 weeks (e.g. Mar, Mer, Gio)
            if (
              wd0.doubleWeekdayMask !== 0 &&
              wd0.doubleWeekdayMask === wd1.doubleWeekdayMask
            ) {
              score += 140;
            }
            if (
              wd1.doubleWeekdayMask !== 0 &&
              wd1.doubleWeekdayMask === wd2.doubleWeekdayMask
            ) {
              score += 140;
            }
            if (
              wd0.doubleWeekdayMask !== 0 &&
              wd0.doubleWeekdayMask === wd2.doubleWeekdayMask
            ) {
              score += 110;
            }
            score +=
              (Math.abs(wd0.doubleWeekdaysCount - 1) +
                Math.abs(wd1.doubleWeekdaysCount - 1) +
                Math.abs(wd2.doubleWeekdaysCount - 1)) *
              250;

            if (score < bestScore) {
              bestScore = score;
              bestGrid = grid;
            }
          }
        }
      }
    };

    runSearch(true);
    if (!bestGrid) {
      runSearch(false);
    }

    return bestGrid ? { grid: bestGrid, score: bestScore } : null;
  }

  private scoreFullSchedule(
    grid: DayPair[][],
    staffCount: number,
    targetShifts: readonly number[],
    isTwoStaffMode: boolean,
    rng: () => number,
  ): number {
    let penalty = 0;
    const totalShifts = new Array<number>(staffCount).fill(0);
    const totalOnes = new Array<number>(staffCount).fill(0);
    const weekShifts = Array.from({ length: WEEKS_COUNT }, () =>
      new Array<number>(staffCount).fill(0),
    );

    const flatDays: DayPair[] = [];
    for (let w = 0; w < WEEKS_COUNT; w++) {
      for (let d = 0; d < DAYS_PER_WEEK; d++) {
        const pair = grid[w][d];
        flatDays.push(pair);
        if (pair[0] !== null) {
          totalShifts[pair[0]]++;
          totalOnes[pair[0]]++;
          weekShifts[w][pair[0]]++;
        }
        if (pair[1] !== null) {
          totalShifts[pair[1]]++;
          weekShifts[w][pair[1]]++;
        }
      }
    }

    // 1. Target shift balance
    if (isTwoStaffMode) {
      const diff = Math.abs(totalShifts[0] - totalShifts[1]);
      if (diff > 1) penalty += (diff - 1) * 15000;
      const onesDiff = Math.abs(totalOnes[0] - totalOnes[1]);
      if (onesDiff > 1) penalty += (onesDiff - 1) * 400;
    } else {
      for (let p = 0; p < staffCount; p++) {
        penalty += Math.abs(totalShifts[p] - targetShifts[p]) * 20000;
        penalty += Math.abs(totalOnes[p] - 7) * 70;
      }
      for (let w = 0; w < WEEKS_COUNT; w++) {
        for (let p = 0; p < staffCount; p++) {
          penalty += Math.abs(weekShifts[w][p] - 4) * 350;
        }
      }
    }

    // 2. Weekday repetition & full-week similarity across weeks
    for (let p = 0; p < staffCount; p++) {
      for (let d = 0; d < 4; d++) {
        let countRole1 = 0;
        let countRole2 = 0;
        let countAny = 0;
        for (let w = 0; w < WEEKS_COUNT; w++) {
          if (grid[w][d][0] === p) {
            countRole1++;
            countAny++;
          } else if (grid[w][d][1] === p) {
            countRole2++;
            countAny++;
          }
        }
        if (countRole1 === 2) penalty += 90;
        if (countRole1 >= 3) penalty += 500;
        if (countRole2 === 2) penalty += 70;
        if (countRole2 >= 3) penalty += 400;
        if (countAny >= 3 && !isTwoStaffMode) penalty += 200;
      }
    }

    // Penalize identical weekday slices across weeks
    for (let w1 = 0; w1 < WEEKS_COUNT; w1++) {
      for (let w2 = w1 + 1; w2 < WEEKS_COUNT; w2++) {
        let sameDays = 0;
        for (let d = 0; d < DAYS_PER_WEEK; d++) {
          if (
            grid[w1][d][0] === grid[w2][d][0] &&
            grid[w1][d][1] === grid[w2][d][1]
          ) {
            sameDays++;
          }
        }
        if (sameDays >= 5) penalty += (sameDays - 4) * 450;
      }
    }

    // 3. Consecutive 1s (outside Ven-Sab-Dom which is already hard-checked)
    for (let t = 0; t < flatDays.length - 1; t++) {
      const pCurr = flatDays[t][0];
      const pNext = flatDays[t + 1][0];
      if (pCurr !== null && pCurr === pNext) {
        const dCurr = t % 7;
        const isWithinWeekend = dCurr === 4 || dCurr === 5;
        if (!isWithinWeekend) {
          penalty += 45;
        }
      }
      if (
        t < flatDays.length - 2 &&
        pCurr !== null &&
        pCurr === pNext &&
        pCurr === flatDays[t + 2][0]
      ) {
        penalty += 600;
      }
    }

    // 4. Consecutive working days streaks (keep healthy rest days)
    if (!isTwoStaffMode) {
      for (let p = 0; p < staffCount; p++) {
        let streak = 0;
        for (const pair of flatDays) {
          if (pair[0] === p || pair[1] === p) {
            streak++;
            if (streak === 5) penalty += 150;
            if (streak >= 6) penalty += 500;
          } else {
            streak = 0;
          }
        }
      }
    }

    return penalty + rng() * 0.5;
  }

  private fallbackEmptyGrid(): DayPair[][] {
    return Array.from({ length: WEEKS_COUNT }, () =>
      Array.from({ length: DAYS_PER_WEEK }, () => [null, null] as const),
    );
  }

  private collectCoverageWarnings(
    grid: DayPair[][],
    avail: number[][][],
    staffCount: number,
    warnings: string[],
  ): void {
    if (staffCount < 2) return;

    let missingMandatorySecond = 0;
    let missingFirst = 0;
    for (let w = 0; w < WEEKS_COUNT; w++) {
      for (let d = 0; d < DAYS_PER_WEEK; d++) {
        const isMandatoryDouble = d === 0 || d >= 4;
        if (grid[w][d][0] === null) missingFirst++;
        if (
          isMandatoryDouble &&
          grid[w][d][1] === null &&
          avail[w][d].length >= 2
        ) {
          missingMandatorySecond++;
        } else if (isMandatoryDouble && avail[w][d].length < 2) {
          missingMandatorySecond++;
        }
      }
    }
    if (missingFirst > 0) {
      warnings.push(
        `${missingFirst} giorni senza alcuna copertura per indisponibilità simultanee.`,
      );
    }
    if (missingMandatorySecond > 0) {
      warnings.push(
        `In ${missingMandatorySecond} giorni tra Lun/Ven/Sab/Dom non è stato possibile coprire la 2ª copertura.`,
      );
    }
  }

  private collectThreeStaffRuleWarnings(
    grid: DayPair[][],
    targetShifts: readonly number[],
    warnings: string[],
  ): void {
    if (
      targetShifts[0] !== 12 ||
      targetShifts[1] !== 12 ||
      targetShifts[2] !== 12
    ) {
      warnings.push(
        `A causa delle assenze inserite, i turni totali sono stati ribilanciati (${targetShifts.join(' / ')} invece di 12 ciascuno).`,
      );
    }

    let weekendRuleViolations = 0;
    for (let w = 0; w < WEEKS_COUNT; w++) {
      for (let d = 4; d < 6; d++) {
        if (
          (grid[w][d][0] !== null && grid[w][d][0] === grid[w][d + 1][0]) ||
          (grid[w][d][1] !== null && grid[w][d][1] === grid[w][d + 1][1])
        ) {
          weekendRuleViolations++;
        }
      }
    }
    if (weekendRuleViolations > 0) {
      warnings.push(
        `Le assenze di fine settimana hanno richiesto ${weekendRuleViolations} turno/i consecutivo/i di stessa copertura tra Ven/Sab/Dom.`,
      );
    }
  }
}
