import React, { useState } from 'react';
import { AlertTriangle, Check, MessageSquare, Printer, Truck, XCircle } from 'lucide-react';
import type { JobCard, JobStatus, UserRole } from '../types';

interface JobCardBadgeProps {
  job: JobCard;
  viewerRole: UserRole;
  darkMode?: boolean;
  onTickFinished?: (jobId: string) => Promise<void>;
  onReject?: (jobId: string, reason: string) => Promise<void>;
  onUpdateStatus?: (jobId: string, status: JobStatus, extra?: Record<string, unknown>) => Promise<void>;
  onSendUrgentReminder?: (jobId: string) => Promise<void>;
  onOpenPaymentModal?: (job: JobCard) => void;
  onOpenJobChat?: (chatId: string) => void;
}

const lightStatusColorMap: Record<JobStatus, string> = {
  Quoted: 'text-stone-700',
  Paid: 'text-emerald-700',
  'In progress': 'text-blue-700',
  Rejected: 'text-red-700',
  'Client review': 'text-amber-700',
  Finished: 'text-emerald-700',
  Printed: 'text-indigo-700',
  Delivered: 'text-stone-900',
};

const darkStatusColorMap: Record<JobStatus, string> = {
  Quoted: 'text-stone-300',
  Paid: 'text-emerald-400',
  'In progress': 'text-cyan-300',
  Rejected: 'text-red-400',
  'Client review': 'text-amber-300',
  Finished: 'text-emerald-400',
  Printed: 'text-indigo-300',
  Delivered: 'text-white',
};

