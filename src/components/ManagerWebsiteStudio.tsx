import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Edit3,
  Globe,
  Image as ImageIcon,
  Monitor,
  Plus,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  CatalogItem,
  CompanyInfo,
  PromotionAnimationConfig,
  PromotionItem,
  PromotionStyleConfig,
  WebsiteConfig,
  WebsiteFooterLink,
  WebsiteSocialLink,
} from '../types';

interface ManagerWebsiteStudioProps {
  company: CompanyInfo | null;
  catalog: CatalogItem[];
  promotionsList: PromotionItem[];
  onCompanyUpdated: (company: CompanyInfo) => void;
  onWebsiteUpdated?: () => void;
  onReload: () => Promise<void>;
}

const DEFAULT_WEBSITE_CFG: WebsiteConfig = {
  description_en: 'Creative Branding Studio, Large-Format Printing, Engraving & 4K Cinematography in Tyazo City.',
  description_rw: 'Inzu yo Guhanga Ibishushanyo, Icapwa Rinini, no Gufata Amashusho ya 4K i Tyazo.',
  about_en: '',
  about_rw: '',
  vision_en: '',
  vision_rw: '',
  mission_en: '',
  mission_rw: '',
  phone: '',
  whatsapp: '',
  email: '',
  address: 'RWANDA - WEST PROVINCE - NYAMASHEKE DISTRICT - TYAZO CITY',
  maps_url: '',
  opening_hours: '08:00 – 19:00',
  working_days: 'Mon – Sat',
  show_catalog_services: true,
  show_quick_links: true,
  quick_links: [],
  social_links: [],
  legal_copyright: '',
  legal_privacy_en: '',
  legal_privacy_rw: '',
  legal_terms_en: '',
  legal_terms_rw: '',
};

const DEFAULT_STYLE: PromotionStyleConfig = {
  layout: 'editorial',
  bgColor: '#6D0D13',
  textColor: '#ECFDF5',
  accentColor: '#F97316',
  fontScale: 'normal',
  imagePosition: 'right',
  textAlign: 'center',
  cornerRadius: 'rounded',
};

const DEFAULT_ANIM: PromotionAnimationConfig = {
  preset: 'crossfade',
  autoplay: true,
  durationMs: 6500,
  transitionMs: 450,
  expandOnHover: true,
  expandOnClick: true,
  advanceOnHover: false,
  pauseWhileReading: true,
  showControls: true,
  showIndicators: true,
};

