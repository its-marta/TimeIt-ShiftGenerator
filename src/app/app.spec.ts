import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { PngExportService } from './services/png-export.service';

describe('App', () => {
  let pngSpy: { downloadSchedulePng: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    pngSpy = {
      downloadSchedulePng: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: PngExportService, useValue: pngSpy }],
    }).compileComponents();
  });

  it('starts with 1 staff member (Nome1) and allows adding up to max 3 and removing back to 1', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h1')?.textContent).toContain('TimeIt');
    expect(el.querySelectorAll('.staff-card')).toHaveLength(1);
    const firstInput = el.querySelector('.staff-name-input') as HTMLInputElement;
    expect(firstInput.value).toBe('Nome1');

    const addBtn = el.querySelector('.add-staff-btn') as HTMLButtonElement;
    addBtn.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.staff-card')).toHaveLength(2);

    (el.querySelector('.add-staff-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.staff-card')).toHaveLength(3);
    expect(el.querySelector('.add-staff-btn')).toBeNull();

    // Remove Nome2
    const removeBtns = el.querySelectorAll('.remove-staff-btn');
    expect(removeBtns).toHaveLength(3);
    (removeBtns[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.staff-card')).toHaveLength(2);
    expect(el.querySelector('.add-staff-btn')).not.toBeNull();
  });

  it('generates 3 weekly tables, tracks manual edits + save counter, resets on regenerate, and triggers PNG download', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    // Set Data Inizio to 2026-12-09 (aligns to Monday 2026-12-07)
    const dateInput = el.querySelector('#start-date') as HTMLInputElement;
    dateInput.value = '2026-12-09';
    dateInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(el.querySelector('.period-badge')?.textContent).toContain('Lun 07/12');
    expect(el.querySelector('.period-badge')?.textContent).toContain('Dom 27/12');

    // Add to 3 staff
    (el.querySelector('.add-staff-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('.add-staff-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    // Click Genera Orario
    (el.querySelector('.btn-generate') as HTMLButtonElement).click();
    fixture.detectChanges();

    const weekTables = el.querySelectorAll('.excel-table');
    expect(weekTables).toHaveLength(3);
    expect(el.querySelector('.modified-badge')).toBeNull();

    // Open editor on first day column and change role manually
    const firstCell = el.querySelector('.shift-cell') as HTMLElement;
    firstCell.click();
    fixture.detectChanges();

    const clearBtn = el.querySelector('.clear-day-btn') as HTMLButtonElement;
    expect(clearBtn).toBeTruthy();
    clearBtn.click();
    fixture.detectChanges();

    const saveBtn = el.querySelector('.btn-save') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    saveBtn.click();
    fixture.detectChanges();

    expect(el.querySelector('.modified-badge')?.textContent).toContain(
      'Modificato: 1 volta',
    );
    expect(el.querySelector('.canvas-modified-note')?.textContent).toContain(
      'Modificato: 1 volta',
    );

    // Download PNG with modificatoCount = 1
    const downloadBtn = el.querySelector('.btn-download') as HTMLButtonElement;
    expect(downloadBtn.disabled).toBe(false);
    downloadBtn.click();
    expect(pngSpy.downloadSchedulePng).toHaveBeenCalledTimes(1);
    expect(pngSpy.downloadSchedulePng.mock.calls[0][2]).toBe(1);

    // Regenerating resets modification counter back to 0
    (el.querySelector('.btn-generate') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.modified-badge')).toBeNull();
  });

  it('opens unavailability popup on double-click and blocks dates already taken by another person', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const dateInput = el.querySelector('#start-date') as HTMLInputElement;
    dateInput.value = '2026-12-07';
    dateInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    // Add second person
    (el.querySelector('.add-staff-btn') as HTMLButtonElement).click();
    fixture.detectChanges();

    // Double-click Nome1 card
    const cards = el.querySelectorAll('.staff-card');
    cards[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();

    expect(el.querySelector('.modal-card')).toBeTruthy();
    // Select first day chip (2026-12-07) for Nome1 and save
    const dayChips = el.querySelectorAll('.day-chip');
    (dayChips[0] as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelector('.btn-primary') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.querySelector('.modal-card')).toBeNull();

    // Double-click Nome2 card and attempt to pick the same date (2026-12-07)
    const cardsAfter = el.querySelectorAll('.staff-card');
    cardsAfter[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    fixture.detectChanges();

    const dayChips2 = el.querySelectorAll('.day-chip');
    (dayChips2[0] as HTMLButtonElement).click();
    fixture.detectChanges();

    const alert = el.querySelector('.conflict-alert');
    expect(alert?.textContent).toContain('Questa data è già presa da Nome1');
  });
});
