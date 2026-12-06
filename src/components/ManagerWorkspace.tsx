import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bell,
  Briefcase,
  Camera,
  FileBarChart2,
  Globe,
  Image as ImageIcon,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { realtimeClient } from '../lib/ws';
import type {
  ChatThread,
  CompanyInfo,
  JobCard,
  JobStatus,
  ManagerOverviewPayload,
  NotificationItem,
  PromotionItem,
  StaffMember,
  UserProfile,
  WorkerCategory,
} from '../types';
import { ChatPanel } from './ChatPanel';
import { CompanyLogo } from './CompanyLogo';
import { FieldPanel } from './FieldPanel';
import { JobCardBadge } from './JobCardBadge';
import { JobCardModal } from './JobCardModal';
import { PaymentModal } from './PaymentModal';
import { ReportsPanel } from './ReportsPanel';

interface ManagerWorkspaceProps {
  user: UserProfile;
  company: CompanyInfo | null;
  onUserUpdated?: (user: UserProfile) => void;
  onCompanyUpdated: (company: CompanyInfo) => void;
  onWebsiteUpdated?: () => void;
  onBackToStorefront: () => void;
  onLogout: () => void;
}

interface AuditPayload {
  messageLogs: Array<{
    id: string;
    action: string;
    actor_name: string;
    previous_body: string;
    new_body: string | null;
    created_at: number;
  }>;
  jobLogs: Array<{
    id: string;
    job_number: string | null;
    actor_name: string;
    action: string;
    changes_json: string;
    created_at: number;
  }>;
}

interface SettingsPayload {
  company: CompanyInfo & { ai_active_from: string | null; ai_active_until: string | null };
  catalogPrices: Array<{
    id: string;
    department: string;
    title_en: string;
    title_rw: string;
    ai_fixed_price_rwf: number | null;
  }>;
}

