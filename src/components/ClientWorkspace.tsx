import React, { useEffect, useState } from 'react';
import { ArrowLeft, Globe, MessageSquare, Package, Plus, Settings } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { copy } from '../lib/i18n';
import { realtimeClient } from '../lib/ws';
import type { ChatThread, CompanyInfo, JobCard, Language, UserProfile } from '../types';
import { ChatPanel } from './ChatPanel';
import { ClientSettingsPanel } from './ClientSettingsPanel';
import { CompanyLogo } from './CompanyLogo';

interface ClientWorkspaceProps {
  user: UserProfile;
  company: CompanyInfo | null;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  onUserUpdated: (user: UserProfile) => void;
  initialChatId?: string | null;
  onBackToStorefront: () => void;
  onLogout: () => void;
}

export const ClientWorkspace: React.FC<ClientWorkspaceProps> = ({
  user,
  company,
  lang,
  onChangeLang,
  onUserUpdated,
  initialChatId,
  onBackToStorefront,
  onLogout,
}) => {
  const t = copy[lang];
  const [clientTab, setClientTab] = useState<'conversations' | 'settings'>('conversations');
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [jobs, setJobs] = useState<JobCard[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(initialChatId || null);
  const [startingDirect, setStartingDirect] = useState(false);

  const loadData = async () => {
    const [chatRes, jobRes] = await Promise.all([
      apiRequest<{ chats: ChatThread[] }>('/api/chats'),
      apiRequest<{ jobs: JobCard[] }>('/api/jobs'),
    ]);
    setChats(chatRes.chats);
    setJobs(jobRes.jobs);
    if (!activeChatId && chatRes.chats.length > 0) {
      setActiveChatId(chatRes.chats[0].id);
    }
  };

  useEffect(() => {
    loadData().catch(() => {});
  }, []);

  useEffect(() => {
    if (initialChatId) {
      setActiveChatId(initialChatId);
      setClientTab('conversations');
      loadData().catch(() => {});
    }
  }, [initialChatId]);

  useEffect(() => {
    const unsub = realtimeClient.subscribe((evt) => {
      if (
        evt.type === 'chat:created' ||
        evt.type === 'job:created' ||
        evt.type === 'job:updated' ||
        evt.type === 'payment:verified' ||
        evt.type === 'message:new' ||
        evt.type === 'chat:read'
      ) {
        loadData().catch(() => {});
      }
    });
    return unsub;
  }, []);

  const handleStartDirectChat = async () => {
    setStartingDirect(true);
    try {
      const res = await apiRequest<{ chat: ChatThread }>('/api/chats/direct', {
        method: 'POST',
        body: JSON.stringify({ lang }),
      });
      await loadData();
      setActiveChatId(res.chat.id);
      setClientTab('conversations');
    } finally {
      setStartingDirect(false);
    }
  };

  const activeChat = chats.find((c) => c.id === activeChatId) || chats[0] || null;
  const totalUnread = chats.reduce((acc, c) => acc + (c.unread_count || 0), 0);
  const initials = (user.name || 'CL')
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#111315]">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToStorefront}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-[#111315] cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{lang === 'rw' ? 'Subira ku Iduka' : 'Back to Storefront'}</span>
            </button>
            <span className="text-stone-300">|</span>
            <CompanyLogo className="h-9 w-auto" />
            <span className="font-display text-xs sm:text-sm font-semibold truncate">
              {company?.name || 'ONE AND ONLY DESIGNERS GROUP LTD'}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Portal Tab Switcher */}
            <div className="flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 p-1">
              <button
                type="button"
                onClick={() => setClientTab('conversations')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  clientTab === 'conversations'
                    ? 'bg-[#0E5D2D] text-white shadow-sm'
                    : 'text-stone-600 hover:text-[#111315]'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>{lang === 'rw' ? 'Ibiganiro' : 'Conversations'}</span>
                {totalUnread > 0 && (
                  <span className="rounded-full bg-white/25 px-1.5 text-[10px] font-mono tabular-nums">
                    {totalUnread}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setClientTab('settings')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  clientTab === 'settings'
                    ? 'bg-[#0E5D2D] text-white shadow-sm'
                    : 'text-stone-600 hover:text-[#111315]'
                }`}
              >
                <Settings className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{lang === 'rw' ? 'Konti Yanjye' : 'Account Settings'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onChangeLang(lang === 'en' ? 'rw' : 'en')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="h-3.5 w-3.5" />
              {lang === 'en' ? 'RW' : 'EN'}
            </button>

            <button
              type="button"
              onClick={() => setClientTab('settings')}
              title={user.name}
              className="flex items-center gap-2 rounded-full border border-stone-200 bg-stone-50 py-1 pl-1 pr-2.5 hover:bg-stone-100 cursor-pointer"
            >
              <div className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-[11px] font-bold text-[#0E5D2D] shrink-0">
                {user.avatar_url ? (
                  <img src={user.avatar_url} alt={user.name} className="h-full w-full object-cover" />
                ) : (
                  initials
                )}
              </div>
              <span className="hidden md:inline text-xs font-medium text-[#111315] max-w-[120px] truncate">
                {user.name}
              </span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-medium hover:bg-stone-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {clientTab === 'settings' ? (
          <ClientSettingsPanel
            user={user}
            lang={lang}
            onChangeLang={onChangeLang}
            onUserUpdated={onUserUpdated}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-4">
              <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-[#111315] flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-[#0E5D2D]" />
                    {lang === 'rw' ? 'Ibiganiro na Reception' : 'Reception Conversations'}
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={startingDirect}
                      onClick={handleStartDirectChat}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0E5D2D] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#094722] cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="h-3 w-3" />
                      {lang === 'rw' ? 'Vugana Natwe' : 'Chat with Team'}
                    </button>
                    <button
                      type="button"
                      onClick={onBackToStorefront}
                      className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                    >
                      {lang === 'rw' ? 'Serivisi' : 'Catalog'}
                    </button>
                  </div>
                </div>

                {chats.length === 0 ? (
                  <div className="mt-4 rounded-xl border border-dashed border-stone-200 bg-stone-50/70 p-4 text-center">
                    <p className="text-xs text-stone-600">
                      {lang === 'rw'
                        ? 'Kanda "Vugana Natwe" utangire ikiganiro ako kanya cyangwa uhitemo igicuruzwa.'
                        : 'Click "Chat with Team" above to message reception directly, or select any product on our storefront.'}
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 space-y-2 max-h-[340px] overflow-y-auto">
                    {chats.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveChatId(c.id)}
                        className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          activeChat?.id === c.id
                            ? 'border-[#0E5D2D] bg-emerald-50/70'
                            : 'border-stone-200 bg-white hover:bg-stone-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#111315] truncate">{c.title}</p>
                          {(c.unread_count || 0) > 0 && (
                            <span className="rounded-full bg-[#0E5D2D] px-1.5 py-0.5 text-[10px] font-mono font-bold text-white shrink-0">
                              {c.unread_count}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-stone-500 truncate">
                          {c.last_message_preview ||
                            (lang === 'rw' ? c.item_title_rw : c.item_title_en) ||
                            'Direct inquiry with reception'}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                <h2 className="font-display text-sm font-semibold text-[#111315] flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#0E5D2D]" />
                  {t.clientOrdersTitle}
                </h2>

                {jobs.length === 0 ? (
                  <p className="mt-3 text-xs text-stone-500">
                    {lang === 'rw'
                      ? 'Nta fishi y’akazi irakorwa. Reception izayikora nimara kumvikana.'
                      : 'Your job cards and payment balances will appear here once reception opens your order.'}
                  </p>
                ) : (
                  <div className="mt-3 space-y-3">
                    {jobs.map((j) => (
                      <div key={j.id} className="rounded-xl border border-stone-200 p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-semibold tabular-nums">{j.job_number}</span>
                          <span className="font-semibold text-[#0E5D2D]">{j.status}</span>
                        </div>
                        <p className="mt-1 font-medium text-[#111315]">{j.job_title}</p>
                        <div className="mt-2 flex justify-between font-mono text-[11px] tabular-nums text-stone-600">
                          <span>Agreed: {(j.agreed_price_rwf || 0).toLocaleString()} RWF</span>
                          <span>Balance: {(j.balance_rwf || 0).toLocaleString()} RWF</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="lg:col-span-8">
              <ChatPanel
                chat={activeChat}
                user={user}
                company={company}
                darkMode={(user.theme_preference || 'light') === 'dark'}
                onUserUpdated={onUserUpdated}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
