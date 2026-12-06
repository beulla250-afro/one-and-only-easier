import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Download,
  Eye,
  History,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { exportDailyReportPdf } from '../lib/pdfExport';
import type {
  CompanyInfo,
  DailyReportPayload,
  SavedDailyReport,
  StaffMember,
  StudioTransaction,
  UserProfile,
} from '../types';

interface ClientOption {
  id: string;
  name: string;
  phone: string | null;
}

interface ReportsPanelProps {
  user: UserProfile;
  company: CompanyInfo | null;
  workers?: StaffMember[];
  darkMode?: boolean;
  accent?: 'plum' | 'teal';
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({
  user,
  company,
  workers = [],
  darkMode = false,
  accent = 'plum',
}) => {
  const accentBgCls =
    accent === 'teal'
      ? 'bg-[#2EA5AF] text-[#081214] hover:bg-[#3cb9c4]'
      : 'bg-[#C7A6C7] text-[#0B0A0E] hover:bg-[#d8bdd8]';
  const accentActiveTab =
    accent === 'teal' ? 'bg-[#2EA5AF] text-[#081214]' : 'bg-[#C7A6C7] text-[#0B0A0E]';

  const [department, setDepartment] = useState<'studio' | 'design'>('studio');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterPhotographerId, setFilterPhotographerId] = useState('');
  const [filterMethod, setFilterMethod] = useState('');

  const [report, setReport] = useState<DailyReportPayload | null>(null);
  const [history, setHistory] = useState<SavedDailyReport[]>([]);
  const [photographers, setPhotographers] = useState<StaffMember[]>([]);
  const [clientsList, setClientsList] = useState<ClientOption[]>([]);

  const [cashRwf, setCashRwf] = useState('0');
  const [momoRwf, setMomoRwf] = useState('0');
  const [airtelRwf, setAirtelRwf] = useState('0');
  const [bankRwf, setBankRwf] = useState('0');
  const [expensesRwf, setExpensesRwf] = useState('0');
  const [notes, setNotes] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Studio Transaction New Form Modal
  const [showNewTx, setShowNewTx] = useState(false);
  const [txClientId, setTxClientId] = useState('');
  const [txClientName, setTxClientName] = useState('');
  const [txClientPhone, setTxClientPhone] = useState('');
  const [txPhotographerId, setTxPhotographerId] = useState('');
  const [txServiceType, setTxServiceType] = useState('Studio Portrait Session');
  const [txCaptured, setTxCaptured] = useState('12');
  const [txDelivered, setTxDelivered] = useState('10');
  const [txAgreed, setTxAgreed] = useState('15000');
  const [txPaid, setTxPaid] = useState('15000');
  const [txMethod, setTxMethod] = useState<'cash' | 'momo' | 'airtel' | 'bank'>('momo');
  const [txPayRef, setTxPayRef] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // Studio Transaction Inspect / Historical Reverse Modal
  const [inspectTx, setInspectTx] = useState<StudioTransaction | null>(null);
  const [revReason, setRevReason] = useState('');

  // Load Photographers strictly filtered (never Graphic Designers) and Clients
  useEffect(() => {
    const derivePhotographers = (list: StaffMember[]) =>
      list.filter(
        (w) =>
          w.role === 'worker' &&
          w.is_locked === 0 &&
          (w.job_card_template === 'photography' ||
            (w.worker_category_name || '').toLowerCase().includes('photo'))
      );

    if (workers.length > 0) {
      setPhotographers(derivePhotographers(workers));
    } else {
      apiRequest<{ workers: StaffMember[] }>('/api/workers')
        .then((res) => setPhotographers(derivePhotographers(res.workers || [])))
        .catch(() => {});
    }
    apiRequest<{ clients: ClientOption[] }>('/api/clients')
      .then((res) => setClientsList(res.clients || []))
      .catch(() => {});
  }, [workers]);