function toDateTimeLocal(ms?: number | null): string {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDateTimeLocal(val: string): number | null {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export const ManagerWebsiteStudio: React.FC<ManagerWebsiteStudioProps> = ({
  company,
  catalog,
  promotionsList,
  onCompanyUpdated,
  onWebsiteUpdated,
  onReload,
}) => {
  const [subTab, setSubTab] = useState<'covers' | 'footer' | 'promos'>('promos');
  const [websiteMsg, setWebsiteMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadingImageKey, setUploadingImageKey] = useState<string | null>(null);

  // Covers
  const [designCoverInput, setDesignCoverInput] = useState(
    company?.design_cover_url || '/src/assets/images/service_graphic_branding_1796496175519.jpg'
  );
  const [cinemaCoverInput, setCinemaCoverInput] = useState(
    company?.cinema_cover_url || '/src/assets/images/service_event_photography_1796496175557.jpg'
  );

  // Footer & Website Config
  const [cfg, setCfg] = useState<WebsiteConfig>(DEFAULT_WEBSITE_CFG);
  const [savingFooter, setSavingFooter] = useState(false);

  // Promotion Editor (Create + Edit)
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [eyebrowEn, setEyebrowEn] = useState('LIMITED SEASON OFFER');
  const [eyebrowRw, setEyebrowRw] = useState('POROMOSIYO IDASANZWE');
  const [headlineEn, setHeadlineEn] = useState('');
  const [headlineRw, setHeadlineRw] = useState('');
  const [highlightText, setHighlightText] = useState('15% OFF');
  const [announcementEn, setAnnouncementEn] = useState('');
  const [announcementRw, setAnnouncementRw] = useState('');
  const [fullDescEn, setFullDescEn] = useState('');
  const [fullDescRw, setFullDescRw] = useState('');
  const [ctaLabelEn, setCtaLabelEn] = useState('BOOK NOW');
  const [ctaLabelRw, setCtaLabelRw] = useState('FATA GAHUNDA');
  const [ctaDest, setCtaDest] = useState<'department' | 'catalog_item' | 'direct_chat' | 'url'>('department');
  const [ctaTargetVal, setCtaTargetVal] = useState('studio');
  const [targetDept, setTargetDept] = useState<'design' | 'studio'>('studio');
  const [bannerImg, setBannerImg] = useState('/src/assets/images/service_portrait_studio_1796496174337.jpg');
  const [startsAtStr, setStartsAtStr] = useState('');
  const [expiresAtStr, setExpiresAtStr] = useState('');
  const [styleCfg, setStyleCfg] = useState<PromotionStyleConfig>(DEFAULT_STYLE);
  const [animCfg, setAnimCfg] = useState<PromotionAnimationConfig>(DEFAULT_ANIM);
  const [savingPromo, setSavingPromo] = useState(false);

  useEffect(() => {
    setDesignCoverInput(company?.design_cover_url || '/src/assets/images/service_graphic_branding_1796496175519.jpg');
    setCinemaCoverInput(company?.cinema_cover_url || '/src/assets/images/service_event_photography_1796496175557.jpg');
  }, [company?.design_cover_url, company?.cinema_cover_url]);

  useEffect(() => {
    apiRequest<{ websiteConfig: WebsiteConfig | null }>('/api/manager/website')
      .then((res) => {
        if (res.websiteConfig) {
          setCfg({ ...DEFAULT_WEBSITE_CFG, ...res.websiteConfig });
        }
      })
      .catch(() => {});
  }, []);

  const resetPromoForm = () => {
    setEditingPromoId(null);
    setEyebrowEn('LIMITED SEASON OFFER');
    setEyebrowRw('POROMOSIYO IDASANZWE');
    setHeadlineEn('');
    setHeadlineRw('');
    setHighlightText('15% OFF');
    setAnnouncementEn('');
    setAnnouncementRw('');
    setFullDescEn('');
    setFullDescRw('');
    setCtaLabelEn('BOOK NOW');
    setCtaLabelRw('FATA GAHUNDA');
    setCtaDest('department');
    setCtaTargetVal('studio');
    setTargetDept('studio');
    setBannerImg('/src/assets/images/service_portrait_studio_1796496174337.jpg');
    setStartsAtStr('');
    setExpiresAtStr('');
    setStyleCfg(DEFAULT_STYLE);
    setAnimCfg(DEFAULT_ANIM);
  };

  const loadPromoForEdit = (p: PromotionItem) => {
    setEditingPromoId(p.id);
    setEyebrowEn(p.eyebrow_en || '');
    setEyebrowRw(p.eyebrow_rw || '');
    setHeadlineEn(p.headline_en || '');
    setHeadlineRw(p.headline_rw || '');
    setHighlightText(p.highlight_text || '');
    setAnnouncementEn(p.announcement_en || '');
    setAnnouncementRw(p.announcement_rw || '');
    setFullDescEn(p.full_description_en || '');
    setFullDescRw(p.full_description_rw || '');
    setCtaLabelEn(p.cta_label_en || 'BOOK NOW');
    setCtaLabelRw(p.cta_label_rw || 'FATA GAHUNDA');
    setCtaDest(p.cta_destination || 'department');
    setCtaTargetVal(p.cta_target_value || p.target_department);
    setTargetDept(p.target_department);
    setBannerImg(p.banner_image_url);
    setStartsAtStr(toDateTimeLocal(p.starts_at));
    setExpiresAtStr(toDateTimeLocal(p.expires_at));
    setStyleCfg({ ...DEFAULT_STYLE, ...(p.style_config || {}) });
    setAnimCfg({ ...DEFAULT_ANIM, ...(p.animation_config || {}) });
    setSubTab('promos');
  };

  const handleUploadWebsiteImage = async (file: File, target: 'designCover' | 'cinemaCover' | 'promo') => {
    setWebsiteMsg(null);
    setErrorMsg(null);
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
      if (target === 'promo') setBannerImg(res.url);
      setWebsiteMsg('Image uploaded cleanly. Save or publish below to update the live storefront.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImageKey(null);
    }
  };

  const handleSaveCovers = async (e: React.FormEvent) => {
    e.preventDefault();
    setWebsiteMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ company: CompanyInfo }>('/api/manager/website/covers', {
        method: 'PATCH',
        body: JSON.stringify({
          designCoverUrl: designCoverInput,
          cinemaCoverUrl: cinemaCoverInput,
        }),
      });
      onCompanyUpdated(res.company);
      onWebsiteUpdated?.();
      setWebsiteMsg('Storefront category cover photos saved and live.');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save cover photos.');
    }
  };

  const handleSaveFooter = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFooter(true);
    setWebsiteMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ company: CompanyInfo; websiteConfig: WebsiteConfig }>('/api/manager/website', {
        method: 'PATCH',
        body: JSON.stringify({ websiteConfig: cfg }),
      });
      if (res.websiteConfig) setCfg({ ...DEFAULT_WEBSITE_CFG, ...res.websiteConfig });
      onCompanyUpdated(res.company);
      onWebsiteUpdated?.();
      setWebsiteMsg('Website footer, contact details, hours, social links, and legal info saved live!');
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save website configuration.');
    } finally {
      setSavingFooter(false);
    }
  };

  const handleSubmitPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPromo(true);
    setWebsiteMsg(null);
    setErrorMsg(null);
    try {
      const payload = {
        eyebrowEn,
        eyebrowRw: eyebrowRw || eyebrowEn,
        headlineEn,
        headlineRw: headlineRw || headlineEn,
        highlightText,
        announcementEn,
        announcementRw: announcementRw || announcementEn,
        fullDescriptionEn: fullDescEn,
        fullDescriptionRw: fullDescRw || fullDescEn,
        ctaLabelEn,
        ctaLabelRw: ctaLabelRw || ctaLabelEn,
        ctaDestination: ctaDest,
        ctaTargetValue: ctaTargetVal,
        bannerImageUrl: bannerImg,
        targetDepartment: targetDept,
        isActive: true,
        startsAt: fromDateTimeLocal(startsAtStr),
        expiresAt: fromDateTimeLocal(expiresAtStr),
        styleConfig: styleCfg,
        animationConfig: animCfg,
      };
      if (editingPromoId) {
        await apiRequest(`/api/manager/promotions/${editingPromoId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setWebsiteMsg('Promotion updated and synced live to storefront!');
      } else {
        await apiRequest('/api/manager/promotions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setWebsiteMsg('New promotion published live to the public website!');
      }
      resetPromoForm();
      onWebsiteUpdated?.();
      await onReload();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish promotion.');
    } finally {
      setSavingPromo(false);
    }
  };

  const handleMovePromo = async (idx: number, dir: -1 | 1) => {
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= promotionsList.length) return;
    const reordered = [...promotionsList];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);
    await apiRequest('/api/manager/promotions/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds: reordered.map((p) => p.id) }),
    });
    onWebsiteUpdated?.();
    await onReload();
  };

  const handleTogglePromoActive = async (promo: PromotionItem) => {
    await apiRequest(`/api/manager/promotions/${promo.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: promo.is_active === 0 }),
    });
    onWebsiteUpdated?.();
    await onReload();
  };

  const handleDeletePromo = async (promoId: string) => {
    await apiRequest(`/api/manager/promotions/${promoId}`, { method: 'DELETE' });
    if (editingPromoId === promoId) resetPromoForm();
    onWebsiteUpdated?.();
    await onReload();
  };

  const addQuickLink = () => {
    const next: WebsiteFooterLink = { id: `lnk_${Date.now()}`, label_en: '', label_rw: '', target: '#design' };
    setCfg((c) => ({ ...c, quick_links: [...(c.quick_links || []), next] }));
  };

  const addSocialLink = () => {
    const next: WebsiteSocialLink = { id: `soc_${Date.now()}`, platform: 'instagram', label: 'Instagram', url: '' };
    setCfg((c) => ({ ...c, social_links: [...(c.social_links || []), next] }));
  };

  const inputCls = 'mt-1 w-full rounded-lg border border-white/15 bg-[#0D0C11] px-3 py-2 text-xs text-white focus:border-[#C7A6C7] focus:outline-none';

  return (
    <div className="space-y-5">
      {/* Studio Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#141219] p-4">
        <div>
          <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#C7A6C7]" />
            Public Website & Promotion Studio
          </h2>
          <p className="text-xs text-stone-400">
            Configure storefront covers, multi-column footer info, promotional banners, animations, and CTAs.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 rounded-full border border-white/10 bg-[#0D0C11] p-1 text-xs">
          {(
            [
              ['promos', 'Promotion Studio'],
              ['footer', 'Footer & Contact Info'],
              ['covers', 'Category Cover Photos'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`rounded-full px-3.5 py-1.5 font-medium cursor-pointer transition-colors ${
                subTab === k ? 'bg-[#C7A6C7] text-[#0B0A0E]' : 'text-stone-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {websiteMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {websiteMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {errorMsg}
        </div>
      )}

      {/* SUBTAB 1: CATEGORY COVER PHOTOS */}
      {subTab === 'covers' && (
        <form onSubmit={handleSaveCovers} className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-[#C7A6C7]" />
                Category Cover Photos (Design Product & Cinematography)
              </h3>
              <p className="text-xs text-stone-400">
                Upload new photos or paste URLs for the two main storefront category cards.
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
                {designCoverInput && <img src={designCoverInput} alt="Design Cover Preview" className="h-full w-full object-cover" />}
              </div>
              <input
                type="text"
                value={designCoverInput}
                onChange={(e) => setDesignCoverInput(e.target.value)}
                placeholder="Image URL or uploaded /api/public/media/... path"
                className={inputCls}
              />
            </div>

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
                {cinemaCoverInput && <img src={cinemaCoverInput} alt="Cinematography Cover Preview" className="h-full w-full object-cover" />}
              </div>
              <input
                type="text"
                value={cinemaCoverInput}
                onChange={(e) => setCinemaCoverInput(e.target.value)}
                placeholder="Image URL or uploaded /api/public/media/... path"
                className={inputCls}
              />
            </div>
          </div>
        </form>
      )}

      {/* SUBTAB 2: FOOTER & COMPANY INFO */}
      {subTab === 'footer' && (
        <form onSubmit={handleSaveFooter} className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Brand Story, Vision, Mission */}
            <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-white">Brand Description, Vision & Mission</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-stone-400">Company Description (EN)</label>
                  <textarea
                    rows={3}
                    value={cfg.description_en}
                    onChange={(e) => setCfg({ ...cfg, description_en: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Description (Kinyarwanda)</label>
                  <textarea
                    rows={3}
                    value={cfg.description_rw}
                    onChange={(e) => setCfg({ ...cfg, description_rw: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Vision (EN)</label>
                  <textarea
                    rows={2}
                    value={cfg.vision_en}
                    onChange={(e) => setCfg({ ...cfg, vision_en: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Vision (RW)</label>
                  <textarea
                    rows={2}
                    value={cfg.vision_rw}
                    onChange={(e) => setCfg({ ...cfg, vision_rw: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Mission (EN)</label>
                  <textarea
                    rows={2}
                    value={cfg.mission_en}
                    onChange={(e) => setCfg({ ...cfg, mission_en: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Mission (RW)</label>
                  <textarea
                    rows={2}
                    value={cfg.mission_rw}
                    onChange={(e) => setCfg({ ...cfg, mission_rw: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>

            {/* Contact Info & Hours */}
            <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-white">Contact Info, Location & Opening Hours</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-stone-400">Phone Number</label>
                  <input type="text" value={cfg.phone} onChange={(e) => setCfg({ ...cfg, phone: e.target.value })} placeholder="+250 78..." className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">WhatsApp Number</label>
                  <input type="text" value={cfg.whatsapp} onChange={(e) => setCfg({ ...cfg, whatsapp: e.target.value })} placeholder="+250 78..." className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Support Email</label>
                  <input type="email" value={cfg.email} onChange={(e) => setCfg({ ...cfg, email: e.target.value })} placeholder="info@oneandonly.rw" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Google Maps URL (Optional)</label>
                  <input type="text" value={cfg.maps_url} onChange={(e) => setCfg({ ...cfg, maps_url: e.target.value })} placeholder="https://maps.google.com/..." className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-stone-400">Physical Address</label>
                  <input type="text" value={cfg.address} onChange={(e) => setCfg({ ...cfg, address: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Working Days</label>
                  <input type="text" value={cfg.working_days} onChange={(e) => setCfg({ ...cfg, working_days: e.target.value })} placeholder="Mon – Sat" className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Opening Hours</label>
                  <input type="text" value={cfg.opening_hours} onChange={(e) => setCfg({ ...cfg, opening_hours: e.target.value })} placeholder="08:00 – 19:00" className={inputCls} />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-2 text-xs text-stone-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.show_catalog_services}
                    onChange={(e) => setCfg({ ...cfg, show_catalog_services: e.target.checked })}
                  />
                  Show Service Categories in Footer
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cfg.show_quick_links}
                    onChange={(e) => setCfg({ ...cfg, show_quick_links: e.target.checked })}
                  />
                  Show Custom Quick Links
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Quick Links & Social Links */}
            <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-white">Footer Quick Links</h3>
                <button type="button" onClick={addQuickLink} className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white hover:bg-white/10 cursor-pointer">
                  <Plus className="h-3 w-3" /> Add Link
                </button>
              </div>
              {(cfg.quick_links || []).map((lnk, i) => (
                <div key={lnk.id} className="grid grid-cols-1 gap-2 sm:grid-cols-4 items-center">
                  <input
                    type="text"
                    placeholder="Label EN"
                    value={lnk.label_en}
                    onChange={(e) => {
                      const next = [...cfg.quick_links];
                      next[i] = { ...lnk, label_en: e.target.value };
                      setCfg({ ...cfg, quick_links: next });
                    }}
                    className={inputCls}
                  />
                  <input
                    type="text"
                    placeholder="Label RW"
                    value={lnk.label_rw}
                    onChange={(e) => {
                      const next = [...cfg.quick_links];
                      next[i] = { ...lnk, label_rw: e.target.value };
                      setCfg({ ...cfg, quick_links: next });
                    }}
                    className={inputCls}
                  />
                  <input
                    type="text"
                    placeholder="#design or https://..."
                    value={lnk.target}
                    onChange={(e) => {
                      const next = [...cfg.quick_links];
                      next[i] = { ...lnk, target: e.target.value };
                      setCfg({ ...cfg, quick_links: next });
                    }}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => setCfg({ ...cfg, quick_links: cfg.quick_links.filter((x) => x.id !== lnk.id) })}
                    className="mt-1 inline-flex items-center justify-center rounded-lg border border-red-500/30 p-2 text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}

              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <h3 className="font-display text-sm font-semibold text-white">Social Media Links</h3>
                <button type="button" onClick={addSocialLink} className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] text-white hover:bg-white/10 cursor-pointer">
                  <Plus className="h-3 w-3" /> Add Social
                </button>
              </div>
              {(cfg.social_links || []).map((soc, i) => (
                <div key={soc.id} className="grid grid-cols-1 gap-2 sm:grid-cols-4 items-center">
                  <select
                    value={soc.platform}
                    onChange={(e) => {
                      const next = [...cfg.social_links];
                      next[i] = { ...soc, platform: e.target.value as WebsiteSocialLink['platform'] };
                      setCfg({ ...cfg, social_links: next });
                    }}
                    className={inputCls}
                  >
                    <option value="instagram">Instagram</option>
                    <option value="facebook">Facebook</option>
                    <option value="youtube">YouTube</option>
                    <option value="tiktok">TikTok</option>
                    <option value="x">X</option>
                    <option value="linkedin">LinkedIn</option>
                    <option value="website">Website</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Label"
                    value={soc.label}
                    onChange={(e) => {
                      const next = [...cfg.social_links];
                      next[i] = { ...soc, label: e.target.value };
                      setCfg({ ...cfg, social_links: next });
                    }}
                    className={inputCls}
                  />
                  <input
                    type="url"
                    placeholder="https://..."
                    value={soc.url}
                    onChange={(e) => {
                      const next = [...cfg.social_links];
                      next[i] = { ...soc, url: e.target.value };
                      setCfg({ ...cfg, social_links: next });
                    }}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => setCfg({ ...cfg, social_links: cfg.social_links.filter((x) => x.id !== soc.id) })}
                    className="mt-1 inline-flex items-center justify-center rounded-lg border border-red-500/30 p-2 text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Legal Copyright, Privacy & Terms */}
            <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-white">Copyright, Privacy Policy & Terms</h3>
              <div>
                <label className="block text-[11px] text-stone-400">Copyright Text</label>
                <input
                  type="text"
                  value={cfg.legal_copyright}
                  onChange={(e) => setCfg({ ...cfg, legal_copyright: e.target.value })}
                  placeholder="© 2026 ONE AND ONLY DESIGNERS GROUP LTD"
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] text-stone-400">Privacy Policy (EN)</label>
                  <textarea rows={3} value={cfg.legal_privacy_en} onChange={(e) => setCfg({ ...cfg, legal_privacy_en: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Privacy Policy (RW)</label>
                  <textarea rows={3} value={cfg.legal_privacy_rw} onChange={(e) => setCfg({ ...cfg, legal_privacy_rw: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Terms of Service (EN)</label>
                  <textarea rows={3} value={cfg.legal_terms_en} onChange={(e) => setCfg({ ...cfg, legal_terms_en: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[11px] text-stone-400">Terms of Service (RW)</label>
                  <textarea rows={3} value={cfg.legal_terms_rw} onChange={(e) => setCfg({ ...cfg, legal_terms_rw: e.target.value })} className={inputCls} />
                </div>
              </div>
              <button
                type="submit"
                disabled={savingFooter}
                className="w-full rounded-lg bg-[#C7A6C7] py-2.5 text-xs font-semibold text-[#0B0A0E] hover:bg-[#d8bdd8] disabled:opacity-50 cursor-pointer"
              >
                {savingFooter ? 'Saving Footer Settings...' : 'Save Website Footer & Legal Info Live'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* SUBTAB 3: PROMOTION STUDIO */}
      {subTab === 'promos' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Promotion Form */}
          <form onSubmit={handleSubmitPromo} className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#C7A6C7]" />
                {editingPromoId ? 'Edit Promotion Banner' : 'Create Website Promotion'}
              </h3>
              {editingPromoId && (
                <button
                  type="button"
                  onClick={resetPromoForm}
                  className="text-xs text-stone-400 underline hover:text-white cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-stone-400">Eyebrow (EN)</label>
                <input type="text" value={eyebrowEn} onChange={(e) => setEyebrowEn(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Discount / Highlight Badge</label>
                <input type="text" value={highlightText} onChange={(e) => setHighlightText(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Headline (EN) *</label>
                <input type="text" required value={headlineEn} onChange={(e) => setHeadlineEn(e.target.value)} placeholder="Holiday Studio & Print Offer" className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Headline (RW)</label>
                <input type="text" value={headlineRw} onChange={(e) => setHeadlineRw(e.target.value)} placeholder="Poromosiyo y'Ibirori" className={inputCls} />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] text-stone-400">Announcement Strip Text (EN) *</label>
                <input type="text" required value={announcementEn} onChange={(e) => setAnnouncementEn(e.target.value)} placeholder="15% off studio sessions & large banners!" className={inputCls} />
              </div>
              <div className="col-span-2">
                <label className="block text-[11px] text-stone-400">Announcement Strip Text (RW)</label>
                <input type="text" value={announcementRw} onChange={(e) => setAnnouncementRw(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Full Modal Description (EN)</label>
                <textarea rows={2} value={fullDescEn} onChange={(e) => setFullDescEn(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Full Modal Description (RW)</label>
                <textarea rows={2} value={fullDescRw} onChange={(e) => setFullDescRw(e.target.value)} className={inputCls} />
              </div>
            </div>

            {/* CTA & Scheduling */}
            <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
              <div>
                <label className="block text-[11px] text-stone-400">CTA Label (EN)</label>
                <input type="text" value={ctaLabelEn} onChange={(e) => setCtaLabelEn(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">CTA Label (RW)</label>
                <input type="text" value={ctaLabelRw} onChange={(e) => setCtaLabelRw(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">CTA Action</label>
                <select value={ctaDest} onChange={(e) => setCtaDest(e.target.value as typeof ctaDest)} className={inputCls}>
                  <option value="department">Open Service Category</option>
                  <option value="catalog_item">Open Specific Service</option>
                  <option value="direct_chat">Start Direct Reception Chat</option>
                  <option value="url">Custom Link / Section</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Target Value</label>
                {ctaDest === 'catalog_item' ? (
                  <select value={ctaTargetVal} onChange={(e) => setCtaTargetVal(e.target.value)} className={inputCls}>
                    <option value="">Select Catalog Service...</option>
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title_en} ({c.department})
                      </option>
                    ))}
                  </select>
                ) : ctaDest === 'department' ? (
                  <select
                    value={targetDept}
                    onChange={(e) => {
                      const d = e.target.value as 'design' | 'studio';
                      setTargetDept(d);
                      setCtaTargetVal(d);
                    }}
                    className={inputCls}
                  >
                    <option value="studio">Cinematography</option>
                    <option value="design">Design Product</option>
                  </select>
                ) : (
                  <input type="text" value={ctaTargetVal} onChange={(e) => setCtaTargetVal(e.target.value)} placeholder="https://... or #design" className={inputCls} />
                )}
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Starts At (Optional)</label>
                <input type="datetime-local" value={startsAtStr} onChange={(e) => setStartsAtStr(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-[11px] text-stone-400">Expires At (Optional)</label>
                <input type="datetime-local" value={expiresAtStr} onChange={(e) => setExpiresAtStr(e.target.value)} className={inputCls} />
              </div>
            </div>

            {/* Banner Image */}
            <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:grid-cols-3 items-end">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-stone-400">Banner Image URL</label>
                <input type="text" value={bannerImg} onChange={(e) => setBannerImg(e.target.value)} className={inputCls} />
              </div>
              <label className="flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs text-white hover:bg-white/10 cursor-pointer">
                <Upload className="h-3.5 w-3.5 text-[#C7A6C7]" />
                {uploadingImageKey === 'promo' ? 'Uploading...' : 'Upload'}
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

            {/* Visual Style & Motion Controls */}
            <div className="space-y-3 border-t border-white/10 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C7A6C7]">
                Style, Animation & Interactivity Presets
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="block text-[10px] text-stone-400">Layout</label>
                  <select value={styleCfg.layout} onChange={(e) => setStyleCfg({ ...styleCfg, layout: e.target.value as PromotionStyleConfig['layout'] })} className={inputCls}>
                    <option value="editorial">Editorial</option>
                    <option value="split">Split</option>
                    <option value="spotlight">Spotlight</option>
                    <option value="minimal">Minimal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-stone-400">Motion Preset</label>
                  <select value={animCfg.preset} onChange={(e) => setAnimCfg({ ...animCfg, preset: e.target.value as PromotionAnimationConfig['preset'] })} className={inputCls}>
                    <option value="crossfade">Crossfade</option>
                    <option value="slide">Slide</option>
                    <option value="fade">Fade</option>
                    <option value="zoom">Zoom</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-stone-400">Duration (ms)</label>
                  <input type="number" min={2000} max={20000} step={500} value={animCfg.durationMs} onChange={(e) => setAnimCfg({ ...animCfg, durationMs: Number(e.target.value || 6500) })} className={inputCls} />
                </div>
                <div>
                  <label className="block text-[10px] text-stone-400">Corners</label>
                  <select value={styleCfg.cornerRadius} onChange={(e) => setStyleCfg({ ...styleCfg, cornerRadius: e.target.value as PromotionStyleConfig['cornerRadius'] })} className={inputCls}>
                    <option value="rounded">Rounded</option>
                    <option value="soft">Soft Pill</option>
                    <option value="sharp">Sharp</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0D0C11] px-2.5 py-1.5 text-[11px]">
                  <span>Background</span>
                  <input type="color" value={styleCfg.bgColor} onChange={(e) => setStyleCfg({ ...styleCfg, bgColor: e.target.value })} className="h-5 w-7 cursor-pointer bg-transparent" />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0D0C11] px-2.5 py-1.5 text-[11px]">
                  <span>Text</span>
                  <input type="color" value={styleCfg.textColor} onChange={(e) => setStyleCfg({ ...styleCfg, textColor: e.target.value })} className="h-5 w-7 cursor-pointer bg-transparent" />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0D0C11] px-2.5 py-1.5 text-[11px]">
                  <span>CTA Accent</span>
                  <input type="color" value={styleCfg.accentColor} onChange={(e) => setStyleCfg({ ...styleCfg, accentColor: e.target.value })} className="h-5 w-7 cursor-pointer bg-transparent" />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] text-stone-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={animCfg.autoplay} onChange={(e) => setAnimCfg({ ...animCfg, autoplay: e.target.checked })} />
                  Autoplay Slides
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={animCfg.expandOnHover} onChange={(e) => setAnimCfg({ ...animCfg, expandOnHover: e.target.checked })} />
                  Zoom on Hover
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={animCfg.expandOnClick} onChange={(e) => setAnimCfg({ ...animCfg, expandOnClick: e.target.checked })} />
                  Expand Modal on Click
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={animCfg.pauseWhileReading} onChange={(e) => setAnimCfg({ ...animCfg, pauseWhileReading: e.target.checked })} />
                  Pause While Reading
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={animCfg.showControls} onChange={(e) => setAnimCfg({ ...animCfg, showControls: e.target.checked })} />
                  Show Prev/Next Arrows
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={animCfg.showIndicators} onChange={(e) => setAnimCfg({ ...animCfg, showIndicators: e.target.checked })} />
                  Show Slide Dots
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPromo}
              className="w-full rounded-lg bg-[#C7A6C7] py-2.5 text-xs font-semibold text-[#0B0A0E] hover:bg-[#d8bdd8] disabled:opacity-50 cursor-pointer"
            >
              {savingPromo
                ? 'Saving Promotion...'
                : editingPromoId
                ? 'Save Promotion Changes Live'
                : 'Publish Promotion to Website'}
            </button>
          </form>

          {/* Right Column: Live Responsive Preview + Reorderable List */}
          <div className="space-y-5 lg:col-span-6">
            {/* Live Preview */}
            <div className="rounded-2xl border border-white/10 bg-[#141219] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-white">Live Banner Preview</h3>
                <div className="flex items-center gap-1 rounded-full border border-white/10 bg-[#0D0C11] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('desktop')}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 cursor-pointer ${
                      previewMode === 'desktop' ? 'bg-white text-[#0B0A0E] font-semibold' : 'text-stone-400'
                    }`}
                  >
                    <Monitor className="h-3 w-3" /> Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('mobile')}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 cursor-pointer ${
                      previewMode === 'mobile' ? 'bg-white text-[#0B0A0E] font-semibold' : 'text-stone-400'
                    }`}
                  >
                    <Smartphone className="h-3 w-3" /> Mobile
                  </button>
                </div>
              </div>

              <div
                style={{ backgroundColor: styleCfg.bgColor, color: styleCfg.textColor }}
                className={`relative mx-auto overflow-hidden border border-white/15 p-5 shadow-xl transition-transform ${
                  previewMode === 'mobile' ? 'max-w-[340px]' : 'w-full'
                } ${
                  styleCfg.cornerRadius === 'sharp' ? 'rounded-lg' : styleCfg.cornerRadius === 'soft' ? 'rounded-[32px]' : 'rounded-[24px]'
                } ${animCfg.expandOnHover ? 'hover:scale-[1.015]' : ''}`}
              >
                <img
                  src={bannerImg}
                  alt="Preview"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
                />
                <div className="relative z-10 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200">{eyebrowEn}</p>
                  <h4 className="mt-1 font-display text-2xl font-extrabold uppercase">
                    {headlineEn || 'Your Promotion Headline'}
                  </h4>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
                    <span
                      style={{ backgroundColor: styleCfg.accentColor }}
                      className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold text-white"
                    >
                      {ctaLabelEn || 'BOOK NOW'} <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                    <span className="font-display text-2xl font-extrabold">{highlightText}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Active & Saved Promotions List with Reorder */}
            <div className="rounded-2xl border border-white/10 bg-[#141219] p-5">
              <h3 className="font-display text-sm font-semibold text-white">
                Active & Saved Promotions ({promotionsList.length})
              </h3>
              <div className="mt-4 space-y-3 max-h-[460px] overflow-y-auto">
                {promotionsList.map((promo, idx) => (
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
                        {(promo.starts_at || promo.expires_at) && (
                          <p className="mt-0.5 font-mono text-[10px] text-stone-500">
                            {promo.starts_at ? `From ${new Date(promo.starts_at).toLocaleDateString()} ` : ''}
                            {promo.expires_at ? `Until ${new Date(promo.expires_at).toLocaleDateString()}` : ''}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMovePromo(idx, -1)}
                        title="Move Up"
                        className="rounded-lg border border-white/10 p-1.5 text-stone-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === promotionsList.length - 1}
                        onClick={() => handleMovePromo(idx, 1)}
                        title="Move Down"
                        className="rounded-lg border border-white/10 p-1.5 text-stone-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => loadPromoForEdit(promo)}
                        title="Edit promotion"
                        className="rounded-lg border border-white/15 p-1.5 text-[#C7A6C7] hover:bg-white/10 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePromoActive(promo)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer ${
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
    </div>
  );
};
