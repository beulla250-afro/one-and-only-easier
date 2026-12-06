import React, { useEffect, useState } from 'react';
import { Camera, Check, Flag, MapPin, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { realtimeClient } from '../lib/ws';
import type { FieldEntry, UserRole } from '../types';

interface FieldPanelProps {
  viewerRole: UserRole;
  darkMode?: boolean;
  accent?: 'plum' | 'teal';
}

export const FieldPanel: React.FC<FieldPanelProps> = ({ viewerRole, darkMode = false, accent = 'plum' }) => {
  const [entries, setEntries] = useState<FieldEntry[]>([]);
  const [workDate, setWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState('');
  const [clientOrEvent, setClientOrEvent] = useState('');
  const [imagesCaptured, setImagesCaptured] = useState('');
  const [videosCaptured, setVideosCaptured] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadEntries = async () => {
    const res = await apiRequest<{ entries: FieldEntry[] }>('/api/field');
    setEntries(res.entries);
  };

  useEffect(() => {
    loadEntries().catch(() => {});
  }, []);

  useEffect(() => {
    const unsub = realtimeClient.subscribe((evt) => {
      if (evt.type === 'field:created' || evt.type === 'field:updated') {
        loadEntries().catch(() => {});
      }
    });
    return unsub;
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/field', {
        method: 'POST',
        body: JSON.stringify({
          workDate,
          location,
          clientOrEvent,
          imagesCaptured: Number(imagesCaptured || 0),
          videosCaptured: Number(videosCaptured || 0),
          notes,
        }),
      });
      setLocation('');
      setClientOrEvent('');
      setImagesCaptured('');
      setVideosCaptured('');
      setNotes('');
      setMessage('Field shoot logged. Reception has been notified and this entry is in the Studio Report.');
      await loadEntries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log field work.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleManagerStatus = async (entryId: string, status: 'approved' | 'flagged') => {
    await apiRequest(`/api/field/${entryId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadEntries();
  };

  const handleManagerDelete = async (entryId: string) => {
    await apiRequest(`/api/field/${entryId}`, { method: 'DELETE' });
    await loadEntries();
  };

  const cardClass = darkMode
    ? 'rounded-2xl border border-white/10 bg-[#141219] p-5 text-stone-100'
    : 'rounded-xl border border-stone-200 bg-white p-5 text-[#111315]';

  const inputClass = darkMode
    ? 'mt-1 w-full rounded-lg border border-white/15 bg-[#0E0D12] px-3 py-2 text-sm text-white placeholder:text-stone-500 focus:border-[#C7A6C7] focus:outline-none min-h-[44px]'
    : 'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-[#111315] focus:border-blue-700 focus:outline-none min-h-[44px]';

  return (
    <div className="space-y-6">
      {(viewerRole === 'worker' || viewerRole === 'manager') && (
        <section className={cardClass}>
          <div className="flex items-center justify-between border-b pb-3 border-current/10">
            <div>
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Camera className={`h-4 w-4 ${accent === 'teal' ? 'text-[#2EA5AF]' : 'text-[#C7A6C7]'}`} />
                Log Outside Field Work
              </h2>
              <p className={`mt-0.5 text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
                Record outside shoots from any phone. Reception receives the entry automatically (no money fields).
              </p>
            </div>
          </div>

          {error && (
            <div className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}
          {message && (
            <div className="mt-3 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-500">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium opacity-80">Work Date</label>
                <input
                  type="date"
                  required
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-80">Location</label>
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Kigali Convention Centre"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-80">Client or Event</label>
                <input
                  type="text"
                  required
                  value={clientOrEvent}
                  onChange={(e) => setClientOrEvent(e.target.value)}
                  placeholder="Wedding / Gala / Brand Shoot"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium opacity-80">Images Captured</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={imagesCaptured}
                  onChange={(e) => setImagesCaptured(e.target.value)}
                  placeholder="240"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-80">Videos Captured</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={videosCaptured}
                  onChange={(e) => setVideosCaptured(e.target.value)}
                  placeholder="18"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium opacity-80">Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="2 cameras + drone"
                  className={inputClass}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`min-h-[44px] rounded-lg px-5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? accent === 'teal'
                    ? 'bg-[#2EA5AF] text-[#081214] hover:bg-[#3cb9c4]'
                    : 'bg-[#C7A6C7] text-[#0B0A0E] hover:bg-[#d8bdd8]'
                  : 'bg-blue-700 text-white hover:bg-blue-800'
              }`}
            >
              {submitting ? 'Submitting...' : 'Submit Field Entry'}
            </button>
          </form>
        </section>
      )}

      <section className={cardClass}>
        <h3 className="font-display text-sm font-semibold">
          {viewerRole === 'worker' ? 'Your Field Logs' : `All Field Logs (${entries.length})`}
        </h3>

        {entries.length === 0 ? (
          <p className={`mt-4 text-xs ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
            No field entries logged yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-current/10">
            {entries.map((entry) => (
              <div key={entry.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono tabular-nums font-semibold">{entry.work_date}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium">{entry.client_or_event}</span>
                    <span aria-hidden="true">·</span>
                    <span className={`inline-flex items-center gap-1 ${darkMode ? 'text-stone-400' : 'text-stone-500'}`}>
                      <MapPin className="h-3 w-3" />
                      {entry.location}
                    </span>
                  </div>
                  <div className={`mt-1 flex flex-wrap items-center gap-3 text-xs ${darkMode ? 'text-stone-400' : 'text-stone-600'}`}>
                    <span>{entry.worker_name}</span>
                    <span className="font-mono tabular-nums">{entry.images_captured} images</span>
                    <span className="font-mono tabular-nums">{entry.videos_captured} videos</span>
                    {entry.notes && <span>· {entry.notes}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-xs font-semibold capitalize ${
                      entry.status === 'approved'
                        ? 'text-emerald-500'
                        : entry.status === 'flagged'
                        ? 'text-red-400'
                        : 'text-amber-500'
                    }`}
                  >
                    {entry.status}
                  </span>

                  {viewerRole === 'manager' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleManagerStatus(entry.id, 'approved')}
                        title="Approve field entry"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 hover:bg-emerald-500/20 text-emerald-400 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleManagerStatus(entry.id, 'flagged')}
                        title="Flag field entry"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 hover:bg-amber-500/20 text-amber-400 cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleManagerDelete(entry.id)}
                        title="Delete field entry"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 hover:bg-red-500/20 text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
