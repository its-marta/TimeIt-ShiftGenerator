import { Injectable } from '@angular/core';
import {
  GeneratedSchedule,
  StaffMember,
  TIME_SLOTS,
  formatModificatoText,
  getStaffColumnLabel,
} from '../models/schedule.models';

@Injectable({ providedIn: 'root' })
export class PngExportService {
  renderScheduleCanvas(
    schedule: GeneratedSchedule,
    staff: readonly StaffMember[],
    modificatoCount: number,
  ): HTMLCanvasElement {
    const scale = 2;
    const outerPadX = 24;
    const outerPadTop = 22;
    const outerPadBottom = 24;
    const legendHeight = 46;
    const weekGap = 28;

    const timeColWidth = 116;
    const subColWidth =
      staff.length === 1 ? 96 : staff.length === 2 ? 54 : 42;
    const dayWidth = subColWidth * staff.length;
    const tableWidth = timeColWidth + dayWidth * 7;

    const dayHeaderHeight = 28;
    const staffHeaderHeight = 24;
    const slotRowHeight = 24;
    const footerRowHeight = 24;
    const weekTableHeight =
      dayHeaderHeight +
      staffHeaderHeight +
      TIME_SLOTS.length * slotRowHeight +
      footerRowHeight;

    const modifiedNoteSpace = modificatoCount > 0 ? 24 : 0;
    const totalWidth = outerPadX * 2 + tableWidth;
    const totalHeight =
      outerPadTop +
      legendHeight +
      schedule.weeks.length * weekTableHeight +
      (schedule.weeks.length - 1) * weekGap +
      modifiedNoteSpace +
      outerPadBottom;

    const canvas = document.createElement('canvas');
    canvas.width = totalWidth * scale;
    canvas.height = totalHeight * scale;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossibile inizializzare il contesto canvas 2D.');
    }

    ctx.scale(scale, scale);

