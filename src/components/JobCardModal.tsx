import React, { useEffect, useState } from 'react';
import { Lock, Paperclip, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AttachmentItem, ChatMessage, ChatThread, JobCard, StaffMember } from '../types';

interface JobCardModalProps {
  chat: ChatThread | null;
  workmateChats?: ChatThread[];
  workers: StaffMember[];
  onClose: () => void;
  onCreated: (job: JobCard) => void;
}

export const JobCardModal: React.FC<JobCardModalProps> = ({
  chat,
  workers,
  onClose,
  onCreated,
}) => {
  const [cardType, setCardType] = useState<'design' | 'photography'>('design');
  const [clientName, setClientName] = useState(chat?.client_name || '');
  const [jobDate, setJobDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [jobTitle, setJobTitle] = useState(chat?.item_title_en || '');
  const [sizeSpec, setSizeSpec] = useState('');
  const [offeredTime, setOfferedTime] = useState('08:00');
  const [dueTime, setDueTime] = useState('12:00');
  const [description, setDescription] = useState('');
  const [photoCount, setPhotoCount] = useState('');
  const [agreedPriceRwf, setAgreedPriceRwf] = useState('');
  const [amountPaidRwf, setAmountPaidRwf] = useState('');
  const [assignedWorkerId, setAssignedWorkerId] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);

  const [chatAttachments, setChatAttachments] = useState<AttachmentItem[]>([]);
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const staffWorkers = workers.filter((w) => w.role === 'worker' && w.is_locked === 0);

  // Load attachments from linked client chat so Reception/Manager can forward reference files securely
  useEffect(() => {
    if (!chat) return;
    apiRequest<{ messages: ChatMessage[] }>(`/api/chats/${chat.id}/messages`)
      .then((res) => {
        const collected: AttachmentItem[] = [];
        const seen = new Set<string>();
        for (const msg of res.messages) {
          for (const att of msg.attachments || []) {
            if (att.attachment_kind !== 'payment_proof' && !seen.has(att.id)) {
              seen.add(att.id);
              collected.push(att);
            }
          }
        }
        setChatAttachments(collected);
      })
      .catch(() => {});
  }, [chat?.id]);

  const toggleAttachment = (attId: string) => {
    setSelectedAttachmentIds((prev) =>
      prev.includes(attId) ? prev.filter((id) => id !== attId) : [...prev, attId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignedWorkerId) {
      setError('Please select the graphic designer or photographer assigned to this private job card.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ job: JobCard }>('/api/jobs', {
        method: 'POST',
        body: JSON.stringify({
          cardType,
          chatId: chat?.id || null,
          clientId: chat?.client_id || null,
          clientName,
          assignedWorkerId,
          jobDate,
          jobTitle,
          sizeSpec: cardType === 'design' ? sizeSpec : null,
          offeredTime: cardType === 'design' ? offeredTime : null,
          dueTime: cardType === 'design' ? dueTime : null,
          description,
          photoCount: cardType === 'photography' && photoCount ? Number(photoCount) : null,
          agreedPriceRwf: Number(agreedPriceRwf || 0),
          amountPaidRwf: Number(amountPaidRwf || 0),
          isUrgent,
          forwardAttachmentIds: selectedAttachmentIds,
        }),
      });
      onCreated(res.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create job card.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 text-[#111315] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#111315]">Create &amp; Assign Job Card</h3>
            <p className="text-[11px] text-stone-500">
              Automatically creates an isolated private job chat strictly with the assigned employee and reception.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => setCardType('design')}
            className={`rounded-md py-1.5 text-xs font-medium cursor-pointer ${
              cardType === 'design' ? 'bg-white text-[#111315] shadow-sm' : 'text-stone-600'
            }`}
          >
            Design Job Card
          </button>
          <button
            type="button"
            onClick={() => setCardType('photography')}
            className={`rounded-md py-1.5 text-xs font-medium cursor-pointer ${
              cardType === 'photography' ? 'bg-white text-[#111315] shadow-sm' : 'text-stone-600'
            }`}
          >
            Photography Job Card
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-700">Client Name</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Gabriel"
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700">Date</label>
              <input
                type="date"
                required
                value={jobDate}
                onChange={(e) => setJobDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700">Job Title / Service</label>
            <input
              type="text"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder={cardType === 'design' ? 'Printing poster' : 'Studio portrait shoot'}
              className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          {cardType === 'design' ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700">Size</label>
                  <input
                    type="text"
                    value={sizeSpec}
                    onChange={(e) => setSizeSpec(e.target.value)}
                    placeholder="10m x 5m"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700">Offered Time</label>
                  <input
                    type="time"
                    value={offeredTime}
                    onChange={(e) => setOfferedTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700">To End</label>
                  <input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700">Instructions / Material Specs</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Sticker glossy, finish edges, color brief..."
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-stone-700">Number of Photos (editable after shoot)</label>
                <input
                  type="number"
                  min={0}
                  value={photoCount}
                  onChange={(e) => setPhotoCount(e.target.value)}
                  placeholder="10"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700">Instructions / Notes</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Studio backdrop / delivery preference"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          {/* Assigned Employee + Private Scope */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-teal-950">
                Assign Employee * (Private Job Chat)
              </label>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-800">
                <Lock className="h-3 w-3" /> Private to assigned staff
              </span>
            </div>
            <select
              required
              value={assignedWorkerId}
              onChange={(e) => setAssignedWorkerId(e.target.value)}
              className="w-full rounded-lg border border-teal-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select designer or photographer...</option>
              {staffWorkers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.worker_category_name || 'Staff'}) — {w.is_available ? 'Available' : 'Busy'}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-teal-900/80">
              Only this selected employee, receptionists, and the admin will see this job card and its private chat.
            </p>
          </div>

          {/* Forward Client Reference Files */}
          {chatAttachments.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-stone-800">
                <Paperclip className="h-3.5 w-3.5 text-stone-600" />
                Forward Client Reference Files into Private Job Chat
              </p>
              <div className="max-h-28 space-y-1.5 overflow-y-auto">
                {chatAttachments.map((att) => (
                  <label
                    key={att.id}
                    className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs cursor-pointer hover:bg-stone-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedAttachmentIds.includes(att.id)}
                      onChange={() => toggleAttachment(att.id)}
                    />
                    <span className="truncate font-medium text-[#111315]">{att.original_name}</span>
                    <span className="ml-auto font-mono text-[10px] text-stone-500 shrink-0">
                      {(att.size_bytes / 1024).toFixed(0)} KB
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Money fields — only visible to Reception/Manager; stripped for workers */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-stone-50 p-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-700">Agreed Price (RWF — hidden from workers)</label>
              <input
                type="number"
                min={0}
                value={agreedPriceRwf}
                onChange={(e) => setAgreedPriceRwf(e.target.value)}
                placeholder="10000"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700">Amount Paid (RWF)</label>
              <input
                type="number"
                min={0}
                value={amountPaidRwf}
                onChange={(e) => setAmountPaidRwf(e.target.value)}
                placeholder="0"
                className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-red-700 cursor-pointer">
            <input type="checkbox" checked={isUrgent} onChange={(e) => setIsUrgent(e.target.checked)} />
            Flag as Urgent / Tight Deadline (notifies assigned employee immediately)
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#0E5D2D] px-5 py-2 text-xs font-semibold text-white hover:bg-[#094722] cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Creating Private Job...' : 'Create & Send Private Job Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
