import { TestBed } from '@angular/core/testing';
import { DateUtilsService } from './date-utils.service';

describe('DateUtilsService', () => {
  let service: DateUtilsService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(DateUtilsService);
  });

  it('aligns any date in the week to Monday', () => {
    expect(service.alignToMonday('2026-12-07')).toBe('2026-12-07'); // Mon
    expect(service.alignToMonday('2026-12-09')).toBe('2026-12-07'); // Wed
    expect(service.alignToMonday('2026-12-13')).toBe('2026-12-07'); // Sun
  });

  it('builds a 3-week Mon-Sun skeleton matching screenshot header formats', () => {
    const skeleton = service.buildThreeWeekSkeleton('2026-12-09');
    expect(skeleton.alignedStartIso).toBe('2026-12-07');
    expect(skeleton.alignedEndIso).toBe('2026-12-27');
    expect(skeleton.weeks).toHaveLength(3);

    expect(skeleton.weeks[0].rangeLabel).toBe('07/12-13/12');
    expect(skeleton.weeks[1].rangeLabel).toBe('14/12-20/12');
    expect(skeleton.weeks[2].rangeLabel).toBe('21/12-27/12');

    expect(skeleton.weeks[0].days[0].headerLabel).toBe('Lun 07/12');
    expect(skeleton.weeks[0].days[0].isExtendedDay).toBe(false);
    expect(skeleton.weeks[0].days[4].headerLabel).toBe('Ven 11/12');
    expect(skeleton.weeks[0].days[4].isExtendedDay).toBe(true);
    expect(skeleton.weeks[0].days[6].headerLabel).toBe('Dom 13/12');
    expect(skeleton.weeks[0].days[6].isExtendedDay).toBe(true);
  });
});