    // Dark spreadsheet background + subtle Excel gridlines
    ctx.fillStyle = '#060606';
    ctx.fillRect(0, 0, totalWidth, totalHeight);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= totalWidth; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, totalHeight);
      ctx.stroke();
    }
    for (let y = 0; y <= totalHeight; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(totalWidth, y + 0.5);
      ctx.stroke();
    }

    // Compact legend header
    this.drawLegendHeader(
      ctx,
      outerPadX,
      outerPadTop,
      tableWidth,
      schedule,
      staff,
    );

    // 3 weekly tables
    let currentY = outerPadTop + legendHeight;
    for (const week of schedule.weeks) {
      this.drawWeekTable(
        ctx,
        outerPadX,
        currentY,
        timeColWidth,
        subColWidth,
        dayHeaderHeight,
        staffHeaderHeight,
        slotRowHeight,
        footerRowHeight,
        week,
        staff,
      );
      currentY += weekTableHeight + weekGap;
    }

    // Optional small "Modificato: N volte" note
    if (modificatoCount > 0) {
      ctx.fillStyle = '#9ca3af';
      ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        formatModificatoText(modificatoCount),
        outerPadX + tableWidth,
        totalHeight - outerPadBottom / 2 - 2,
      );
    }

    return canvas;
  }

  downloadSchedulePng(
    schedule: GeneratedSchedule,
    staff: readonly StaffMember[],
    modificatoCount: number,
  ): void {
    const canvas = this.renderScheduleCanvas(schedule, staff, modificatoCount);
    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `turni-${schedule.alignedStartIso}_${schedule.alignedEndIso}m${modificatoCount}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  private drawLegendHeader(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    schedule: GeneratedSchedule,
    staff: readonly StaffMember[],
  ): void {
    ctx.fillStyle = '#101216';
    ctx.strokeStyle = '#2e333d';
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, width, 34);
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, 33);

    const periodText = `Turni: ${schedule.weeks[0].rangeLabel.split('-')[0]} – ${schedule.weeks[2].rangeLabel.split('-')[1]}`;
    ctx.fillStyle = '#f4f4f5';
    ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(periodText, x + 12, y + 17);

    // Draw staff color swatches + full names from right-aligned or flow layout
    let cursorX = x + 190;
    for (const member of staff) {
      const label = member.name.trim() || 'Operatore';
      ctx.fillStyle = member.color;
      ctx.fillRect(cursorX, y + 10, 14, 14);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.strokeRect(cursorX + 0.5, y + 10.5, 13, 13);

      ctx.fillStyle = '#e4e4e7';
      ctx.font = '600 12px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(label, cursorX + 20, y + 17);
      cursorX += 36 + ctx.measureText(label).width;
    }
  }

  private drawWeekTable(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    timeColWidth: number,
    subColWidth: number,
    dayHeaderHeight: number,
    staffHeaderHeight: number,
    slotRowHeight: number,
    footerRowHeight: number,
    week: GeneratedSchedule['weeks'][number],
    staff: readonly StaffMember[],
  ): void {
    const dayWidth = subColWidth * staff.length;
    const tableWidth = timeColWidth + dayWidth * 7;
    const bodyHeight = TIME_SLOTS.length * slotRowHeight;
    const boxedHeight = dayHeaderHeight + staffHeaderHeight + bodyHeight;

    // Solid black background for boxed table
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, tableWidth, boxedHeight);

    const rowStaffY = y + dayHeaderHeight;
    const rowBodyY = rowStaffY + staffHeaderHeight;
    const rowFooterY = rowBodyY + bodyHeight;

    // Top-left range cell & ORARIO label
    ctx.fillStyle = '#f4f4f5';
    ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(week.rangeLabel, x + 8, y + dayHeaderHeight / 2);
    ctx.fillText('ORARIO', x + 8, rowStaffY + staffHeaderHeight / 2);

    // Draw day headers, staff subheaders, colored shift slots, and footer 1/2
    for (let d = 0; d < week.days.length; d++) {
      const day = week.days[d];
      const dayX = x + timeColWidth + d * dayWidth;

      ctx.fillStyle = '#f4f4f5';
      ctx.font = '700 12.5px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(day.headerLabel, dayX + dayWidth / 2, y + dayHeaderHeight / 2);

      for (let sIdx = 0; sIdx < staff.length; sIdx++) {
        const member = staff[sIdx];
        const colX = dayX + sIdx * subColWidth;
        const role = day.assignments[member.id] ?? null;

        // Staff sub-column header
        ctx.fillStyle = '#e4e4e7';
        ctx.font = '500 11px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          getStaffColumnLabel(member, staff),
          colX + subColWidth / 2,
          rowStaffY + staffHeaderHeight / 2,
        );

        // Shift slots
        for (let r = 0; r < TIME_SLOTS.length; r++) {
          const slot = TIME_SLOTS[r];
          const slotY = rowBodyY + r * slotRowHeight;
          const active =
            role !== null && (!slot.isExtendedOnly || day.isExtendedDay);

          if (active) {
            ctx.fillStyle = member.color;
            ctx.fillRect(colX, slotY, subColWidth, slotRowHeight);
          }

          // Subtle internal horizontal/vertical cell lines
          ctx.strokeStyle = active
            ? 'rgba(0, 0, 0, 0.25)'
            : 'rgba(60, 60, 60, 0.55)';
          ctx.lineWidth = 1;
          ctx.strokeRect(colX + 0.5, slotY + 0.5, subColWidth - 1, slotRowHeight - 1);
        }

        // Footer role number (1 / 2)
        if (role !== null) {
          ctx.fillStyle = '#f4f4f5';
          ctx.font = '600 12px "Segoe UI", Arial, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            String(role),
            colX + subColWidth / 2,
            rowFooterY + footerRowHeight / 2,
          );
        }
      }
    }

    // Time slot labels
    ctx.fillStyle = '#f4f4f5';
    ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < TIME_SLOTS.length; r++) {
      const slotY = rowBodyY + r * slotRowHeight;
      ctx.fillText(TIME_SLOTS[r].label, x + 8, slotY + slotRowHeight / 2);

      // Subtle row line on time column
      ctx.strokeStyle = 'rgba(60, 60, 60, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, slotY + slotRowHeight + 0.5);
      ctx.lineTo(x + timeColWidth, slotY + slotRowHeight + 0.5);
      ctx.stroke();
    }

    // Crisp bright borders matching Excel dark template
    ctx.strokeStyle = '#e5e5e5';
    ctx.lineWidth = 1.5;

    // Horizontal white borders: top of day headers (from day 0..6), bottom of day headers, bottom of staff headers, bottom of body
    ctx.beginPath();
    ctx.moveTo(x + timeColWidth, y + 0.75);
    ctx.lineTo(x + tableWidth, y + 0.75);

    ctx.moveTo(x + timeColWidth, rowStaffY + 0.5);
    ctx.lineTo(x + tableWidth, rowStaffY + 0.5);

    ctx.moveTo(x, rowBodyY + 0.5);
    ctx.lineTo(x + tableWidth, rowBodyY + 0.5);

    ctx.moveTo(x, rowFooterY + 0.5);
    ctx.lineTo(x + tableWidth, rowFooterY + 0.5);
    ctx.stroke();

    // Vertical white borders separating ORARIO column and every day block
    ctx.beginPath();
    ctx.moveTo(x + timeColWidth + 0.5, y);
    ctx.lineTo(x + timeColWidth + 0.5, rowFooterY + 1);
    for (let d = 0; d < 7; d++) {
      const rightX = x + timeColWidth + (d + 1) * dayWidth + 0.5;
      ctx.moveTo(rightX, y);
      ctx.lineTo(rightX, rowFooterY + 1);
    }
    ctx.stroke();
  }
}
