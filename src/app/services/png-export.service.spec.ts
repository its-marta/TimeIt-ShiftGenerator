import { TestBed } from '@angular/core/testing';
import { GeneratedSchedule, StaffMember } from '../models/schedule.models';
import { PngExportService } from './png-export.service';
import { ShiftSolverService } from './shift-solver.service';

describe('PngExportService', () => {
  it('renders high-DPI canvas with legend and conditional Modificato note', () => {
    const drawnTexts: string[] = [];
    const mockCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      scale: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      fillText: vi.fn((text: string) => {
        drawnTexts.push(text);
      }),
      measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
    } as unknown as CanvasRenderingContext2D;

    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx);

    TestBed.configureTestingModule({});
    const solver = TestBed.inject(ShiftSolverService);
    const pngService = TestBed.inject(PngExportService);

    const staff: StaffMember[] = [
      { id: 's1', name: 'Ma', color: '#00FFFF', unavailableDates: [] },
      { id: 's2', name: 'Pi', color: '#00FF00', unavailableDates: [] },
      { id: 's3', name: 'Ant', color: '#9933FF', unavailableDates: [] },
    ];
    const schedule: GeneratedSchedule = solver.generateSchedule(
      '2026-12-07',
      staff,
      () => 0,
    );

    const canvasModified = pngService.renderScheduleCanvas(schedule, staff, 2);
    expect(canvasModified.width).toBeGreaterThan(1500);
    expect(canvasModified.height).toBeGreaterThan(1200);
    expect(drawnTexts).toContain('Modificato: 2 volte');
    expect(drawnTexts).toContain('Ma');
    expect(drawnTexts).toContain('Pi');
    expect(drawnTexts).toContain('Ant');
    expect(drawnTexts).toContain('Lun 07/12');

    drawnTexts.length = 0;
    pngService.renderScheduleCanvas(schedule, staff, 0);
    expect(drawnTexts.some((t) => t.startsWith('Modificato:'))).toBe(false);

    // Filename m<count>
    const createdLinks: HTMLAnchorElement[] = [];
    const origCreateElement = document.createElement.bind(document);
    const createSpy = vi
      .spyOn(document, 'createElement')
      .mockImplementation((tagName: string) => {
        const el = origCreateElement(tagName);
        if (tagName === 'a') {
          vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => { });
          createdLinks.push(el as HTMLAnchorElement);
        }
        return el;
      });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,stub',
    );

    pngService.downloadSchedulePng(schedule, staff, 2);
    expect(createdLinks[0].download).toBe('turni-2026-12-07_2026-12-27m2.png');

    pngService.downloadSchedulePng(schedule, staff, 0);
    expect(createdLinks[1].download).toBe('turni-2026-12-07_2026-12-27m0.png');

    createSpy.mockRestore();
    getContextSpy.mockRestore();
  });
});
