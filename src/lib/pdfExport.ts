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
  const rangeText = report.endDate && report.endDate !== report.date ? `${report.date} to ${report.endDate}` : report.date;
  doc.text(`Report Period: ${rangeText}   |   Prepared By: ${preparedBy}   |   Generated: ${new Date().toLocaleString()}`, 40, y);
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
  doc.text('Agreed', 435, y);
  doc.text('Paid', 500, y);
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
      doc.text(j.status.slice(0, 16), 355, y);
      doc.text(`${(j.agreed_price_rwf || 0).toLocaleString()}`, 435, y);
      doc.text(`${(j.amount_paid_rwf || 0).toLocaleString()}`, 500, y);
      y += 15;
    }
  }

  let sectionNum = 2;

  // Section 2: Studio Transactions (Studio Report)
  if (report.department === 'studio' && report.studioTransactions) {
    y += 12;
    ensureSpace(64);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`${sectionNum}. Studio Photography & Shoot Transactions (${report.studioTransactions.length})`, 40, y);
    sectionNum += 1;
    y += 16;

    doc.setFontSize(8);
    doc.text('Ref', 40, y);
    doc.text('Photographer', 105, y);
    doc.text('Customer / Service', 195, y);
    doc.text('Photos', 345, y);
    doc.text('Method', 390, y);
    doc.text('Paid RWF', 445, y);
    doc.text('Bal RWF', 505, y);
    y += 8;
    doc.line(40, y, 555, y);
    y += 14;

    doc.setFont('helvetica', 'normal');
    if (report.studioTransactions.length === 0) {
      doc.text('No studio transactions logged for this period.', 40, y);
      y += 16;
    } else {
      for (const tx of report.studioTransactions) {
        ensureSpace(22);
        const flag = tx.is_reversed === 1 || tx.status === 'reversed' ? ' [REV]' : '';
        doc.text(tx.tx_ref.slice(0, 14), 40, y);
        doc.text((tx.photographer_name || 'Staff').slice(0, 16), 105, y);
        doc.text(`${tx.client_name} - ${tx.service_type}${flag}`.slice(0, 28), 195, y);
        doc.text(`${tx.photos_delivered}/${tx.photos_captured}`, 345, y);
        doc.text(tx.payment_method.toUpperCase().slice(0, 8), 390, y);
        doc.text(`${tx.amount_paid_rwf.toLocaleString()}`, 445, y);
        doc.text(`${tx.balance_rwf.toLocaleString()}`, 505, y);
        y += 14;
      }
    }

    if (report.studioSummary) {
      ensureSpace(32);
      y += 4;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.text(
        `Studio Active Totals — Agreed: ${report.studioSummary.agreedRevenueRwf.toLocaleString()} RWF  |  Paid: ${report.studioSummary.receivedRwf.toLocaleString()} RWF  |  Balance: ${report.studioSummary.balanceRwf.toLocaleString()} RWF  |  Photos Captured/Delivered: ${report.studioSummary.photosCaptured}/${report.studioSummary.photosDelivered}`,
        40,
        y
      );
      y += 14;
    }
  }

  // Section 3: Field Work Entries (Photographers & Graphic Designers)
  y += 12;
  ensureSpace(64);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`${sectionNum}. Field Work Reports (${report.fieldEntries.length})`, 40, y);
  sectionNum += 1;
  y += 16;

  doc.setFontSize(8);
  doc.text('Ref', 40, y);
  doc.text('Staff Member', 105, y);
  doc.text('Location / Event', 195, y);
  doc.text('Duration', 345, y);
  doc.text('Status', 405, y);
  doc.text('Output', 485, y);
  y += 8;
  doc.line(40, y, 555, y);
  y += 14;

  doc.setFont('helvetica', 'normal');
  if (report.fieldEntries.length === 0) {
    doc.text('No field work entries logged for this period.', 40, y);
    y += 16;
  } else {
    for (const f of report.fieldEntries) {
      ensureSpace(36);
      const durText = f.duration_minutes ? `${Math.floor(f.duration_minutes / 60)}h ${f.duration_minutes % 60}m` : '—';
      const outputText =
        f.department === 'design'
          ? (f.quantity_spec || f.work_type || 'Design task').slice(0, 14)
          : `${f.images_captured}P / ${f.videos_captured}V`;
      doc.text((f.report_ref || f.id.slice(0, 10)).slice(0, 14), 40, y);
      doc.text(`${f.worker_name} (${f.department || 'studio'})`.slice(0, 18), 105, y);
      doc.text(`${f.location} · ${f.client_or_event}`.slice(0, 28), 195, y);
      doc.text(durText, 345, y);
      doc.text((f.field_status || f.status).slice(0, 15), 405, y);
      doc.text(outputText, 485, y);
      y += 13;
      const expText = f.comments_experience || f.notes;
      if (expText) {
        const expLines = doc.splitTextToSize(`Comments & Field Experience: ${expText}`, 495);
        ensureSpace(expLines.length * 10 + 4);
        doc.setFontSize(7.5);
        doc.text(expLines, 50, y);
        y += expLines.length * 10 + 4;
        doc.setFontSize(8);
      }
    }
  }

  // Financial Reconciliation
  y += 14;
  ensureSpace(165);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`${sectionNum}. Financial Summary & Reconciliation (RWF)`, 40, y);
  sectionNum += 1;
  y += 16;

  const grossTotal = money.cashRwf + money.momoRwf + money.airtelRwf + money.bankRwf;
  const netTotal = grossTotal - money.expensesRwf;
  const verifiedTotal = (report.verifiedPayments || []).reduce((acc, p) => acc + Number(p.total || 0), 0);
  const studioPaid = report.department === 'studio' ? (report.studioSummary?.receivedRwf || 0) : 0;
  const expectedIntake = verifiedTotal + studioPaid;
  const variance = grossTotal - expectedIntake;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const rows: Array<[string, string]> = [
    ['Cash Received at Desk', `${money.cashRwf.toLocaleString()} RWF`],
    ['MTN MoMo Received', `${money.momoRwf.toLocaleString()} RWF`],
    ['Airtel Money Received', `${money.airtelRwf.toLocaleString()} RWF`],
    ['Bank Transfers', `${money.bankRwf.toLocaleString()} RWF`],
    ['Gross Daily Intake', `${grossTotal.toLocaleString()} RWF`],
    ['System Tracked Intake (Verified + Studio)', `${expectedIntake.toLocaleString()} RWF`],
    ['Reconciliation Variance', `${variance >= 0 ? '+' : ''}${variance.toLocaleString()} RWF`],
    ['Expenses / Petty Cash', `- ${money.expensesRwf.toLocaleString()} RWF`],
  ];
  for (const [label, val] of rows) {
    doc.text(label, 40, y);
    doc.text(val, 290, y);
    y += 15;
  }

  doc.line(40, y - 4, 390, y - 4);
  doc.setFont('helvetica', 'bold');
  doc.text('NET DAILY BALANCE FOR ACCOUNTANT', 40, y + 8);
  doc.text(`${netTotal.toLocaleString()} RWF`, 290, y + 8);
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
    y += splitNotes.length * 12 + 10;
  }

  if (report.correctionLogs && report.correctionLogs.length > 0) {
    ensureSpace(45);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`Manager Historical Correction Log (${report.correctionLogs.length})`, 40, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    for (const c of report.correctionLogs) {
      ensureSpace(24);
      const actor = c.authorized_by_name || c.requested_by_name || 'System Manager';
      const line = `${new Date(c.created_at).toLocaleString()} · ${actor} (${c.target_type}): ${c.reason}`;
      const wrapped = doc.splitTextToSize(line, 510);
      doc.text(wrapped, 40, y);
      y += wrapped.length * 10 + 4;
    }
  }

  doc.save(`${companyName.replace(/\s+/g, '_')}_${report.department}_report_${report.date}.pdf`);
}