export const JobCardBadge: React.FC<JobCardBadgeProps> = ({
  job,
  viewerRole,
  darkMode = false,
  onTickFinished,
  onReject,
  onUpdateStatus,
  onSendUrgentReminder,
  onOpenPaymentModal,
  onOpenJobChat,
}) => {
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [photoCountInput, setPhotoCountInput] = useState(job.photo_count ? String(job.photo_count) : '');
  const [busy, setBusy] = useState(false);

  const isWorker = viewerRole === 'worker';
  const isReceptionOrManager = viewerRole === 'receptionist' || viewerRole === 'manager';

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onReject || rejectReason.trim().length < 3) return;
    setBusy(true);
    try {
      await onReject(job.id, rejectReason.trim());
      setShowRejectBox(false);
      setRejectReason('');
    } finally {
      setBusy(false);
    }
  };

  const containerCls = darkMode
    ? 'rounded-xl border border-white/10 bg-[#161920] p-4 text-sm text-stone-100'
    : 'rounded-xl border border-stone-200 bg-white p-4 text-sm text-[#111315]';

  const dividerCls = darkMode ? 'border-white/10' : 'border-stone-100';
  const labelCls = darkMode ? 'text-xs text-stone-400' : 'text-xs text-stone-500';
  const valueCls = darkMode ? 'font-medium text-white' : 'font-medium text-[#111315]';
  const subValueCls = darkMode ? 'text-stone-200' : 'text-stone-800';
  const statusMap = darkMode ? darkStatusColorMap : lightStatusColorMap;

  return (
    <div className={containerCls}>
      <div className={`flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 ${dividerCls}`}>
        <div className="flex items-center gap-2 text-xs">
          <span className={`font-mono font-semibold tabular-nums ${darkMode ? 'text-white' : 'text-[#111315]'}`}>
            {job.job_number}
          </span>
          <span aria-hidden="true" className={darkMode ? 'text-stone-500' : ''}>·</span>
          <span className={`capitalize ${darkMode ? 'text-stone-300' : 'text-stone-600'}`}>{job.card_type}</span>
          <span aria-hidden="true" className={darkMode ? 'text-stone-500' : ''}>·</span>
          <span className={`font-mono tabular-nums ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
            {job.job_date}
          </span>
          {job.is_urgent === 1 && (
            <>
              <span aria-hidden="true" className={darkMode ? 'text-stone-500' : ''}>·</span>
              <span className={`inline-flex items-center gap-1 font-semibold ${darkMode ? 'text-red-400' : 'text-red-700'}`}>
                <AlertTriangle className="h-3.5 w-3.5" />
                Urgent
              </span>
            </>
          )}
        </div>

        <span className={`text-xs font-semibold ${statusMap[job.status] || (darkMode ? 'text-stone-300' : 'text-stone-700')}`}>
          {job.status === 'Finished' ? '✓ Finished' : job.status}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <p className={labelCls}>Client</p>
          <p className={valueCls}>{job.client_name}</p>
        </div>
        <div>
          <p className={labelCls}>Job</p>
          <p className={valueCls}>{job.job_title}</p>
        </div>

        {job.card_type !== 'photography' && (
          <>
            {job.size_spec && (
              <div>
                <p className={labelCls}>Size</p>
                <p className={`font-mono text-xs tabular-nums ${subValueCls}`}>{job.size_spec}</p>
              </div>
            )}
            {(job.offered_time || job.due_time) && (
              <div>
                <p className={labelCls}>Schedule</p>
                <p className={`font-mono text-xs tabular-nums ${subValueCls}`}>
                  Offered {job.offered_time || '—'} · End {job.due_time || '—'}
                </p>
              </div>
            )}
          </>
        )}

        {job.card_type === 'photography' && (
          <div>
            <p className={labelCls}>Number of Photos</p>
            <p className={`font-mono text-xs tabular-nums ${subValueCls}`}>
              {job.photo_count !== null && job.photo_count !== undefined
                ? `${job.photo_count} photos`
                : 'To be filled after shoot'}
            </p>
          </div>
        )}

        <div>
          <p className={labelCls}>Assigned Staff</p>
          <p className={`text-xs font-medium ${subValueCls}`}>
            {job.assigned_worker_name || 'Unassigned'}
            {job.assigned_worker_category ? ` · ${job.assigned_worker_category}` : ''}
          </p>
        </div>
      </div>

      {job.description && (
        <div className={`mt-3 text-xs ${darkMode ? 'text-stone-300' : 'text-stone-600'}`}>
          <span className={`font-medium ${darkMode ? 'text-stone-200' : 'text-stone-700'}`}>Notes: </span>
          {job.description}
        </div>
      )}

      {job.rejection_reason && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
            darkMode
              ? 'border-red-500/30 bg-red-500/10 text-red-300'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <span className="font-semibold">Rejection reason: </span>
          {job.rejection_reason}
        </div>
      )}

      {/* Financial details strictly hidden from Graphic Designers & Photographers */}
      {!isWorker && job.agreed_price_rwf !== undefined && (
        <div className={`mt-3 grid grid-cols-3 gap-2 border-t pt-3 text-xs ${dividerCls}`}>
          <div>
            <span className={`${labelCls} block`}>Agreed</span>
            <span className={`font-mono font-semibold tabular-nums ${darkMode ? 'text-white' : 'text-[#111315]'}`}>
              {job.agreed_price_rwf.toLocaleString()} RWF
            </span>
          </div>
          <div>
            <span className={`${labelCls} block`}>Paid</span>
            <span className={`font-mono font-semibold tabular-nums ${darkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
              {(job.amount_paid_rwf || 0).toLocaleString()} RWF
            </span>
          </div>
          <div>
            <span className={`${labelCls} block`}>Balance</span>
            <span className={`font-mono font-semibold tabular-nums ${darkMode ? 'text-amber-300' : 'text-amber-800'}`}>
              {(job.balance_rwf || 0).toLocaleString()} RWF
            </span>
          </div>
        </div>
      )}

      {/* Action Controls */}
      {(isWorker || isReceptionOrManager) && (
        <div className={`mt-3 flex flex-wrap items-center gap-2 border-t pt-3 ${dividerCls}`}>
          {onOpenJobChat && job.workmate_chat_id && (
            <button
              type="button"
              onClick={() => onOpenJobChat(job.workmate_chat_id!)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                darkMode
                  ? 'border-[#2EA5AF]/40 bg-[#2EA5AF]/10 text-[#7BD7DF] hover:bg-[#2EA5AF]/20'
                  : 'border-teal-600/30 bg-teal-50 text-teal-900 hover:bg-teal-100'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Open Private Job Chat
            </button>
          )}

          {onTickFinished && job.status !== 'Finished' && job.status !== 'Printed' && job.status !== 'Delivered' && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onTickFinished(job.id);
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Check className="h-3.5 w-3.5" />
              Tick Finished
            </button>
          )}

          {isWorker && onReject && job.status !== 'Rejected' && job.status !== 'Finished' && (
            <button
              type="button"
              onClick={() => setShowRejectBox((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                darkMode
                  ? 'border-red-500/35 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                  : 'border-red-300 bg-white text-red-700 hover:bg-red-50'
              }`}
            >
              <XCircle className="h-3.5 w-3.5" />
              Reject Job
            </button>
          )}

          {isReceptionOrManager && onOpenPaymentModal && (
            <button
              type="button"
              onClick={() => onOpenPaymentModal(job)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                darkMode
                  ? 'border-white/15 bg-white/[0.04] text-stone-100 hover:bg-white/10'
                  : 'border-stone-300 bg-white text-[#111315] hover:bg-stone-50'
              }`}
            >
              Record / Verify Payment
            </button>
          )}

          {isReceptionOrManager && onUpdateStatus && job.card_type === 'photography' && (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                value={photoCountInput}
                onChange={(e) => setPhotoCountInput(e.target.value)}
                placeholder="# photos"
                className={`w-20 rounded-lg border px-2 py-1 text-xs font-mono tabular-nums ${
                  darkMode
                    ? 'border-white/15 bg-[#0D0F13] text-white'
                    : 'border-stone-300 bg-white text-[#111315]'
                }`}
              />
              <button
                type="button"
                onClick={() => onUpdateStatus(job.id, job.status, { photoCount: Number(photoCountInput || 0) })}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  darkMode
                    ? 'border-white/15 text-stone-200 hover:bg-white/10'
                    : 'border-stone-300 hover:bg-stone-50'
                }`}
              >
                Save Photos
              </button>
            </div>
          )}

          {isReceptionOrManager && onUpdateStatus && job.status === 'Finished' && (
            <button
              type="button"
              onClick={() => onUpdateStatus(job.id, 'Printed')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" />
              Mark Printed (Accountant)
            </button>
          )}

          {isReceptionOrManager && onUpdateStatus && (job.status === 'Printed' || job.status === 'Finished') && (
            <button
              type="button"
              onClick={() => onUpdateStatus(job.id, 'Delivered')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                darkMode
                  ? 'bg-white text-[#0D0F13] hover:bg-stone-200'
                  : 'bg-[#111315] text-white hover:bg-stone-800'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              Mark Delivered
            </button>
          )}

          {isReceptionOrManager && onSendUrgentReminder && job.status !== 'Finished' && job.status !== 'Delivered' && (
            <button
              type="button"
              onClick={() => onSendUrgentReminder(job.id)}
              className={`inline-flex items-center gap-1 text-xs font-medium underline underline-offset-2 cursor-pointer ${
                darkMode ? 'text-amber-300 hover:text-amber-200' : 'text-amber-800 hover:text-amber-950'
              }`}
            >
              Flag Urgent
            </button>
          )}
        </div>
      )}

      {showRejectBox && (
        <form onSubmit={handleRejectSubmit} className={`mt-3 space-y-2 border-t pt-3 ${dividerCls}`}>
          <label className={`block text-xs font-medium ${darkMode ? 'text-red-300' : 'text-red-800'}`}>
            Reason required for rejection:
          </label>
          <input
            type="text"
            required
            minLength={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="e.g. Missing client logo vector file or dimensions unclear"
            className={`w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-none ${
              darkMode
                ? 'border-red-500/35 bg-[#0D0F13] text-white'
                : 'border-red-300 bg-white text-[#111315]'
            }`}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRejectBox(false)}
              className={`rounded-lg px-3 py-1 text-xs cursor-pointer ${
                darkMode ? 'text-stone-300 hover:bg-white/10' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-500 cursor-pointer"
            >
              Confirm Reject
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
