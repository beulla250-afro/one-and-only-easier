import React, { useEffect, useState } from 'react';
import { Download, Save } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { exportDailyReportPdf } from '../lib/pdfExport';
import type { CompanyInfo, DailyReportPayload, SavedDailyReport, UserProfile } from '../types';

interface ReportsPanelProps {
  user: UserProfile;
  company: CompanyInfo | null;
  darkMode?: boolean;
  accent?: 'plum' | 'teal';
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({
  user,
  company,
  darkMode = false,
  accent = 'plum',
}) => {
  const accentBgCls = accent === 'teal' ? 'bg-[#2EA5AF] text-[#081214] hover:bg-[#3cb9c4]' : 'bg-[#C7A6C7] text-[#0B0A0E] hover:bg-[#d8bdd8]';
  const accentActiveTab = accent === 'teal' ? 'bg-[#2EA5AF] text-[#081214]' : 'bg-[#C7A6C7] text-[#0B0A0E]';
  const [department, setDepartment] = useState<'studio' | 'design'>('studio');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState<DailyReportPayload | null>(null);
  const [history, setHistory] = useState<SavedDailyReport[]>([]);
  const [cashRwf, setCashRwf] = useState('0');
  const [momoRwf, setMomoRwf] = useState('0');
  const [airtelRwf, setAirtelRwf] = useState('0');
  const [bankRwf, setBankRwf] = useState('0');
  const [expensesRwf, setExpensesRwf] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadReport = async () => {
    const [repRes, histRes] = await Promise.all([
      apiRequest<DailyReportPayload>(`/api/reports?date=${date}&department=${department}`),
      apiRequest<{ reports: SavedDailyReport[] }>('/api/reports/history'),
    ]);
    setReport(repRes);
    setHistory(histRes.reports);

    if (repRes.savedReport) {
      setCashRwf(String(repRes.savedReport.cash_rwf));
      setMomoRwf(String(repRes.savedReport.momo_rwf));
      setAirtelRwf(String(repRes.savedReport.airtel_rwf));
      setBankRwf(String(repRes.savedReport.bank_rwf));
      setExpensesRwf(String(repRes.savedReport.expenses_rwf));
      setNotes(repRes.savedReport.notes || '');
    } else {
      const findProv = (p: string) =>
        repRes.verifiedPayments.find((v) => v.provider === p)?.total || 0;
      setCashRwf(String(findProv('cash')));
      setMomoRwf(String(findProv('momo')));
      setAirtelRwf(String(findProv('airtel')));
      setBankRwf(String(findProv('bank')));
      setExpensesRwf('0');
      setNotes('');
    }
  };

  useEffect(() => {
    loadReport().catch(() => {});
  }, [date, department]);

  const handleSave = async (markPdfExported: boolean) => {
    if (!report) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest('/api/reports', {
        method: 'PUT',
        body: JSON.stringify({
          reportDate: date,
          department,
          cashRwf: Number(cashRwf || 0),
          momoRwf: Number(momoRwf || 0),
          airtelRwf: Number(airtelRwf || 0),
          bankRwf: Number(bankRwf || 0),
          expensesRwf: Number(expensesRwf || 0),
          notes,
          markPdfExported,
          activitiesSummary: report.jobs.map((j) => j.job_number),
        }),
      });
      if (markPdfExported) {
        exportDailyReportPdf(company?.name || 'ONE AND ONLY DESIGNERS GROUP LTD', user.name, report, {
          cashRwf: Number(cashRwf || 0),
          momoRwf: Number(momoRwf || 0),
          airtelRwf: Number(airtelRwf || 0),
          bankRwf: Number(bankRwf || 0),
          expensesRwf: Number(expensesRwf || 0),
          notes,
        });
        setFeedback('PDF exported for flash disk and report sent to System Manager.');
      } else {
        setFeedback('Daily report saved and submitted to System Manager.');
      }
      await loadReport();
    } finally {
      setSaving(false);
    }
  };

  const gross =
    Number(cashRwf || 0) + Number(momoRwf || 0) + Number(airtelRwf || 0) + Number(bankRwf || 0);
  const net = gross - Number(expensesRwf || 0);

  const cardClass = darkMode
    ? 'rounded-2xl border border-white/10 bg-[#141219] p-5 text-stone-100'
    : 'rounded-xl border border-stone-200 bg-white p-5 text-[#111315]';

  const inputClass = darkMode
    ? 'mt-1 w-full rounded-lg border border-white/15 bg-[#0E0D12] px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-[#C7A6C7] focus:outline-none'
    : 'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-[#111315] focus:border-blue-700 focus:outline-none';

  return (
    <div className="space-y-6">
      <section className={cardClass}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-current/10 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Daily Studio & Design Reports</h2>
            <p className={`text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
              Activities fill automatically from job cards and field entries. Enter money below and export PDF for the accountant.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className={`flex rounded-lg p-1 ${darkMode ? 'bg-[#0E0D12]' : 'bg-stone-100'}`}>
              <button
                type="button"
                onClick={() => setDepartment('studio')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  department === 'studio'
                    ? darkMode
                      ? accentActiveTab
                      : 'bg-white text-[#111315] shadow-sm'
                    : darkMode
                    ? 'text-stone-400'
                    : 'text-stone-600'
                }`}
              >
                Studio Report
              </button>
              <button
                type="button"
                onClick={() => setDepartment('design')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  department === 'design'
                    ? darkMode
                      ? accentActiveTab
                      : 'bg-white text-[#111315] shadow-sm'
                    : darkMode
                    ? 'text-stone-400'
                    : 'text-stone-600'
                }`}
              >
                Design Report
              </button>
            </div>

            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-mono ${
                darkMode ? 'border-white/15 bg-[#0E0D12] text-white' : 'border-stone-300 bg-white'
              }`}
            />
          </div>
        </div>