  const loadReport = async () => {
    const params = new URLSearchParams({ date, department });
    if (endDate && endDate >= date) params.set('endDate', endDate);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());
    if (filterPhotographerId) params.set('photographerId', filterPhotographerId);
    if (filterMethod) params.set('paymentMethod', filterMethod);

    const [repRes, histRes] = await Promise.all([
      apiRequest<DailyReportPayload>(`/api/reports?${params.toString()}`),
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
      setCashRwf('0');
      setMomoRwf('0');
      setAirtelRwf('0');
      setBankRwf('0');
      setExpensesRwf('0');
      setNotes('');
    }
  };

  useEffect(() => {
    loadReport().catch(() => {});
  }, [date, endDate, department, searchQuery, filterPhotographerId, filterMethod]);

  const isLocked = !!report?.isLockedForReceptionist;
  const isHistoricalDate = !!report && report.kigaliToday !== date;

  const grossTotal =
    Number(cashRwf || 0) + Number(momoRwf || 0) + Number(airtelRwf || 0) + Number(bankRwf || 0);
  const netBalance = grossTotal - Number(expensesRwf || 0);
  const verifiedTotal = useMemo(
    () => (report?.verifiedPayments || []).reduce((acc, p) => acc + Number(p.total || 0), 0),
    [report?.verifiedPayments]
  );
  const studioPaid = department === 'studio' ? report?.studioSummary?.receivedRwf || 0 : 0;
  const variance = grossTotal - (verifiedTotal + studioPaid);

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (isLocked) {
      setErrorMsg('Historical dates are locked after the Africa/Kigali business day ended.');
      return;
    }
    if (isHistoricalDate && user.role === 'manager' && correctionReason.trim().length < 5) {
      setErrorMsg('Enter a clear audit reason (min 5 chars) when correcting a past business day.');
      return;
    }
    setSaving(true);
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
          correctionReason: isHistoricalDate ? correctionReason.trim() : undefined,
        }),
      });
      setCorrectionReason('');
      setFeedback('Daily reconciliation report saved.');
      await loadReport();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save report.');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoFillFromStudio = () => {
    if (!report?.studioSummary) return;
    setCashRwf(String(report.studioSummary.byMethod.cash));
    setMomoRwf(String(report.studioSummary.byMethod.momo));
    setAirtelRwf(String(report.studioSummary.byMethod.airtel));
    setBankRwf(String(report.studioSummary.byMethod.bank));
    setFeedback('Filled Cash / MoMo / Airtel / Bank fields from active Studio Transactions.');
  };

  const handleExportPdf = async () => {
    if (!report) return;
    exportDailyReportPdf(
      company?.name || 'ONE AND ONLY DESIGNERS GROUP LTD',
      user.name,
      report,
      {
        cashRwf: Number(cashRwf || 0),
        momoRwf: Number(momoRwf || 0),
        airtelRwf: Number(airtelRwf || 0),
        bankRwf: Number(bankRwf || 0),
        expensesRwf: Number(expensesRwf || 0),
        notes,
      }
    );
    if (!isLocked) {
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
          markExported: true,
          correctionReason: isHistoricalDate ? correctionReason.trim() || 'Manager PDF archival' : undefined,
        }),
      }).catch(() => {});
    }
  };

  const handleCreateStudioTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!txPhotographerId) {
      setErrorMsg('Please select a Photographer.');
      return;
    }
    setSavingTx(true);
    try {
      await apiRequest('/api/studio-transactions', {
        method: 'POST',
        body: JSON.stringify({
          txDate: date,
          clientId: txClientId || undefined,
          clientName: txClientName.trim(),
          clientPhone: txClientPhone.trim() || undefined,
          photographerId: txPhotographerId,
          serviceType: txServiceType.trim(),
          photosCaptured: Number(txCaptured || 0),
          photosDelivered: Number(txDelivered || 0),
          agreedPriceRwf: Number(txAgreed || 0),
          amountPaidRwf: Number(txPaid || 0),
          paymentMethod: txMethod,
          paymentReference: txPayRef.trim() || undefined,
          notes: txNotes.trim() || undefined,
        }),
      });
      setShowNewTx(false);
      setTxClientId('');
      setTxClientName('');
      setTxClientPhone('');
      setTxPayRef('');
      setTxNotes('');
      setFeedback('Studio transaction logged successfully.');
      await loadReport();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not log studio transaction.');
    } finally {
      setSavingTx(false);
    }
  };

  const handleReverseTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTx || revReason.trim().length < 5) return;
    setErrorMsg(null);
    try {
      await apiRequest(`/api/studio-transactions/${inspectTx.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          reverseTransaction: true,
          correctionReason: revReason.trim(),
        }),
      });
      setInspectTx(null);
      setRevReason('');
      setFeedback('Transaction reversed with audit trail entry.');
      await loadReport();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reverse transaction.');
    }
  };

  const cardCls = darkMode
    ? 'rounded-2xl border border-white/10 bg-[#14161B] p-5 text-white'
    : 'rounded-2xl border border-stone-200 bg-white p-5 text-[#111315] shadow-sm';
  const inputCls = darkMode
    ? 'rounded-lg border border-white/15 bg-[#0D0F13] px-3 py-2 text-sm text-white placeholder-stone-500 focus:border-[#2EA5AF] focus:outline-none'
    : 'rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#111315] focus:border-[#0E5D2D] focus:outline-none';
  const subBoxCls = darkMode
    ? 'rounded-xl border border-white/10 bg-[#0D0F13] p-4'
    : 'rounded-xl border border-stone-200 bg-stone-50 p-4';

  const txBalancePreview = Math.max(0, Math.round(Number(txAgreed || 0)) - Math.round(Number(txPaid || 0)));

  return (
    <div className="space-y-6">
      {/* Header Controls & Department Switcher */}
      <div className={`flex flex-wrap items-center justify-between gap-4 ${cardCls}`}>
        <div>
          <h2 className="font-display text-lg font-semibold">Daily Department Reports &amp; Studio Ledger</h2>
          <p className={`text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
            Active Kigali business day: <span className="font-mono font-semibold">{report?.kigaliToday || date}</span> · Export structured PDF for the Accountant.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={`grid grid-cols-2 rounded-lg p-1 text-xs ${darkMode ? 'bg-white/[0.06]' : 'bg-stone-100'}`}>
            <button
              type="button"
              onClick={() => setDepartment('studio')}
              className={`rounded-md px-3 py-1.5 font-medium cursor-pointer whitespace-nowrap ${
                department === 'studio'
                  ? darkMode
                    ? `${accentActiveTab} shadow-sm`
                    : 'bg-white text-[#111315] shadow-sm'
                  : darkMode
                  ? 'text-stone-300'
                  : 'text-stone-600'
              }`}
            >
              Studio Photography
            </button>
            <button
              type="button"
              onClick={() => setDepartment('design')}
              className={`rounded-md px-3 py-1.5 font-medium cursor-pointer whitespace-nowrap ${
                department === 'design'
                  ? darkMode
                    ? `${accentActiveTab} shadow-sm`
                    : 'bg-white text-[#111315] shadow-sm'
                  : darkMode
                  ? 'text-stone-300'
                  : 'text-stone-600'
              }`}
            >
              Graphic Design &amp; Print
            </button>
          </div>

          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={`font-mono text-xs ${inputCls}`}
            title="Report Start Date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={`font-mono text-xs ${inputCls}`}
            title="Optional Range End Date"
          />

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!report}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
              darkMode ? accentBgCls : 'bg-[#0E5D2D] text-white hover:bg-[#094722]'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            Export Daily PDF
          </button>
        </div>
      </div>

      {/* Lock Banner & Error / Success Alerts */}
      {isLocked && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Historical Lock Active: Records prior to today ({report?.kigaliToday} Africa/Kigali) are read-only for Receptionists. Contact the System Manager for historical corrections.
          </span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
          {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-400">
          {feedback}
        </div>
      )}

      {/* Studio Transactions Section (Studio Photography Report) */}
      {department === 'studio' && report && (
        <div className={cardCls}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Camera className={`h-5 w-5 ${darkMode ? 'text-[#2EA5AF]' : 'text-[#0E5D2D]'}`} />
              <div>
                <h3 className="font-display text-base font-semibold">
                  Studio Photography Transactions ({report.studioTransactions.length})
                </h3>
                <p className={`text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
                  Log walk-in or scheduled studio sessions assigned strictly to active Photographers.
                </p>
              </div>
            </div>

            {!isLocked && (
              <button
                type="button"
                onClick={() => setShowNewTx((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E5D2D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#094722] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                New Studio Transaction
              </button>
            )}
          </div>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 mb-4">
            {[
              ['Customers', String(report.studioSummary.customersServed)],
              ['Sessions', String(report.studioSummary.sessionsCount)],
              ['Photos Cap/Del', `${report.studioSummary.photosCaptured}/${report.studioSummary.photosDelivered}`],
              ['Agreed', `${report.studioSummary.agreedRevenueRwf.toLocaleString()} RWF`],
              ['Received', `${report.studioSummary.receivedRwf.toLocaleString()} RWF`],
              ['Balance', `${report.studioSummary.balanceRwf.toLocaleString()} RWF`],
            ].map(([label, val]) => (
              <div key={label} className={subBoxCls}>
                <p className="text-[11px] text-stone-400">{label}</p>
                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums">{val}</p>
              </div>
            ))}
          </div>

          {/* Payment Method Strip */}
          <div className="mb-4 flex flex-wrap items-center gap-3 text-xs font-mono">
            <span className="text-stone-400">By Method:</span>
            <span>Cash: {report.studioSummary.byMethod.cash.toLocaleString()}</span>
            <span>MoMo: {report.studioSummary.byMethod.momo.toLocaleString()}</span>
            <span>Airtel: {report.studioSummary.byMethod.airtel.toLocaleString()}</span>
            <span>Bank: {report.studioSummary.byMethod.bank.toLocaleString()} RWF</span>
          </div>

          {/* Filter Strip */}
          <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-stone-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search STX ref, customer, photographer..."
                className={`w-full pl-8 pr-3 py-1.5 text-xs ${inputCls}`}
              />
            </div>
            <select
              value={filterPhotographerId}
              onChange={(e) => setFilterPhotographerId(e.target.value)}
              className={`py-1.5 text-xs ${inputCls}`}
            >
              <option value="">All Photographers</option>
              {photographers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={filterMethod}
              onChange={(e) => setFilterMethod(e.target.value)}
              className={`py-1.5 text-xs ${inputCls}`}
            >
              <option value="">All Methods</option>
              <option value="cash">Cash</option>
              <option value="momo">MTN MoMo</option>
              <option value="airtel">Airtel Money</option>
              <option value="bank">Bank</option>
            </select>
          </div>

          {/* New Studio Transaction Form */}
          {showNewTx && !isLocked && (
            <form onSubmit={handleCreateStudioTx} className={`mb-4 rounded-xl border p-4 space-y-3 ${subBoxCls}`}>
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-emerald-400">Record New Studio Transaction</p>
                <button type="button" onClick={() => setShowNewTx(false)} className="text-xs text-stone-400 cursor-pointer">
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <select
                  value={txClientId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    setTxClientId(cid);
                    const found = clientsList.find((c) => c.id === cid);
                    if (found) {
                      setTxClientName(found.name);
                      setTxClientPhone(found.phone || '');
                    }
                  }}
                  className={`text-xs ${inputCls}`}
                >
                  <option value="">Walk-In Customer...</option>
                  {clientsList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={txClientName}
                  onChange={(e) => setTxClientName(e.target.value)}
                  placeholder="Customer Name *"
                  className={`text-xs ${inputCls}`}
                />
                <input
                  type="tel"
                  value={txClientPhone}
                  onChange={(e) => setTxClientPhone(e.target.value)}
                  placeholder="Phone (+250...)"
                  className={`text-xs ${inputCls}`}
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                <select
                  required
                  value={txPhotographerId}
                  onChange={(e) => setTxPhotographerId(e.target.value)}
                  className={`text-xs ${inputCls}`}
                >
                  <option value="">Select Photographer * ({photographers.length})</option>
                  {photographers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={txServiceType}
                  onChange={(e) => setTxServiceType(e.target.value)}
                  placeholder="Photography Service *"
                  className={`text-xs ${inputCls}`}
                />
                <input
                  type="number"
                  min={0}
                  value={txCaptured}
                  onChange={(e) => setTxCaptured(e.target.value)}
                  placeholder="Photos Captured"
                  className={`text-xs font-mono ${inputCls}`}
                />
                <input
                  type="number"
                  min={0}
                  value={txDelivered}
                  onChange={(e) => setTxDelivered(e.target.value)}
                  placeholder="Photos Delivered"
                  className={`text-xs font-mono ${inputCls}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <input
                  type="number"
                  min={1}
                  required
                  value={txAgreed}
                  onChange={(e) => setTxAgreed(e.target.value)}
                  placeholder="Agreed RWF *"
                  className={`text-xs font-mono ${inputCls}`}
                />
                <input
                  type="number"
                  min={0}
                  required
                  value={txPaid}
                  onChange={(e) => setTxPaid(e.target.value)}
                  placeholder="Paid RWF *"
                  className={`text-xs font-mono ${inputCls}`}
                />
                <div className="flex items-center rounded-lg border border-white/10 px-3 py-2 text-xs font-mono">
                  Bal: {txBalancePreview.toLocaleString()} RWF
                </div>
                <select
                  value={txMethod}
                  onChange={(e) => setTxMethod(e.target.value as 'cash' | 'momo' | 'airtel' | 'bank')}
                  className={`text-xs ${inputCls}`}
                >
                  <option value="cash">Cash</option>
                  <option value="momo">MTN MoMo</option>
                  <option value="airtel">Airtel Money</option>
                  <option value="bank">Bank Transfer</option>
                </select>
                <input
                  type="text"
                  value={txPayRef}
                  onChange={(e) => setTxPayRef(e.target.value)}
                  placeholder="Tx / MoMo Ref"
                  className={`text-xs font-mono ${inputCls}`}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder="Optional session notes..."
                  className={`flex-1 min-w-[200px] text-xs ${inputCls}`}
                />
                <button
                  type="submit"
                  disabled={savingTx}
                  className="rounded-lg bg-[#0E5D2D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#094722] cursor-pointer disabled:opacity-50"
                >
                  {savingTx ? 'Saving...' : 'Save Studio Transaction'}
                </button>
              </div>
            </form>
          )}

          {/* Transactions Table */}
          {report.studioTransactions.length === 0 ? (
            <p className={`text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
              No studio transactions recorded for {date}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className={`border-b text-[11px] ${darkMode ? 'border-white/10 text-stone-400' : 'border-stone-200 text-stone-500'}`}>
                  <tr>
                    <th className="py-2 pr-3">Ref</th>
                    <th className="py-2 pr-3">Customer</th>
                    <th className="py-2 pr-3">Photographer</th>
                    <th className="py-2 pr-3">Service</th>
                    <th className="py-2 pr-3">Photos</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3 text-right">Paid RWF</th>
                    <th className="py-2 pr-3 text-right">Bal RWF</th>
                    <th className="py-2 text-right">View</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${darkMode ? 'divide-white/5' : 'divide-stone-100'}`}>
                  {report.studioTransactions.map((tx) => (
                    <tr key={tx.id} className={tx.is_reversed === 1 ? 'opacity-50 line-through' : ''}>
                      <td className="py-2 pr-3 font-mono font-semibold">{tx.tx_ref}</td>
                      <td className="py-2 pr-3">{tx.client_name}</td>
                      <td className="py-2 pr-3">{tx.photographer_name}</td>
                      <td className="py-2 pr-3">{tx.service_type}</td>
                      <td className="py-2 pr-3 font-mono">{tx.photos_delivered}/{tx.photos_captured}</td>
                      <td className="py-2 pr-3 uppercase font-mono text-[11px]">{tx.payment_method}</td>
                      <td className="py-2 pr-3 text-right font-mono font-semibold">{tx.amount_paid_rwf.toLocaleString()}</td>
                      <td className="py-2 pr-3 text-right font-mono">{tx.balance_rwf.toLocaleString()}</td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectTx(tx)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-emerald-400 hover:bg-white/10 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Automatic Job Cards + Financial Reconciliation Grid */}
      {report && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className={`lg:col-span-7 ${cardCls}`}>
            <h3 className="font-display text-base font-semibold mb-3">
              Automatic {department === 'studio' ? 'Studio Job Cards' : 'Design & Printing Job Cards'} ({report.jobs.length})
            </h3>
            {report.jobs.length === 0 ? (
              <p className={`text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
                No job cards logged for {date}.
              </p>
            ) : (
              <div className="space-y-2">
                {report.jobs.map((j) => (
                  <div
                    key={j.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
                      darkMode ? 'border-white/10 bg-[#0D0F13]' : 'border-stone-200 bg-stone-50'
                    }`}
                  >
                    <div>
                      <span className="font-mono font-semibold">{j.job_number}</span>
                      <span className="mx-1.5 text-stone-400">·</span>
                      <span className="font-medium">{j.client_name}</span>
                      <span className="mx-1.5 text-stone-400">·</span>
                      <span>{j.job_title}</span>
                      {j.card_type === 'photography' && (
                        <span className="ml-2 font-mono text-stone-400">({j.photo_count ?? 0} photos)</span>
                      )}
                      {j.size_spec && <span className="ml-2 font-mono text-stone-400">{j.size_spec}</span>}
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span>{(j.amount_paid_rwf || 0).toLocaleString()} RWF</span>
                      <span className="font-semibold text-emerald-400">{j.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {department === 'studio' && report.fieldEntries.length > 0 && (
              <div className="mt-5">
                <h4 className="font-display text-sm font-semibold mb-2">
                  Field Photography Logs ({report.fieldEntries.length})
                </h4>
                <div className="space-y-2">
                  {report.fieldEntries.map((f) => (
                    <div
                      key={f.id}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                        darkMode ? 'border-white/10 bg-[#0D0F13]' : 'border-stone-200 bg-stone-50'
                      }`}
                    >
                      <span>
                        <span className="font-mono text-emerald-400 mr-1.5">{f.report_ref || ''}</span>
                        <strong>{f.worker_name}</strong> · {f.location} ({f.client_or_event})
                      </span>
                      <span className="font-mono tabular-nums">
                        {f.images_captured}P / {f.videos_captured}V
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveReport} className={`lg:col-span-5 ${cardCls} space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold">Financial Reconciliation (RWF)</h3>
              {department === 'studio' && !isLocked && (
                <button
                  type="button"
                  onClick={handleAutoFillFromStudio}
                  className="rounded-lg border border-emerald-500/35 px-2.5 py-1 text-[11px] font-medium text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                >
                  Sync Studio Totals
                </button>
              )}
            </div>

            {report.verifiedPayments.length > 0 && (
              <div className={`rounded-lg border p-2.5 text-xs ${darkMode ? 'border-emerald-500/25 bg-emerald-500/10' : 'border-emerald-200 bg-emerald-50'}`}>
                <p className="font-semibold mb-1">System Verified Job Payments:</p>
                <div className="flex flex-wrap gap-3 font-mono tabular-nums">
                  {report.verifiedPayments.map((vp) => (
                    <span key={vp.provider}>
                      {vp.provider.toUpperCase()}: {vp.total.toLocaleString()} RWF
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {[
                ['Cash Received', cashRwf, setCashRwf],
                ['MTN MoMo Received', momoRwf, setMomoRwf],
                ['Airtel Money Received', airtelRwf, setAirtelRwf],
                ['Bank Transfers', bankRwf, setBankRwf],
              ].map(([label, val, setter]) => (
                <div key={String(label)}>
                  <label className="block text-xs font-medium mb-1 opacity-80">{String(label)}</label>
                  <input
                    type="number"
                    min={0}
                    disabled={isLocked}
                    value={String(val)}
                    onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                    className={`w-full font-mono tabular-nums ${inputCls} disabled:opacity-60`}
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1 opacity-80">Daily Expenses / Petty Cash (RWF)</label>
              <input
                type="number"
                min={0}
                disabled={isLocked}
                value={expensesRwf}
                onChange={(e) => setExpensesRwf(e.target.value)}
                className={`w-full font-mono tabular-nums ${inputCls} disabled:opacity-60`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1 opacity-80">Reception Notes for Accountant</label>
              <textarea
                rows={2}
                disabled={isLocked}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Material costs, outstanding balances, or handover remarks..."
                className={`w-full ${inputCls} disabled:opacity-60`}
              />
            </div>

            {isHistoricalDate && user.role === 'manager' && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <ShieldCheck className="h-3.5 w-3.5" /> Manager Historical Audit Reason *
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="Reason for adjusting closed business day..."
                  className={`w-full text-xs ${inputCls}`}
                />
              </div>
            )}

            <div className={`rounded-xl border p-3 text-xs space-y-1.5 ${darkMode ? 'border-white/10 bg-[#0D0F13]' : 'border-stone-200 bg-stone-50'}`}>
              <div className="flex justify-between font-mono tabular-nums">
                <span>Gross Intake</span>
                <span>{grossTotal.toLocaleString()} RWF</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span>Reconciliation Variance vs Tracked</span>
                <span className={variance === 0 ? 'text-emerald-400' : 'text-amber-300'}>
                  {variance >= 0 ? '+' : ''}
                  {variance.toLocaleString()} RWF
                </span>
              </div>
              <div className="flex justify-between font-mono tabular-nums font-bold text-sm border-t border-white/10 pt-1.5">
                <span>NET BALANCE</span>
                <span className="text-emerald-400">{netBalance.toLocaleString()} RWF</span>
              </div>
            </div>

            {!isLocked && (
              <button
                type="submit"
                disabled={saving}
                className={`flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold cursor-pointer ${
                  darkMode ? accentBgCls : 'bg-[#111315] text-white hover:bg-stone-800'
                }`}
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving Report...' : isHistoricalDate ? 'Authorize Historical Update' : 'Save Daily Reconciliation'}
              </button>
            )}
          </form>
        </div>
      )}

      {/* Historical Correction Audit Trail + Archived Daily Reports */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {report?.correctionLogs && report.correctionLogs.length > 0 && (
          <div className={`lg:col-span-5 ${cardCls}`}>
            <h3 className="font-display text-base font-semibold mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-amber-400" /> Historical Correction Log ({report.correctionLogs.length})
            </h3>
            <div className="space-y-2 text-xs">
              {report.correctionLogs.map((c) => (
                <div key={c.id} className={subBoxCls}>
                  <p className="font-semibold">
                    {c.authorized_by_name || c.requested_by_name || 'Manager'} ·{' '}
                    <span className="font-mono text-[11px] text-amber-300">{c.target_type}</span>
                  </p>
                  <p className={darkMode ? 'text-stone-300' : 'text-stone-600'}>{c.reason}</p>
                  <p className="mt-1 font-mono text-[10px] text-stone-400">
                    {new Date(c.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className={`${report?.correctionLogs && report.correctionLogs.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'} ${cardCls}`}>
            <h3 className="font-display text-base font-semibold mb-3">Saved Daily Reports Archive</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {history.slice(0, 9).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => {
                    setDepartment(h.department);
                    setDate(h.report_date);
                    setEndDate('');
                  }}
                  className={`rounded-xl border p-3 text-left text-xs transition-colors cursor-pointer ${
                    darkMode
                      ? 'border-white/10 bg-[#0D0F13] hover:border-[#2EA5AF]/50'
                      : 'border-stone-200 bg-stone-50 hover:border-stone-400'
                  }`}
                >
                  <div className="flex justify-between font-mono">
                    <span className="font-semibold">{h.report_date}</span>
                    <span className="uppercase">{h.department}</span>
                  </div>
                  <p className="mt-1 font-mono font-semibold text-emerald-400">
                    Net {(h.cash_rwf + h.momo_rwf + h.airtel_rwf + h.bank_rwf - h.expenses_rwf).toLocaleString()} RWF
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inspect Studio Transaction Modal */}
      {inspectTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setInspectTx(null)}
        >
          <div
            className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${cardCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <p className="font-mono text-xs text-emerald-400">{inspectTx.tx_ref}</p>
                <h3 className="font-display text-lg font-semibold">Studio Transaction Detail</h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectTx(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-stone-400 block">Customer</span>
                <span className="font-semibold">{inspectTx.client_name}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Photographer</span>
                <span className="font-semibold">{inspectTx.photographer_name}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Service</span>
                <span>{inspectTx.service_type}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Photos Captured / Delivered</span>
                <span className="font-mono">{inspectTx.photos_captured} / {inspectTx.photos_delivered}</span>
              </div>
              <div>
                <span className="text-stone-400 block">Agreed / Paid / Balance</span>
                <span className="font-mono font-semibold">
                  {inspectTx.agreed_price_rwf.toLocaleString()} / {inspectTx.amount_paid_rwf.toLocaleString()} /{' '}
                  {inspectTx.balance_rwf.toLocaleString()} RWF
                </span>
              </div>
              <div>
                <span className="text-stone-400 block">Method &amp; Ref</span>
                <span className="font-mono uppercase">
                  {inspectTx.payment_method} {inspectTx.payment_reference ? `(${inspectTx.payment_reference})` : ''}
                </span>
              </div>
            </div>

            {inspectTx.notes && (
              <p className="mt-3 text-xs text-stone-300">
                <strong>Notes:</strong> {inspectTx.notes}
              </p>
            )}

            {inspectTx.is_reversed === 1 && (
              <div className="mt-3 rounded-lg border border-red-500/35 bg-red-500/10 p-3 text-xs text-red-300">
                <AlertTriangle className="inline h-3.5 w-3.5 mr-1" />
                Reversed: {inspectTx.reversed_reason || 'Manager reversal'}
              </div>
            )}

            {inspectTx.is_reversed !== 1 && (!isHistoricalDate || user.role === 'manager') && (
              <form onSubmit={handleReverseTransaction} className="mt-4 border-t border-white/10 pt-4 space-y-2">
                <label className="block text-xs font-semibold text-red-400">
                  Reverse Transaction (Audited Removal from Active Intake)
                </label>
                <input
                  type="text"
                  required
                  minLength={5}
                  value={revReason}
                  onChange={(e) => setRevReason(e.target.value)}
                  placeholder="Required reversal reason (min 5 chars)..."
                  className={`w-full text-xs ${inputCls}`}
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Confirm Reversal
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