export const ManagerWorkspace: React.FC<ManagerWorkspaceProps> = ({
  user,
  company,
  onUserUpdated,
  onCompanyUpdated,
  onWebsiteUpdated,
  onBackToStorefront,
  onLogout,
}) => {
  const [nav, setNav] = useState<
    'dashboard' | 'reports' | 'chats' | 'jobs' | 'field' | 'staff' | 'website' | 'settings'
  >('dashboard');
  const [jobFilter, setJobFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'completed'>('all');
  const [period, setPeriod] = useState<'1d' | '7d' | '30d' | 'all'>('30d');
  const [watchlistTab, setWatchlistTab] = useState<'reception' | 'workers' | 'logins'>('reception');
  const [searchQuery, setSearchQuery] = useState('');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const [overview, setOverview] = useState<ManagerOverviewPayload | null>(null);
  const [chats, setChats] = useState<ChatThread[]>([]);
  const [jobs, setJobs] = useState<JobCard[]>([]);
  const [workers, setWorkers] = useState<StaffMember[]>([]);
  const [categories, setCategories] = useState<WorkerCategory[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditPayload | null>(null);
  const [settingsData, setSettingsData] = useState<SettingsPayload | null>(null);
  const [promotionsList, setPromotionsList] = useState<PromotionItem[]>([]);

  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [showNotifDrawer, setShowNotifDrawer] = useState(false);
  const [showJobModal, setShowJobModal] = useState(false);
  const [paymentJob, setPaymentJob] = useState<JobCard | null>(null);

  // Reception QA review form
  const [reviewRecId, setReviewRecId] = useState('');
  const [reviewRating, setReviewRating] = useState('5');
  const [reviewNote, setReviewNote] = useState('');

  // New category & staff forms
  const [newCatName, setNewCatName] = useState('');
  const [newCatTemplate, setNewCatTemplate] = useState<'design' | 'photography' | 'custom'>('custom');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'worker' | 'receptionist' | 'manager'>('worker');
  const [staffCatId, setStaffCatId] = useState('');
  const [staffDeskFocus, setStaffDeskFocus] = useState<'studio' | 'design' | 'both'>('both');
  const [staffFeedback, setStaffFeedback] = useState<string | null>(null);

  // Settings form state
  const [cfgName, setCfgName] = useState('');
  const [cfgLocation, setCfgLocation] = useState('');
  const [cfgMomo, setCfgMomo] = useState('');
  const [cfgAirtel, setCfgAirtel] = useState('');
  const [cfgFallbackPhone, setCfgFallbackPhone] = useState('');
  const [cfgEditMinutes, setCfgEditMinutes] = useState('60');
  const [cfgAiEnabled, setCfgAiEnabled] = useState(false);
  const [cfgStrictLogin, setCfgStrictLogin] = useState(false);
  const [cfgPrices, setCfgPrices] = useState<Record<string, string>>({});
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  // Website cover photos & promotions state
  const [designCoverInput, setDesignCoverInput] = useState('');
  const [cinemaCoverInput, setCinemaCoverInput] = useState('');
  const [websiteMsg, setWebsiteMsg] = useState<string | null>(null);
  const [uploadingImageKey, setUploadingImageKey] = useState<string | null>(null);

  const [promoHeadlineEn, setPromoHeadlineEn] = useState('');
  const [promoEyebrowEn, setPromoEyebrowEn] = useState('LIMITED SEASON OFFER');
  const [promoHighlightEn, setPromoHighlightEn] = useState('15% OFF');
  const [promoAnnouncementEn, setPromoAnnouncementEn] = useState('');
  const [promoHeadlineRw, setPromoHeadlineRw] = useState('');
  const [promoAnnouncementRw, setPromoAnnouncementRw] = useState('');
  const [promoTargetDept, setPromoTargetDept] = useState<'design' | 'studio'>('studio');
  const [promoImageUrl, setPromoImageUrl] = useState('/src/assets/images/service_portrait_studio_1796496174337.jpg');

  const loadAll = async (selectedPeriod = period) => {
    const [ov, ch, jb, wk, ntf, aud, stg, prm] = await Promise.all([
      apiRequest<ManagerOverviewPayload>(`/api/manager/overview?period=${selectedPeriod}`),
      apiRequest<{ chats: ChatThread[] }>('/api/chats'),
      apiRequest<{ jobs: JobCard[] }>('/api/jobs'),
      apiRequest<{ workers: StaffMember[]; categories: WorkerCategory[] }>('/api/workers'),
      apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
      apiRequest<AuditPayload>('/api/manager/audit-logs'),
      apiRequest<SettingsPayload>('/api/manager/settings'),
      apiRequest<{ promotions: PromotionItem[] }>('/api/manager/promotions'),
    ]);
    setOverview(ov);
    setChats(ch.chats);
    setJobs(jb.jobs);
    setWorkers(wk.workers);
    setCategories(wk.categories);
    setNotifications(ntf.notifications);
    setAuditLogs(aud);
    setSettingsData(stg);
    setPromotionsList(prm.promotions || []);

    if (!activeChatId && ch.chats.length > 0) {
      setActiveChatId(ch.chats[0].id);
    }
    if (!staffCatId && wk.categories.length > 0) {
      setStaffCatId(wk.categories[0].id);
    }
    if (ov.receptionPerformance.receptionists.length > 0 && !reviewRecId) {
      setReviewRecId(ov.receptionPerformance.receptionists[0].id);
    }

    setCfgName(stg.company.name);
    setCfgLocation(stg.company.location);
    setCfgMomo(stg.company.momo_pay_code || '');
    setCfgAirtel(stg.company.airtel_pay_code || '');
    setCfgFallbackPhone(stg.company.fallback_phone || '');
    setCfgEditMinutes(String(stg.company.edit_window_minutes || 60));
    setCfgAiEnabled(stg.company.ai_enabled === 1);
    setCfgStrictLogin(stg.company.strict_login_only === 1);
    setDesignCoverInput(
      stg.company.design_cover_url || '/src/assets/images/service_graphic_branding_1796496175519.jpg'
    );
    setCinemaCoverInput(
      stg.company.cinema_cover_url || '/src/assets/images/service_event_photography_1796496175557.jpg'
    );
    const priceMap: Record<string, string> = {};
    for (const item of stg.catalogPrices) {
      priceMap[item.id] = item.ai_fixed_price_rwf !== null ? String(item.ai_fixed_price_rwf) : '';
    }
    setCfgPrices(priceMap);
  };

  useEffect(() => {
    loadAll(period).catch(() => {});
  }, [period]);

  useEffect(() => {
    const unsub = realtimeClient.subscribe((evt) => {
      if (
        evt.type === 'job:created' ||
        evt.type === 'job:updated' ||
        evt.type === 'payment:verified' ||
        evt.type === 'field:created' ||
        evt.type === 'report:updated' ||
        evt.type === 'notification:new' ||
        evt.type === 'message:new' ||
        evt.type === 'chat:read'
      ) {
        loadAll(period).catch(() => {});
      }
    });
    return unsub;
  }, [period]);

  const firstName = user.name.split(' ')[0];
  const unreadCount = notifications.filter((n) => n.is_read === 0).length;

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffFeedback(null);
    try {
      await apiRequest('/api/manager/worker-categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName, jobCardTemplate: newCatTemplate }),
      });
      setNewCatName('');
      setStaffFeedback(`Added worker category "${newCatName}".`);
      await loadAll();
    } catch (err) {
      setStaffFeedback(err instanceof Error ? err.message : 'Failed to create category.');
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffFeedback(null);
    try {
      await apiRequest('/api/manager/staff', {
        method: 'POST',
        body: JSON.stringify({
          name: staffName,
          email: staffEmail,
          phone: staffPhone,
          password: staffPassword,
          role: staffRole,
          workerCategoryId: staffRole === 'worker' ? staffCatId : null,
          deskFocus: staffRole === 'receptionist' ? staffDeskFocus : null,
        }),
      });
      setStaffName('');
      setStaffEmail('');
      setStaffPhone('');
      setStaffPassword('');
      setStaffFeedback('Staff account created successfully.');
      await loadAll();
    } catch (err) {
      setStaffFeedback(err instanceof Error ? err.message : 'Failed to create staff.');
    }
  };

  const handleToggleLock = async (member: StaffMember) => {
    await apiRequest(`/api/manager/staff/${member.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isLocked: member.is_locked === 0 }),
    });
    await loadAll();
  };

  const handleDeleteStaff = async (member: StaffMember) => {
    await apiRequest(`/api/manager/staff/${member.id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewRecId || !reviewNote.trim()) return;
    await apiRequest('/api/manager/reception-reviews', {
      method: 'POST',
      body: JSON.stringify({
        receptionistId: reviewRecId,
        rating: Number(reviewRating),
        note: reviewNote.trim(),
      }),
    });
    setReviewNote('');
    await loadAll();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsSavedMsg(null);
    const catalogPrices = Object.entries(cfgPrices).map(([id, val]) => ({
      id,
      aiFixedPriceRwf: val.trim() === '' ? null : Number(val),
    }));
    const res = await apiRequest<{ company: CompanyInfo }>('/api/manager/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        name: cfgName,
        location: cfgLocation,
        momoPayCode: cfgMomo,
        airtelPayCode: cfgAirtel,
        fallbackPhone: cfgFallbackPhone,
        editWindowMinutes: Number(cfgEditMinutes || 60),
        aiEnabled: cfgAiEnabled,
        strictLoginOnly: cfgStrictLogin,
        catalogPrices,
      }),
    });
    onCompanyUpdated(res.company);
    setSettingsSavedMsg('Company settings, login policy, and AI catalog prices updated.');
    await loadAll();
  };

  const handleUploadWebsiteImage = async (file: File, target: 'designCover' | 'cinemaCover' | 'promo') => {
    setWebsiteMsg(null);
    setUploadingImageKey(target);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ url: string }>('/api/manager/website/upload-image', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'image/jpeg',
          dataBase64: dataUrl,
        }),
      });
      if (target === 'designCover') setDesignCoverInput(res.url);
      if (target === 'cinemaCover') setCinemaCoverInput(res.url);
      if (target === 'promo') setPromoImageUrl(res.url);
      setWebsiteMsg('Image uploaded cleanly. Save or publish below to apply it to the live website.');
    } catch (err) {
      setWebsiteMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImageKey(null);
    }
  };

  const handleSaveCovers = async (e: React.FormEvent) => {
    e.preventDefault();
    setWebsiteMsg(null);
    const res = await apiRequest<{ company: CompanyInfo }>('/api/manager/website/covers', {
      method: 'PATCH',
      body: JSON.stringify({
        designCoverUrl: designCoverInput,
        cinemaCoverUrl: cinemaCoverInput,
      }),
    });
    onCompanyUpdated(res.company);
    onWebsiteUpdated?.();
    setWebsiteMsg('Public website cover photos updated live!');
    await loadAll();
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setWebsiteMsg(null);
    await apiRequest('/api/manager/promotions', {
      method: 'POST',
      body: JSON.stringify({
        eyebrowEn: promoEyebrowEn,
        eyebrowRw: promoEyebrowEn,
        headlineEn: promoHeadlineEn,
        headlineRw: promoHeadlineRw || promoHeadlineEn,
        highlightText: promoHighlightEn,
        announcementEn: promoAnnouncementEn,
        announcementRw: promoAnnouncementRw || promoAnnouncementEn,
        bannerImageUrl: promoImageUrl,
        targetDepartment: promoTargetDept,
        isActive: true,
      }),
    });
    setPromoHeadlineEn('');
    setPromoHeadlineRw('');
    setPromoAnnouncementEn('');
    setPromoAnnouncementRw('');
    onWebsiteUpdated?.();
    setWebsiteMsg('New promotion published to the public website!');
    await loadAll();
  };

  const handleTogglePromoActive = async (promo: PromotionItem) => {
    await apiRequest(`/api/manager/promotions/${promo.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: promo.is_active === 0 }),
    });
    onWebsiteUpdated?.();
    await loadAll();
  };

  const handleDeletePromo = async (promoId: string) => {
    await apiRequest(`/api/manager/promotions/${promoId}`, { method: 'DELETE' });
    onWebsiteUpdated?.();
    await loadAll();
  };

  const handleTickFinished = async (jobId: string) => {
    await apiRequest(`/api/jobs/${jobId}/tick-finished`, { method: 'POST' });
    await loadAll();
  };

  const handleUpdateJobStatus = async (jobId: string, status: JobStatus, extra?: Record<string, unknown>) => {
    await apiRequest(`/api/jobs/${jobId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...extra }),
    });
    await loadAll();
  };

  const handleSendUrgent = async (jobId: string) => {
    await apiRequest(`/api/jobs/${jobId}/remind`, { method: 'POST' });
    await loadAll();
  };

  // SVG Area Chart Calculations
  const series = overview?.series || [];
  const maxVal = Math.max(10, ...series.map((s) => Math.max(s.revenueRwf, s.received * 1000)));
  const chartW = 760;
  const chartH = 190;
  const padX = 24;
  const padY = 18;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;

  const points = series.map((s, idx) => {
    const x = series.length <= 1 ? padX + innerW / 2 : padX + (idx / (series.length - 1)) * innerW;
    const metric = s.revenueRwf > 0 ? s.revenueRwf : s.received * 1000;
    const y = padY + innerH - (metric / maxVal) * innerH;
    return { x, y, item: s };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';
  const activePt = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : points[Math.floor(points.length / 2)];

  const filteredChats = chats.filter(
    (c) => !searchQuery.trim() || c.title.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredJobs = jobs.filter((j) => {
    const matchesSearch =
      !searchQuery.trim() ||
      j.job_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      j.client_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      j.job_title.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    if (jobFilter === 'pending') return j.status === 'Quoted' || j.status === 'In progress' || j.status === 'Client review';
    if (jobFilter === 'approved') return j.status === 'Paid';
    if (jobFilter === 'rejected') return j.status === 'Rejected';
    if (jobFilter === 'completed') return j.status === 'Finished' || j.status === 'Printed' || j.status === 'Delivered';
    return true;
  });

  const activeChat = chats.find((c) => c.id === activeChatId) || filteredChats[0] || null;
  const workmateChats = chats.filter((c) => c.chat_type === 'workmate');

  return (
    <div className="min-h-screen bg-[#09080C] text-stone-100 flex flex-col lg:flex-row">
      {/* Left Sidebar (matching dark obsidian & plum active highlight) */}
      <aside className="w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0D0C11] flex flex-col justify-between p-4">
        <div>
          <div className="flex items-center gap-2.5 px-2 py-2">
            <CompanyLogo className="h-8 w-auto" darkBackground />
            <span className="font-display text-xs font-semibold tracking-tight text-white truncate">
              {company?.name || 'ONE AND ONLY DESIGNERS GROUP LTD'}
            </span>
          </div>

          <nav className="mt-6 flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {(
              [
                ['dashboard', 'Dashboard', Activity],
                ['website', 'Website & Promos', ImageIcon],
                ['reports', 'Reports & PDF', FileBarChart2],
                ['chats', 'Chats & Audit', MessageSquare],
                ['jobs', `Job Cards (${jobs.length})`, Briefcase],
                ['field', 'Field Logs', Camera],
                ['staff', 'Staff & Roles', Users],
              ] as const
            ).map(([key, label, Icon]) => {
              const active = nav === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setNav(key)}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-gradient-to-r from-[#A682A6]/35 via-[#A682A6]/15 to-transparent text-white border border-white/10'
                      : 'text-stone-400 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-[#DFC2DF]' : ''}`} />
                  {label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col gap-1 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => setNav('settings')}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-medium cursor-pointer ${
              nav === 'settings'
                ? 'bg-gradient-to-r from-[#A682A6]/35 via-[#A682A6]/15 to-transparent text-white border border-white/10'
                : 'text-stone-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <Settings className="h-4 w-4" />
            Settings
          </button>
          <button
            type="button"
            onClick={onBackToStorefront}
            className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-medium text-stone-400 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <Globe className="h-4 w-4" />
            Public Website
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-medium text-stone-400 hover:text-red-300 hover:bg-white/5 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Log out
          </button>
        </div>
      </aside>

      {/* Main Bento Canvas */}
      <div className="flex-1 min-w-0 p-5 sm:p-7">
        {/* Top Welcome & Account Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              Welcome, <span className="text-[#C7A6C7]">{firstName}</span>
            </h1>
            <p className="mt-0.5 text-xs text-stone-400">
              Here is your studio, design, reception, and visitor operations overview.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowNotifDrawer((v) => !v)}
              aria-label="Notifications"
              className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#141219] text-stone-300 hover:text-white cursor-pointer"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C7A6C7] px-1 text-[10px] font-bold text-[#09080C]">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setNav('settings')}
              aria-label="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#141219] text-stone-300 hover:text-white cursor-pointer"
            >
              <Settings className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2.5 rounded-full border border-white/10 bg-[#141219] py-1.5 pl-1.5 pr-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#C7A6C7]/25 text-xs font-semibold text-[#E8D5E8]">
                {firstName.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-medium text-white leading-tight">{user.name}</p>
                <p className="text-[10px] text-stone-400 leading-tight">{user.email}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Sub-Toolbar (Quick Section Switches + Search) */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 rounded-full bg-[#121117] border border-white/10 p-1 overflow-x-auto">
            {(
              [
                ['dashboard', 'Overview'],
                ['website', 'Website & Promos'],
                ['reports', 'Reports'],
                ['chats', 'Chats'],
                ['jobs', 'Job Cards'],
                ['staff', 'Staff'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setNav(key)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  nav === key
                    ? 'bg-gradient-to-r from-[#8E6F8E]/60 to-[#5E475E]/60 text-white border border-white/15'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search jobs, staff, or chats..."
              className="w-full rounded-full border border-white/10 bg-[#141219] py-2 pl-9 pr-4 text-xs text-white placeholder:text-stone-500 focus:border-[#C7A6C7] focus:outline-none"
            />
          </div>
        </div>

        {/* Notifications Slide Panel */}
        {showNotifDrawer && (
          <div className="mt-4 rounded-2xl border border-white/10 bg-[#141219] p-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-semibold text-white">Recent Alerts & Reports</span>
              <button
                type="button"
                onClick={() =>
                  apiRequest('/api/notifications/read-all', { method: 'POST' }).then(() => loadAll())
                }
                className="text-xs text-[#C7A6C7] hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            </div>
            <div className="mt-2 max-h-44 space-y-2 overflow-y-auto text-xs">
              {notifications.length === 0 ? (
                <p className="text-stone-500 py-2">No notifications yet.</p>
              ) : (
                notifications.slice(0, 8).map((n) => (
                  <div key={n.id} className="flex items-center justify-between gap-4 py-1">
                    <div>
                      <span className="font-medium text-white">{n.title}</span>
                      <span className="ml-2 text-stone-400">{n.body}</span>
                    </div>
                    <span className="font-mono text-[10px] text-stone-500 shrink-0">
                      {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 1: BENTO DASHBOARD OVERVIEW (Matching Attached Visual Style) */}
        {/* ================================================================ */}
        {nav === 'dashboard' && overview && (
          <div className="mt-6 space-y-5">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Left Column (2 Stacked Bento Cards) */}
              <div className="space-y-5 lg:col-span-4">
                {/* Total Revenue & Job Value */}
                <div className="rounded-2xl border border-white/10 bg-[#141219] p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-stone-300">Verified Intake</span>
                    <select
                      value={period}
                      onChange={(e) => setPeriod(e.target.value as typeof period)}
                      className="rounded-full border border-white/15 bg-[#0D0C11] px-3 py-1 text-[11px] font-mono text-stone-200 focus:outline-none cursor-pointer"
                    >
                      <option value="1d">Today</option>
                      <option value="7d">7D</option>
                      <option value="30d">30D</option>
                      <option value="all">All</option>
                    </select>
                  </div>
                  <p className="mt-4 font-mono text-3xl font-semibold tabular-nums text-white">
                    {overview.jobPerformance.totalPaidRwf.toLocaleString()} RWF
                  </p>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-stone-400 border-t border-white/10 pt-3">
                    <span>
                      Agreed:{' '}
                      <strong className="font-mono text-stone-200">
                        {overview.jobPerformance.totalAgreedRwf.toLocaleString()} RWF
                      </strong>
                    </span>
                    <span>
                      Balance:{' '}
                      <strong className="font-mono text-[#C7A6C7]">
                        {overview.jobPerformance.totalBalanceRwf.toLocaleString()} RWF
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Plum Radial Glow Feature Card */}
                <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#141219] p-5">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-[radial-gradient(ellipse_at_bottom,rgba(199,166,199,0.28),transparent_72%)]"
                  />
                  <div className="relative">
                    <h2 className="font-display text-base font-semibold text-white">
                      Studio Policy & AI Controls
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-stone-400">
                      Edit window is set to{' '}
                      <span className="font-mono text-stone-200">
                        {settingsData?.company.edit_window_minutes || 60} mins
                      </span>
                      . AI Receptionist is currently{' '}
                      <span className="text-stone-200">
                        {settingsData?.company.ai_enabled ? 'Active' : 'Off (Stage 3)'}
                      </span>
                      .
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setNav('settings')}
                        className="rounded-full bg-[#B992B9] px-4 py-2 text-xs font-semibold text-[#0B0A0E] hover:bg-[#cca9cc] transition-colors cursor-pointer"
                      >
                        Configure Rules & AI Prices
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Middle Column (Reception & Staff Watchlist) */}
              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 lg:col-span-4 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-semibold text-white">Team Watchlist</h2>
                    <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#0D0C11] p-0.5 text-[11px]">
                      {(
                        [
                          ['reception', 'Reception'],
                          ['workers', 'Workers'],
                          ['logins', 'Logins'],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setWatchlistTab(k)}
                          className={`rounded-full px-2.5 py-1 cursor-pointer ${
                            watchlistTab === k ? 'bg-white text-[#0B0A0E] font-semibold' : 'text-stone-400'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {watchlistTab === 'reception' && (
                    <div className="mt-4 space-y-3">
                      {overview.receptionPerformance.receptionists.map((rec) => (
                        <div
                          key={rec.id}
                          className="flex items-center justify-between border-b border-white/10 pb-2.5 last:border-0 text-xs"
                        >
                          <div>
                            <p className="font-medium text-white">{rec.name}</p>
                            <p className="text-[11px] text-stone-400">
                              Desk: {rec.desk_focus || 'all'} · {rec.messages_sent} msgs
                            </p>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <p className="font-semibold text-white">{rec.jobs_created} cards</p>
                            <p className="text-[11px] text-emerald-400">
                              {overview.receptionPerformance.avgWaitMinutes}m avg wait
                            </p>
                          </div>
                        </div>
                      ))}

                      {/* Quick Manager QA note on reception client treatment */}
                      <form onSubmit={handleSubmitReview} className="pt-2 border-t border-white/10 space-y-2">
                        <p className="text-[11px] text-stone-400">Log Reception Client-Treatment Note:</p>
                        <div className="flex gap-2">
                          <select
                            value={reviewRecId}
                            onChange={(e) => setReviewRecId(e.target.value)}
                            className="flex-1 rounded-lg border border-white/10 bg-[#0D0C11] px-2 py-1.5 text-[11px] text-white"
                          >
                            {overview.receptionPerformance.receptionists.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={reviewRating}
                            onChange={(e) => setReviewRating(e.target.value)}
                            className="w-16 rounded-lg border border-white/10 bg-[#0D0C11] px-2 py-1.5 text-[11px] text-white font-mono"
                          >
                            <option value="5">5/5</option>
                            <option value="4">4/5</option>
                            <option value="3">3/5</option>
                            <option value="2">2/5</option>
                            <option value="1">1/5</option>
                          </select>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={reviewNote}
                            onChange={(e) => setReviewNote(e.target.value)}
                            placeholder="Polite follow-up & quick MoMo check..."
                            className="flex-1 rounded-lg border border-white/10 bg-[#0D0C11] px-2.5 py-1.5 text-[11px] text-white"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-[#C7A6C7] px-3 py-1.5 text-[11px] font-semibold text-[#0B0A0E] cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {watchlistTab === 'workers' && (
                    <div className="mt-4 max-h-64 space-y-2.5 overflow-y-auto">
                      {overview.workerStats.map((w) => (
                        <div
                          key={w.id}
                          className="flex items-center justify-between border-b border-white/10 pb-2 text-xs"
                        >
                          <div>
                            <p className="font-medium text-white">{w.name}</p>
                            <p className="text-[11px] text-stone-400">
                              {w.category_name || 'Staff'} · {w.is_available ? 'Available' : 'Busy'}
                            </p>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <p className="text-white">{w.finished_jobs}/{w.assigned_jobs}</p>
                            <p className="text-[11px] text-stone-400">done/assigned</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {watchlistTab === 'logins' && (
                    <div className="mt-4 space-y-3 text-xs">
                      <p className="text-stone-400">Client accounts & login methods:</p>
                      {overview.traffic.clientAccountsByMethod.length === 0 ? (
                        <p className="text-stone-500">No registered clients yet.</p>
                      ) : (
                        overview.traffic.clientAccountsByMethod.map((item) => (
                          <div
                            key={item.auth_provider}
                            className="flex items-center justify-between border-b border-white/10 pb-2"
                          >
                            <span className="capitalize text-stone-200">{item.auth_provider} Auth</span>
                            <span className="font-mono font-semibold tabular-nums text-white">
                              {item.cnt} clients
                            </span>
                          </div>
                        ))
                      )}
                      {overview.traffic.loginEvents.map((ev) => (
                        <div
                          key={ev.auth_method || 'other'}
                          className="flex items-center justify-between border-b border-white/10 pb-2"
                        >
                          <span className="text-stone-400">Sign-in events ({ev.auth_method})</span>
                          <span className="font-mono tabular-nums text-[#C7A6C7]">{ev.cnt}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column (2x2 Operations Grid matching My Portfolio 4-tile grid) */}
              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 lg:col-span-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-white">Operations Grid</h2>
                  <button
                    type="button"
                    onClick={() => setNav('reports')}
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-[11px] text-stone-200 hover:bg-white/5 cursor-pointer"
                  >
                    Reports
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-white/10 bg-[#0E0D12] p-3.5">
                    <p className="text-[11px] text-stone-400">Job Cards</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
                      {overview.jobPerformance.finished}/{overview.jobPerformance.received}
                    </p>
                    <p className="mt-1 text-[11px] text-emerald-400 font-mono">
                      {overview.jobPerformance.deadlinesMet} on-time · {overview.jobPerformance.deadlinesMissed} late
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#0E0D12] p-3.5">
                    <p className="text-[11px] text-stone-400">Website Visitors</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
                      {overview.traffic.visitors.toLocaleString()}
                    </p>
                    <p className="mt-1 text-[11px] text-[#C7A6C7] font-mono">
                      {overview.traffic.loginEvents.reduce((a, b) => a + b.cnt, 0)} client logins
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#0E0D12] p-3.5">
                    <p className="text-[11px] text-stone-400">Reception Wait</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
                      {overview.receptionPerformance.avgWaitMinutes}m
                    </p>
                    <p className="mt-1 text-[11px] text-amber-400 font-mono">
                      {overview.receptionPerformance.awaitingReplyCount} awaiting reply
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#0E0D12] p-3.5">
                    <p className="text-[11px] text-stone-400">Field Captures</p>
                    <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-white">
                      {overview.fieldSummary.total_entries}
                    </p>
                    <p className="mt-1 text-[11px] text-stone-300 font-mono">
                      {overview.fieldSummary.total_images} img · {overview.fieldSummary.total_videos} vid
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Full-Width Area Chart (Matching Portfolio Performance Chart) */}
            <div className="rounded-2xl border border-white/10 bg-[#141219] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Job Card & Revenue Performance
                  </h2>
                  <p className="text-xs text-stone-400">
                    Daily revenue collected (RWF) and job cards completed across the studio
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#0D0C11] p-1 text-[11px]">
                  {(
                    [
                      ['1d', '1D'],
                      ['7d', '7D'],
                      ['30d', '30D'],
                      ['all', 'All'],
                    ] as const
                  ).map(([p, label]) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriod(p)}
                      className={`rounded-full px-3 py-1 font-mono cursor-pointer ${
                        period === p ? 'bg-[#B992B9] text-[#0B0A0E] font-semibold' : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative mt-4 w-full overflow-x-auto">
                {activePt && (
                  <div className="mb-2 inline-flex items-center gap-4 rounded-xl border border-white/10 bg-[#0D0C11] px-3.5 py-2 text-xs">
                    <span className="font-mono text-stone-300">{activePt.item.date}</span>
                    <span className="font-mono font-semibold text-white">
                      {activePt.item.revenueRwf.toLocaleString()} RWF
                    </span>
                    <span className="font-mono text-emerald-400">
                      {activePt.item.finished}/{activePt.item.received} jobs done
                    </span>
                  </div>
                )}

                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-52 w-full min-w-[540px]">
                  <defs>
                    <linearGradient id="plumArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#C7A6C7" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#C7A6C7" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>

                  {[0.25, 0.5, 0.75, 1].map((ratio) => {
                    const gy = padY + innerH * ratio;
                    return (
                      <line
                        key={ratio}
                        x1={padX}
                        y1={gy}
                        x2={chartW - padX}
                        y2={gy}
                        stroke="rgba(255,255,255,0.06)"
                        strokeDasharray="4 4"
                      />
                    );
                  })}

                  {areaPath && <path d={areaPath} fill="url(#plumArea)" />}
                  {linePath && <path d={linePath} fill="none" stroke="#DFC2DF" strokeWidth="2.5" />}

                  {points.map((pt, i) => (
                    <g key={pt.item.date} onMouseEnter={() => setHoverIdx(i)} className="cursor-pointer">
                      {activePt && activePt.item.date === pt.item.date && (
                        <>
                          <line
                            x1={pt.x}
                            y1={pt.y}
                            x2={pt.x}
                            y2={padY + innerH}
                            stroke="rgba(223,194,223,0.4)"
                            strokeDasharray="3 3"
                          />
                          <circle cx={pt.x} cy={pt.y} r="6" fill="#F4DDF4" stroke="#C7A6C7" strokeWidth="3" />
                        </>
                      )}
                      <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                      {(i % Math.max(1, Math.floor(points.length / 7)) === 0 || i === points.length - 1) && (
                        <text
                          x={pt.x}
                          y={chartH - 2}
                          textAnchor="middle"
                          fill="#9CA3AF"
                          fontSize="10"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {pt.item.label}
                        </text>
                      )}
                    </g>
                  ))}
                </svg>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 2: REPORTS & PDF                                             */}
        {/* ================================================================ */}
        {nav === 'reports' && (
          <div className="mt-6">
            <ReportsPanel user={user} company={company} darkMode />
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 3: CHATS, JOB CARDS & IMMUTABLE AUDIT HISTORY                */}
        {/* ================================================================ */}
        {nav === 'chats' && (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-4">
                <div className="rounded-2xl border border-white/10 bg-[#141219] p-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold text-white">
                      All Chats ({filteredChats.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowJobModal(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#C7A6C7] px-2.5 py-1 text-[11px] font-semibold text-[#0B0A0E] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" /> Job Card
                    </button>
                  </div>
                  <div className="mt-3 max-h-[460px] space-y-2 overflow-y-auto">
                    {filteredChats.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveChatId(c.id)}
                        className={`w-full rounded-xl border px-3 py-2.5 text-left cursor-pointer ${
                          activeChat?.id === c.id
                            ? 'border-[#C7A6C7] bg-[#C7A6C7]/15 text-white'
                            : 'border-white/10 bg-[#0D0C11] text-stone-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold">{c.title}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {(c.unread_count || 0) > 0 && (
                              <span className="rounded-full bg-[#C7A6C7] px-1.5 py-0.5 text-[10px] font-mono font-bold text-[#09080C]">
                                {c.unread_count}
                              </span>
                            )}
                            <span className="text-[10px] text-stone-400">
                              {c.is_private_job === 1 ? 'Private Job' : c.chat_type === 'workmate' ? 'Staff' : 'Client'}
                            </span>
                          </div>
                        </div>
                        {c.last_message_preview && (
                          <p className="mt-0.5 truncate text-[11px] text-stone-400">{c.last_message_preview}</p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-8">
                <ChatPanel
                  chat={activeChat}
                  user={user}
                  company={company}
                  darkMode
                  onUserUpdated={onUserUpdated}
                  onOpenCreateJobCard={() => setShowJobModal(true)}
                  onOpenJobChat={(chatId) => {
                    setActiveChatId(chatId);
                    setNav('chats');
                  }}
                  onTickFinished={handleTickFinished}
                  onUpdateJobStatus={handleUpdateJobStatus}
                  onSendUrgentReminder={handleSendUrgent}
                  onOpenPaymentModal={(j) => setPaymentJob(j)}
                />
              </div>
            </div>

            {/* Job Cards & Edit/Deletion Audit History */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-[#C7A6C7]" />
                    Recent Job Cards ({filteredJobs.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setNav('jobs')}
                    className="text-xs font-medium text-[#C7A6C7] hover:underline cursor-pointer"
                  >
                    Filter All →
                  </button>
                </div>
                <div className="mt-3 max-h-96 space-y-3 overflow-y-auto">
                  {filteredJobs.slice(0, 8).map((j) => (
                    <JobCardBadge
                      key={j.id}
                      job={j}
                      viewerRole="manager"
                      darkMode
                      onTickFinished={handleTickFinished}
                      onUpdateStatus={handleUpdateJobStatus}
                      onSendUrgentReminder={handleSendUrgent}
                      onOpenPaymentModal={(jobItem) => setPaymentJob(jobItem)}
                      onOpenJobChat={(chatId) => {
                        setActiveChatId(chatId);
                        setNav('chats');
                      }}
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5">
                <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#C7A6C7]" />
                  Edit & Deletion Audit Log
                </h3>
                <div className="mt-3 max-h-96 space-y-2.5 overflow-y-auto text-xs">
                  {(!auditLogs || auditLogs.messageLogs.length === 0) && (
                    <p className="text-stone-500">No message edits or deletions recorded yet.</p>
                  )}
                  {auditLogs?.messageLogs.map((log) => (
                    <div key={log.id} className="rounded-xl border border-white/10 bg-[#0D0C11] p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#C7A6C7] uppercase">{log.action}</span>
                        <span className="font-mono text-[10px] text-stone-400">
                          {log.actor_name} · {new Date(log.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-stone-400 line-through">{log.previous_body}</p>
                      {log.new_body && <p className="mt-0.5 text-white">{log.new_body}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 3B: DEDICATED JOB CARDS & STATUS FILTERS                     */}
        {/* ================================================================ */}
        {nav === 'jobs' && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold text-white">
                Job Cards Oversight ({filteredJobs.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#141219] p-1 text-xs">
                  {(
                    [
                      ['all', 'All'],
                      ['pending', 'Pending'],
                      ['approved', 'Approved'],
                      ['rejected', 'Rejected'],
                      ['completed', 'Completed'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setJobFilter(key)}
                      className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
                        jobFilter === key ? 'bg-[#C7A6C7] text-[#09080C]' : 'text-stone-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowJobModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#C7A6C7] px-4 py-1.5 text-xs font-semibold text-[#09080C] hover:bg-[#d8bdd8] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> New Job Card
                </button>
              </div>
            </div>

            {filteredJobs.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#141219] p-8 text-center text-xs text-stone-400">
                No job cards match the current status or search filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {filteredJobs.map((j) => (
                  <JobCardBadge
                    key={j.id}
                    job={j}
                    viewerRole="manager"
                    darkMode
                    onTickFinished={handleTickFinished}
                    onUpdateStatus={handleUpdateJobStatus}
                    onSendUrgentReminder={handleSendUrgent}
                    onOpenPaymentModal={(jobItem) => setPaymentJob(jobItem)}
                    onOpenJobChat={(chatId) => {
                      setActiveChatId(chatId);
                      setNav('chats');
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 4: FIELD ENTRIES CONTROL                                     */}
        {/* ================================================================ */}
        {nav === 'field' && (
          <div className="mt-6">
            <FieldPanel viewerRole="manager" darkMode />
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 5: STAFF ACCOUNTS & EXTENSIBLE WORKER CATEGORIES             */}
        {/* ================================================================ */}
        {nav === 'staff' && (
          <div className="mt-6 space-y-6">
            {staffFeedback && (
              <div className="rounded-xl border border-[#C7A6C7]/40 bg-[#C7A6C7]/15 px-4 py-2.5 text-xs text-white">
                {staffFeedback}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                {/* Add Dynamic Worker Category */}
                <form onSubmit={handleCreateCategory} className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-white">Add New Worker Category</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="e.g. Videographer"
                      className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={newCatTemplate}
                      onChange={(e) => setNewCatTemplate(e.target.value as typeof newCatTemplate)}
                      className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    >
                      <option value="custom">Custom Template</option>
                      <option value="design">Design Card Template</option>
                      <option value="photography">Photography Card Template</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#C7A6C7] px-4 py-2 text-xs font-semibold text-[#0B0A0E] hover:bg-[#d6bad6] cursor-pointer"
                  >
                    Add Category
                  </button>
                </form>

                {/* Create Staff Account */}
                <form onSubmit={handleCreateStaff} className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-white">Create Staff Account</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={staffName}
                      onChange={(e) => setStaffName(e.target.value)}
                      placeholder="Full Name"
                      className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="email"
                      required
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder="staff@imanzistudio.rw"
                      className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="tel"
                      value={staffPhone}
                      onChange={(e) => setStaffPhone(e.target.value)}
                      placeholder="+250 78..."
                      className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder="Password (min 6 chars)"
                      className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    />
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as typeof staffRole)}
                      className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    >
                      <option value="worker">Creative Worker</option>
                      <option value="receptionist">Receptionist</option>
                      <option value="manager">System Manager</option>
                    </select>
                    {staffRole === 'worker' ? (
                      <select
                        value={staffCatId}
                        onChange={(e) => setStaffCatId(e.target.value)}
                        className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : staffRole === 'receptionist' ? (
                      <select
                        value={staffDeskFocus}
                        onChange={(e) => setStaffDeskFocus(e.target.value as typeof staffDeskFocus)}
                        className="rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                      >
                        <option value="studio">Studio Focus</option>
                        <option value="design">Design Focus</option>
                        <option value="both">Both Desks</option>
                      </select>
                    ) : null}
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-[#0B0A0E] hover:bg-stone-200 cursor-pointer"
                  >
                    Create Account
                  </button>
                </form>
              </div>

              {/* Staff Directory with Lock / Delete Controls */}
              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 lg:col-span-7">
                <h3 className="font-display text-sm font-semibold text-white">
                  Staff Roster ({workers.length})
                </h3>
                <div className="mt-4 divide-y divide-white/10">
                  {workers.map((member) => (
                    <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                      <div>
                        <p className="font-medium text-white">
                          {member.name}
                          {member.is_locked === 1 && (
                            <span className="ml-2 text-red-400 font-semibold">(Locked)</span>
                          )}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {member.email} · {member.worker_category_name || member.role}
                        </p>
                      </div>

                      {member.id !== user.id && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleLock(member)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-stone-200 hover:bg-white/10 cursor-pointer"
                          >
                            {member.is_locked ? (
                              <>
                                <Unlock className="h-3 w-3 text-emerald-400" /> Unlock
                              </>
                            ) : (
                              <>
                                <Lock className="h-3 w-3 text-amber-400" /> Lock
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStaff(member)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-[11px] text-red-400 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 6: PUBLIC WEBSITE PROMOTIONS & CATEGORY COVER PHOTOS        */}
        {/* ================================================================ */}
        {nav === 'website' && (
          <div className="mt-6 space-y-6">
            {websiteMsg && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                {websiteMsg}
              </div>
            )}

            {/* Category Cover Photos Manager */}
            <form onSubmit={handleSaveCovers} className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Category Cover Photos (Design Product & Cinematography)
                  </h2>
                  <p className="text-xs text-stone-400">
                    Upload new cover photos or paste image URLs for the two main storefront cards.
                  </p>
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#C7A6C7] px-4 py-2 text-xs font-semibold text-[#0B0A0E] hover:bg-[#d8bdd8] cursor-pointer"
                >
                  Save Cover Photos
                </button>
              </div>

              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                {/* Design Product Cover */}
                <div className="rounded-xl border border-white/10 bg-[#0D0C11] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Design Product Cover</span>
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-white hover:bg-white/10 cursor-pointer">
                      <Upload className="h-3.5 w-3.5 text-[#C7A6C7]" />
                      {uploadingImageKey === 'designCover' ? 'Uploading...' : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadWebsiteImage(file, 'designCover');
                        }}
                      />
                    </label>
                  </div>
                  <div className="aspect-[16/9] w-full overflow-hidden rounded-lg bg-black/40 border border-white/10">
                    {designCoverInput && (
                      <img src={designCoverInput} alt="Design Cover Preview" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <input
                    type="text"
                    value={designCoverInput}
                    onChange={(e) => setDesignCoverInput(e.target.value)}
                    placeholder="Image URL or uploaded /api/public/media/... path"
                    className="w-full rounded-lg border border-white/15 bg-[#141219] px-3 py-2 text-xs text-white"
                  />
                </div>

                {/* Cinematography Cover */}
                <div className="rounded-xl border border-white/10 bg-[#0D0C11] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Cinematography Cover</span>
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-white hover:bg-white/10 cursor-pointer">
                      <Upload className="h-3.5 w-3.5 text-[#C7A6C7]" />
                      {uploadingImageKey === 'cinemaCover' ? 'Uploading...' : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadWebsiteImage(file, 'cinemaCover');
                        }}
                      />
                    </label>
                  </div>
                  <div className="aspect-[16/9] w-full overflow-hidden rounded-lg bg-black/40 border border-white/10">
                    {cinemaCoverInput && (
                      <img src={cinemaCoverInput} alt="Cinematography Cover Preview" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <input
                    type="text"
                    value={cinemaCoverInput}
                    onChange={(e) => setCinemaCoverInput(e.target.value)}
                    placeholder="Image URL or uploaded /api/public/media/... path"
                    className="w-full rounded-lg border border-white/15 bg-[#141219] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>
            </form>

            {/* Post & Manage Promotions */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <form onSubmit={handleCreatePromo} className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3 lg:col-span-5">
                <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#C7A6C7]" />
                  Post New Website Promotion
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-stone-400">Eyebrow Tag</label>
                    <input
                      type="text"
                      value={promoEyebrowEn}
                      onChange={(e) => setPromoEyebrowEn(e.target.value)}
                      placeholder="LIMITED OFFER"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400">Discount / Badge</label>
                    <input
                      type="text"
                      value={promoHighlightEn}
                      onChange={(e) => setPromoHighlightEn(e.target.value)}
                      placeholder="15% OFF"
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-stone-400">Banner Headline (English)</label>
                  <input
                    type="text"
                    required
                    value={promoHeadlineEn}
                    onChange={(e) => setPromoHeadlineEn(e.target.value)}
                    placeholder="e.g. Holiday Wedding & Print Promo"
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-stone-400">Headline (Kinyarwanda, optional)</label>
                  <input
                    type="text"
                    value={promoHeadlineRw}
                    onChange={(e) => setPromoHeadlineRw(e.target.value)}
                    placeholder="Igabanywa ry'Ibirori n'Icapwa"
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-stone-400">Announcement Strip Text (English)</label>
                  <input
                    type="text"
                    required
                    value={promoAnnouncementEn}
                    onChange={(e) => setPromoAnnouncementEn(e.target.value)}
                    placeholder="15% off large-format prints & wedding coverage in Nyamasheke!"
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-stone-400">Announcement Text (Kinyarwanda, optional)</label>
                  <input
                    type="text"
                    value={promoAnnouncementRw}
                    onChange={(e) => setPromoAnnouncementRw(e.target.value)}
                    placeholder="Igabanywa rya 15% ku byapa no gufotora i Nyamasheke!"
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-stone-400">Target Service</label>
                    <select
                      value={promoTargetDept}
                      onChange={(e) => setPromoTargetDept(e.target.value as 'design' | 'studio')}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                    >
                      <option value="studio">Cinematography</option>
                      <option value="design">Design Product</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400">Banner Photo</label>
                    <label className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10 cursor-pointer">
                      <Upload className="h-3.5 w-3.5 text-[#C7A6C7]" />
                      {uploadingImageKey === 'promo' ? 'Uploading...' : 'Upload Banner'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleUploadWebsiteImage(file, 'promo');
                        }}
                      />
                    </label>
                  </div>
                </div>

                <input
                  type="text"
                  value={promoImageUrl}
                  onChange={(e) => setPromoImageUrl(e.target.value)}
                  placeholder="Banner image URL"
                  className="w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white"
                />

                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#C7A6C7] py-2.5 text-xs font-semibold text-[#0B0A0E] hover:bg-[#d8bdd8] cursor-pointer"
                >
                  Publish Promotion to Website
                </button>
              </form>

              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 lg:col-span-7">
                <h3 className="font-display text-sm font-semibold text-white">
                  Active & Saved Promotions ({promotionsList.length})
                </h3>
                <div className="mt-4 space-y-3 max-h-[520px] overflow-y-auto">
                  {promotionsList.map((promo) => (
                    <div
                      key={promo.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0D0C11] p-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={promo.banner_image_url}
                          alt={promo.headline_en}
                          className="h-14 w-20 shrink-0 rounded-lg object-cover border border-white/10"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white truncate">{promo.headline_en}</span>
                            <span className="rounded bg-[#C7A6C7]/20 px-1.5 py-0.5 font-mono text-[10px] text-[#E6CEE6]">
                              {promo.highlight_text}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-stone-400 truncate">{promo.announcement_en}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePromoActive(promo)}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                            promo.is_active === 1
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : 'border-white/15 bg-white/5 text-stone-400'
                          }`}
                        >
                          {promo.is_active === 1 ? 'Visible' : 'Hidden'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePromo(promo.id)}
                          aria-label="Delete promotion"
                          className="rounded-lg border border-red-500/30 p-1.5 text-red-400 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* VIEW 7: COMPANY SETTINGS, EDIT PERIOD & AI CATALOG PRICING        */}
        {/* ================================================================ */}
        {nav === 'settings' && settingsData && (
          <form onSubmit={handleSaveSettings} className="mt-6 space-y-6">
            {settingsSavedMsg && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-400">
                {settingsSavedMsg}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-white">Company & Policy Settings</h2>
                <div>
                  <label className="block text-xs text-stone-400">Company Name (Multi-Tenant Isolated)</label>
                  <input
                    type="text"
                    value={cfgName}
                    onChange={(e) => setCfgName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-400">Studio Address</label>
                  <input
                    type="text"
                    value={cfgLocation}
                    onChange={(e) => setCfgLocation(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-stone-400">MTN MoMo Pay Code</label>
                    <input
                      type="text"
                      value={cfgMomo}
                      onChange={(e) => setCfgMomo(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-stone-400">Airtel Money Code</label>
                    <input
                      type="text"
                      value={cfgAirtel}
                      onChange={(e) => setCfgAirtel(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-stone-400">30-Min AI Escalation Call Number</label>
                    <input
                      type="text"
                      value={cfgFallbackPhone}
                      onChange={(e) => setCfgFallbackPhone(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-stone-400">Message & Job Edit Window (Minutes)</label>
                    <input
                      type="number"
                      min={1}
                      max={10080}
                      value={cfgEditMinutes}
                      onChange={(e) => setCfgEditMinutes(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-sm font-mono text-white"
                    />
                  </div>
                </div>
                <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-[#0D0C11] p-3 text-xs text-stone-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfgStrictLogin}
                    onChange={(e) => setCfgStrictLogin(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="block text-white">Require Strict Password / Google Sign-In</strong>
                    <span className="text-[11px] text-stone-400">
                      Turn this on when ready to enforce passwords across all Client, Staff, and Admin portals.
                    </span>
                  </span>
                </label>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">AI Receptionist & Fixed Prices</h2>
                    <p className="text-xs text-stone-400">
                      Only prices entered here are quoted by the AI when active (Stage 3).
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cfgAiEnabled}
                      onChange={(e) => setCfgAiEnabled(e.target.checked)}
                    />
                    AI Active
                  </label>
                </div>

                <div className="mt-3 space-y-2.5 max-h-64 overflow-y-auto">
                  {settingsData.catalogPrices.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 border-b border-white/10 pb-2 text-xs">
                      <span className="text-stone-200 truncate">{item.title_en}</span>
                      <input
                        type="number"
                        min={0}
                        value={cfgPrices[item.id] ?? ''}
                        onChange={(e) => setCfgPrices((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        placeholder="No AI price (escalate)"
                        className="w-40 rounded-lg border border-white/15 bg-[#0D0C11] px-2.5 py-1.5 text-xs font-mono text-white"
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="submit"
                  className="mt-3 rounded-lg bg-[#C7A6C7] px-5 py-2.5 text-xs font-semibold text-[#0B0A0E] hover:bg-[#d8bdd8] cursor-pointer"
                >
                  Save All Company & AI Settings
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {showJobModal && (
        <JobCardModal
          chat={activeChat && activeChat.chat_type === 'client_reception' ? activeChat : null}
          workmateChats={workmateChats}
          workers={workers}
          onClose={() => setShowJobModal(false)}
          onCreated={() => {
            setShowJobModal(false);
            loadAll().catch(() => {});
          }}
        />
      )}

      {paymentJob && (
        <PaymentModal
          job={paymentJob}
          onClose={() => setPaymentJob(null)}
          onSuccess={() => loadAll().catch(() => {})}
        />
      )}
    </div>
  );
};