        {feedback && (
          <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-500">
            {feedback}
          </div>
        )}

        {/* Auto-Populated Activities */}
        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider opacity-75">
            1. Automatic {department === 'studio' ? 'Studio & Shoot' : 'Design & Print'} Activities ({report?.jobs.length || 0})
          </h3>
          {!report || report.jobs.length === 0 ? (
            <p className={`mt-2 text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
              No {department} job cards recorded for {date}.
            </p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-current/10 opacity-70">
                  <tr>
                    <th className="py-2 pr-3">Job #</th>
                    <th className="py-2 pr-3">Client</th>
                    <th className="py-2 pr-3">Details</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Agreed (RWF)</th>
                    <th className="py-2 text-right">Paid (RWF)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-current/10">
                  {report.jobs.map((j) => (
                    <tr key={j.id}>
                      <td className="py-2 pr-3 font-mono tabular-nums font-medium">{j.job_number}</td>
                      <td className="py-2 pr-3">{j.client_name}</td>
                      <td className="py-2 pr-3">
                        {j.job_title}
                        {j.card_type === 'photography' && j.photo_count !== null ? ` · ${j.photo_count} photos` : ''}
                        {j.size_spec ? ` · ${j.size_spec}` : ''}
                      </td>
                      <td className="py-2 pr-3">{j.status}</td>
                      <td className="py-2 pr-3 text-right font-mono tabular-nums">
                        {(j.agreed_price_rwf || 0).toLocaleString()}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {(j.amount_paid_rwf || 0).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Studio Field Entries */}
        {department === 'studio' && (
          <div className="mt-5 border-t border-current/10 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider opacity-75">
              2. Field Shoots Logged ({report?.fieldEntries.length || 0})
            </h3>
            {!report || report.fieldEntries.length === 0 ? (
              <p className={`mt-2 text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
                No field entries logged for {date}.
              </p>
            ) : (
              <div className="mt-2 space-y-1.5 text-xs">
                {report.fieldEntries.map((f) => (
                  <div key={f.id} className="flex flex-wrap justify-between gap-2 py-1 border-b border-current/10">
                    <span>
                      {f.worker_name} · {f.client_or_event} ({f.location})
                    </span>
                    <span className="font-mono tabular-nums">
                      {f.images_captured} images · {f.videos_captured} videos
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Money Entry */}
        <div className="mt-6 border-t border-current/10 pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider opacity-75">
            {department === 'studio' ? '3' : '2'}. Reception Money Reconciliation (RWF)
          </h3>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className="block text-xs opacity-80">Cash (RWF)</label>
              <input type="number" min={0} value={cashRwf} onChange={(e) => setCashRwf(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs opacity-80">MTN MoMo</label>
              <input type="number" min={0} value={momoRwf} onChange={(e) => setMomoRwf(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs opacity-80">Airtel Money</label>
              <input type="number" min={0} value={airtelRwf} onChange={(e) => setAirtelRwf(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs opacity-80">Bank Transfer</label>
              <input type="number" min={0} value={bankRwf} onChange={(e) => setBankRwf(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs opacity-80">Expenses</label>
              <input type="number" min={0} value={expensesRwf} onChange={(e) => setExpensesRwf(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="mt-3">
            <label className="block text-xs opacity-80">Notes for Accountant</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Printing batches, pending balances, or cash handoff notes..."
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm ${
                darkMode ? 'border-white/15 bg-[#0E0D12] text-white' : 'border-stone-300 bg-white'
              }`}
            />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-current/10 pt-4">
            <div className="flex items-center gap-6 text-xs">
              <div>
                <span className="opacity-70 block">Gross Total</span>
                <span className="font-mono text-base font-semibold tabular-nums">
                  {gross.toLocaleString()} RWF
                </span>
              </div>
              <div>
                <span className="opacity-70 block">Net for Accountant</span>
                <span className="font-mono text-base font-semibold tabular-nums text-emerald-500">
                  {net.toLocaleString()} RWF
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-medium cursor-pointer ${
                  darkMode ? 'border-white/20 hover:bg-white/5' : 'border-stone-300 hover:bg-stone-50'
                }`}
              >
                <Save className="h-3.5 w-3.5" />
                Save & Notify Manager
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer ${
                  darkMode ? accentBgCls : 'bg-[#111315] text-white hover:bg-stone-800'
                }`}
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF (Flash Disk)
              </button>
            </div>
          </div>
        </div>
      </section>

      {history.length > 0 && (
        <section className={cardClass}>
          <h3 className="font-display text-sm font-semibold">Saved Daily Reports History</h3>
          <div className="mt-3 divide-y divide-current/10 text-xs">
            {history.map((h) => {
              const total = h.cash_rwf + h.momo_rwf + h.airtel_rwf + h.bank_rwf - h.expenses_rwf;
              return (
                <div
                  key={h.id}
                  onClick={() => {
                    setDepartment(h.department);
                    setDate(h.report_date);
                  }}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 cursor-pointer hover:opacity-80"
                >
                  <div>
                    <span className="font-mono font-semibold tabular-nums">{h.report_date}</span>
                    <span className="mx-2">·</span>
                    <span className="capitalize font-medium">{h.department} Report</span>
                    <span className="mx-2 opacity-60">· By {h.receptionist_name || 'Reception'}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono font-semibold tabular-nums">{total.toLocaleString()} RWF</span>
                    {h.exported_pdf_at && <span className="text-[11px] text-emerald-500">PDF Exported</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
