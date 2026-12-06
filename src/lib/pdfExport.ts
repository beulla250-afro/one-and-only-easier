import { jsPDF } from 'jspdf';
import type { DailyReportPayload } from '../types';

export function exportDailyReportPdf(
  companyName: string,
  preparedBy: string,
  report: DailyReportPayload,
  money: {
    cashRwf: number;
    momoRwf: number;
    airtelRwf: number;
    bankRwf: number;
    expensesRwf: number;
    notes: string;
  }
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const deptLabel = report.department === 'studio' ? 'STUDIO PHOTOGRAPHY & FIELD' : 'GRAPHIC DESIGN & PRINTING';
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > 780) {
      doc.addPage();
      y = 48;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(companyName.toUpperCase(), 40, y);
  y += 20;

  doc.setFontSize(11);
  doc.text(`DAILY ${deptLabel} REPORT`, 40, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Report Date: ${report.date}   |   Prepared By: ${preparedBy}   |   Generated: ${new Date().toLocaleString()}`, 40, y);
  y += 14;
  doc.line(40, y, 555, y);
  y += 22;

  // Section 1: Automatic Job Card Activities
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`1. Job Card Activities (${report.jobs.length})`, 40, y);
  y += 16;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Job #', 40, y);
  doc.text('Client', 100, y);
  doc.text('Job / Spec', 195, y);
  doc.text('Status', 355, y);
  doc.text('Agreed', 425, y);
  doc.text('Paid', 495, y);
  y += 8;
  doc.line(40, y, 555, y);
  y += 14;

  doc.setFont('helvetica', 'normal');
  if (report.jobs.length === 0) {
    doc.text('No job cards recorded for this date.', 40, y);
    y += 16;
  } else {
    for (const j of report.jobs) {
      ensureSpace(24);
      const specText =
        j.card_type === 'photography'
          ? `${j.job_title} (${j.photo_count ?? 0} photos)`
          : `${j.job_title}${j.size_spec ? ` · ${j.size_spec}` : ''}`;
      doc.text(j.job_number, 40, y);
      doc.text(j.client_name.slice(0, 18), 100, y);
      doc.text(specText.slice(0, 32), 195, y);
      doc.text(j.status, 355, y);
      doc.text(`${(j.agreed_price_rwf || 0).toLocaleString()}`, 425, y);
      doc.text(`${(j.amount_paid_rwf || 0).toLocaleString()}`, 495, y);
      y += 15;
    }
  }

  // Section 2: Field Work Entries (Studio Report)
  if (report.department === 'studio') {
    y += 12;
    ensureSpace(60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`2. Field Photography & Video Entries (${report.fieldEntries.length})`, 40, y);
    y += 16;

    doc.setFontSize(8.5);
    doc.text('Worker', 40, y);
    doc.text('Location', 150, y);
    doc.text('Event / Client', 280, y);
    doc.text('Photos', 430, y);
    doc.text('Videos', 485, y);
    y += 8;
    doc.line(40, y, 555, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    if (report.fieldEntries.length === 0) {
      doc.text('No field work entries logged for this date.', 40, y);
      y += 16;
    } else {
      for (const f of report.fieldEntries) {
        ensureSpace(20);
        doc.text(f.worker_name.slice(0, 20), 40, y);
        doc.text(f.location.slice(0, 24), 150, y);
        doc.text(f.client_or_event.slice(0, 26), 280, y);
        doc.text(String(f.images_captured), 430, y);
        doc.text(String(f.videos_captured), 485, y);
        y += 15;
      }
    }
  }

  // Section 3: Financial Reconciliation (Entered by Reception for Accountant)
  y += 16;
  ensureSpace(140);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`${report.department === 'studio' ? '3' : '2'}. Financial Summary (RWF)`, 40, y);
  y += 16;

  const grossTotal = money.cashRwf + money.momoRwf + money.airtelRwf + money.bankRwf;
  const netTotal = grossTotal - money.expensesRwf;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const rows: Array<[string, string]> = [
    ['Cash Received at Desk', `${money.cashRwf.toLocaleString()} RWF`],
    ['MTN MoMo Received', `${money.momoRwf.toLocaleString()} RWF`],
    ['Airtel Money Received', `${money.airtelRwf.toLocaleString()} RWF`],
    ['Bank Transfers', `${money.bankRwf.toLocaleString()} RWF`],
    ['Gross Daily Intake', `${grossTotal.toLocaleString()} RWF`],
    ['Expenses / Petty Cash', `- ${money.expensesRwf.toLocaleString()} RWF`],
  ];
  for (const [label, val] of rows) {
    doc.text(label, 40, y);
    doc.text(val, 260, y);
    y += 16;
  }

  doc.line(40, y - 4, 360, y - 4);
  doc.setFont('helvetica', 'bold');
  doc.text('NET DAILY BALANCE FOR ACCOUNTANT', 40, y + 8);
  doc.text(`${netTotal.toLocaleString()} RWF`, 260, y + 8);
  y += 28;

  if (money.notes.trim()) {
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('Reception Notes:', 40, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    const splitNotes = doc.splitTextToSize(money.notes.trim(), 500);
    doc.text(splitNotes, 40, y);
  }

  doc.save(`${companyName.replace(/\s+/g, '_')}_${report.department}_report_${report.date}.pdf`);
}
