import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Globe,
  Layers,
  MessageSquare,
  Moon,
  Sparkles,
  Sun,
  User,
  X,
} from 'lucide-react';
import { copy } from '../lib/i18n';
import type { CatalogItem, CompanyInfo, Language, PromotionItem, UserProfile } from '../types';
import { CompanyLogo } from './CompanyLogo';

interface PublicStorefrontProps {
  company: CompanyInfo | null;
  catalog: CatalogItem[];
  promotions: PromotionItem[];
  lang: Language;
  onChangeLang: (lang: Language) => void;
  user: UserProfile | null;
  onOpenAuth: (mode: 'client' | 'staff' | 'admin', pendingItem?: CatalogItem) => void;
  onOrderItem: (item: CatalogItem) => void;
  onDirectContact: () => void;
  onOpenWorkspace: () => void;
  onLogout: () => void;
}

interface PromoSlide {
  id: string;
  eyebrowEn: string;
  eyebrowRw: string;
  headlineEn: string;
  headlineRw: string;
  highlightEn: string;
  highlightRw: string;
  announcementEn: string;
  announcementRw: string;
  imageUrl: string;
  targetDepartment: 'design' | 'studio';
}

const FALLBACK_PROMO: PromotionItem = {
  id: 'default-promo',
  eyebrow_en: 'LIMITED SEASON OFFER',
  eyebrow_rw: 'IGABANYWA RY’UKUBOZA',
  headline_en: 'December Discount',
  headline_rw: 'Igabanywa ry’Ukuboza',
  highlight_text: '10%',
  announcement_en: 'Active Promo: 10% December Discount on Design Products & Studio Cinematography',
  announcement_rw: 'Poromosiyo Iriho: Igabanywa rya 10% ku Bishushanyo no Gufata Amashusho muri Studio',
  cta_label_en: 'BOOK NOW',
  cta_label_rw: 'FATA GAHUNDA',
  banner_image_url: '/src/assets/images/service_portrait_studio_1796496174337.jpg',
  target_department: 'studio',
  is_active: 1,
  sort_order: 1,
  created_at: 0,
};

export const PublicStorefront: React.FC<PublicStorefrontProps> = ({
  company,
  catalog,
  promotions,
  lang,
  onChangeLang,
  user,
  onOpenAuth,
  onOrderItem,
  onDirectContact,
  onOpenWorkspace,
  onLogout,
}) => {
  const t = copy[lang];
  const [darkTheme, setDarkTheme] = useState(true);
  const [activeView, setActiveView] = useState<'overview' | 'design' | 'studio'>('overview');
  const [promoIdx, setPromoIdx] = useState(0);
  const [promoPaused, setPromoPaused] = useState(false);
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const sectionRef = useRef<HTMLDivElement | null>(null);

  const brandName = company?.name || 'ONE AND ONLY DESIGNERS GROUP LTD';
  const slides = promotions.length > 0 ? promotions : [FALLBACK_PROMO];

  useEffect(() => {
    if (promoIdx >= slides.length) {
      setPromoIdx(0);
    }
  }, [slides.length, promoIdx]);

  // Auto-advance promotional carousel every 6s unless hovered
  useEffect(() => {
    if (promoPaused || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setPromoIdx((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [promoPaused, slides.length]);

  const currentSlide = slides[promoIdx % slides.length] || FALLBACK_PROMO;
  const designCoverUrl = company?.design_cover_url || '/src/assets/images/service_graphic_branding_1796496175519.jpg';
  const cinemaCoverUrl = company?.cinema_cover_url || '/src/assets/images/service_event_photography_1796496175557.jpg';
  const locationLabel = company?.location || 'RWANDA - WEST PROVINCE - NYAMASHEKE DISTRICT - TYAZO CITY';

  const designItems = catalog.filter((item) => item.department === 'design');
  const cinemaItems = catalog.filter((item) => item.department === 'studio');
  const activeItems = activeView === 'design' ? designItems : activeView === 'studio' ? cinemaItems : [];

  const handleOrderClick = (item: CatalogItem) => {
    setSelectedItem(null);
    if (!user) {
      onOpenAuth('client', item);
      return;
    }
    if (user.role === 'client') {
      onOrderItem(item);
      return;
    }
    onOpenWorkspace();
  };

  const handleBookNowFromPromo = () => {
    const matchingItem =
      catalog.find((i) => i.department === currentSlide.target_department) || catalog[0] || undefined;
    if (!user) {
      onOpenAuth('client', matchingItem);
      return;
    }
    if (user.role === 'client' && matchingItem) {
      onOrderItem(matchingItem);
      return;
    }
    onOpenWorkspace();
  };

  const navigateToCategory = (target: 'overview' | 'design' | 'studio') => {
    setActiveView(target);
    // Smooth scroll directly to the content section just below the preserved header + promo banner
    window.requestAnimationFrame(() => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const bgMain = darkTheme
    ? 'bg-[#041812] text-stone-100'
    : 'bg-[#F3F8F5] text-[#0D1E17]';

  const headerSurface = darkTheme
    ? 'border-white/25 bg-[#041812]/92 text-stone-100'
    : 'border-emerald-900/15 bg-white/95 text-[#0D1E17]';

  return (
    <div className={`min-h-screen relative transition-colors duration-300 ${bgMain}`}>
      {/* Deep Forest-Emerald Atmospheric Radial Background Glow (matching attached PDF) */}
      {darkTheme && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(circle_at_50%_42%,rgba(19,122,95,0.42)_0%,rgba(6,44,33,0.78)_45%,rgba(2,15,11,0.98)_85%)]"
        />
      )}

      {/* 1. STICKY HEADER — Consistently visible across all category interactions */}
      <header className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors duration-300 ${headerSurface}`}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Left: Company Logo + Full Company Title */}
          <button
            type="button"
            onClick={() => navigateToCategory('overview')}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
          >
            <CompanyLogo
              className="h-12 w-auto max-w-[96px] transition-transform duration-200 group-hover:scale-105"
              darkBackground={darkTheme}
            />

            <div className="min-w-0">
              <span className="block font-display text-sm font-bold tracking-wide text-[#22C55E] sm:text-xl md:text-2xl truncate">
                {brandName}
              </span>
              <span className={`hidden sm:block text-[11px] truncate ${darkTheme ? 'text-emerald-200/75' : 'text-emerald-900/75'}`}>
                {locationLabel}
              </span>
            </div>
          </button>

          {/* Right: Language Toggle, Theme Sun/Moon Icon, Account / Login Icon */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Bilingual Toggle */}
            <div
              className={`flex items-center rounded-lg border p-0.5 text-xs ${
                darkTheme ? 'border-white/15 bg-white/[0.04]' : 'border-emerald-900/15 bg-emerald-950/5'
              }`}
            >
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#22C55E] text-[#041812]'
                    : darkTheme
                    ? 'text-stone-300 hover:text-white'
                    : 'text-stone-600 hover:text-[#0D1E17]'
                }`}
              >
                <Globe className="h-3 w-3 hidden sm:inline" />
                EN
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('rw')}
                className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                  lang === 'rw'
                    ? 'bg-[#22C55E] text-[#041812]'
                    : darkTheme
                    ? 'text-stone-300 hover:text-white'
                    : 'text-stone-600 hover:text-[#0D1E17]'
                }`}
              >
                RW
              </button>
            </div>

            {/* Sun / Moon Theme Toggle (matching screenshot sun icon) */}
            <button
              type="button"
              onClick={() => setDarkTheme((d) => !d)}
              aria-label={darkTheme ? 'Switch to light theme' : 'Switch to dark emerald theme'}
              title={darkTheme ? 'Light theme' : 'Dark emerald theme'}
              className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                darkTheme
                  ? 'border-white/15 bg-white/[0.04] text-white hover:bg-white/10'
                  : 'border-emerald-900/15 bg-white text-[#0D1E17] hover:bg-emerald-50'
              }`}
            >
              {darkTheme ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            {/* Direct Contact Us / Chat with Our Team CTA */}
            <button
              type="button"
              onClick={onDirectContact}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#22C55E] px-3.5 text-xs font-bold text-[#041812] hover:bg-[#34D399] transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
            >
              <MessageSquare className="h-4 w-4" />
              <span className="hidden md:inline">{lang === 'rw' ? 'Twandikire' : 'Contact Us'}</span>
              <span className="md:hidden">{lang === 'rw' ? 'Chat' : 'Chat'}</span>
            </button>

            {/* User Login / Portal Button */}
            {user ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenWorkspace}
                  className={`inline-flex h-10 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    darkTheme
                      ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                      : 'border-emerald-900/20 bg-emerald-50 text-[#041812] hover:bg-emerald-100'
                  }`}
                >
                  <User className="h-4 w-4" />
                  <span className="hidden sm:inline">{t.openWorkspace}</span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className={`text-xs underline underline-offset-2 cursor-pointer hidden md:inline ${
                    darkTheme ? 'text-stone-300 hover:text-white' : 'text-stone-600 hover:text-black'
                  }`}
                >
                  Log out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('client')}
                aria-label="Open Sign In (Client, Staff, or Admin)"
                title="Client, Staff & Admin Sign In"
                className={`inline-flex h-10 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition-all cursor-pointer ${
                  darkTheme
                    ? 'border-white/20 bg-white text-[#041812] hover:bg-emerald-100'
                    : 'border-emerald-950/20 bg-[#041812] text-white hover:bg-emerald-900'
                }`}
              >
                <User className="h-4 w-4" />
                <span className="hidden sm:inline">{t.signIn}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* 2. PERSISTENT PROMOTIONAL ANNOUNCEMENT & CAROUSEL BANNER (Never disappears during category navigation) */}
      <section
        aria-label="Active Promotions"
        className={`relative z-30 border-b transition-colors duration-300 ${
          darkTheme
            ? 'border-white/10 bg-[#03130E]/75 backdrop-blur-md'
            : 'border-emerald-900/10 bg-white/80 backdrop-blur-md'
        }`}
      >
        <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
          {/* Active Promotional Announcement Line */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#F97316]" />
              <p className={`truncate font-medium ${darkTheme ? 'text-emerald-100' : 'text-emerald-950'}`}>
                {lang === 'rw' ? currentSlide.announcement_rw : currentSlide.announcement_en}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!user && (
                <button
                  type="button"
                  onClick={() => onOpenAuth('staff')}
                  className={`text-xs font-medium underline underline-offset-4 cursor-pointer ${
                    darkTheme ? 'text-[#4ADE80] hover:text-emerald-200' : 'text-emerald-800 hover:text-emerald-950'
                  }`}
                >
                  Staff / Admin
                </button>
              )}
            </div>
          </div>

          {/* Persistent Discount / Promotional Carousel Banner */}
          <div
            onMouseEnter={() => setPromoPaused(true)}
            onMouseLeave={() => setPromoPaused(false)}
            className="relative mx-auto max-w-3xl overflow-hidden rounded-[26px] border border-white/15 bg-gradient-to-r from-[#6D0D13] via-[#9E151E] to-[#5B0B10] shadow-2xl"
          >
            <img
              src={currentSlide.banner_image_url}
              alt={lang === 'rw' ? currentSlide.headline_rw : currentSlide.headline_en}
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-45 mix-blend-luminosity transition-opacity duration-500"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#58080D]/90 via-[#881119]/65 to-[#58080D]/80"
            />

            <div className="relative z-10 flex items-center justify-between gap-3 px-3 py-5 sm:px-6 sm:py-7">
              <button
                type="button"
                onClick={() => setPromoIdx((prev) => (prev - 1 + slides.length) % slides.length)}
                aria-label="Previous promotion"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/25 text-white hover:bg-white/40 transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <div className="flex-1 text-center px-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-amber-200">
                  {lang === 'rw' ? currentSlide.eyebrow_rw : currentSlide.eyebrow_en}
                </p>
                <h2 className="mt-1 font-display text-2xl font-extrabold uppercase tracking-tight text-[#ECFDF5] drop-shadow sm:text-4xl">
                  {lang === 'rw' ? currentSlide.headline_rw : currentSlide.headline_en}
                </h2>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-3 sm:gap-5">
                  <button
                    type="button"
                    onClick={handleBookNowFromPromo}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#F97316] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white shadow-lg hover:bg-[#EA580C] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {lang === 'rw' ? currentSlide.cta_label_rw || 'FATA GAHUNDA' : currentSlide.cta_label_en || 'BOOK NOW'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <span className="font-display text-3xl font-extrabold text-white drop-shadow sm:text-4xl tabular-nums">
                    {currentSlide.highlight_text}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPromoIdx((prev) => (prev + 1) % slides.length)}
                aria-label="Next promotion"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/25 text-white hover:bg-white/40 transition-colors cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>

            {/* Carousel Slide Indicators */}
            <div className="relative z-10 flex justify-center gap-2 pb-3">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Show promotion ${idx + 1}`}
                  onClick={() => setPromoIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    promoIdx === idx ? 'w-6 bg-white' : 'w-2 bg-white/40 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 3. MAIN INTERACTIVE VIEWPORT (Smooth transitions without page reload) */}
      <main ref={sectionRef} className="relative z-10 mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Smooth Category Breadcrumb & Quick Switch Bar */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateToCategory('overview')}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                activeView === 'overview'
                  ? 'border-[#22C55E] bg-[#22C55E] text-[#041812] font-semibold'
                  : darkTheme
                  ? 'border-white/20 bg-white/[0.04] text-stone-200 hover:bg-white/10'
                  : 'border-emerald-900/20 bg-white text-[#0D1E17] hover:bg-emerald-50'
              }`}
            >
              {activeView !== 'overview' && <ArrowLeft className="h-3.5 w-3.5" />}
              {lang === 'rw' ? 'Ibice Byose' : 'All Categories'}
            </button>

            <button
              type="button"
              onClick={() => navigateToCategory('design')}
              className={`min-h-[40px] rounded-full border px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                activeView === 'design'
                  ? 'border-[#22C55E] bg-[#22C55E] text-[#041812] font-semibold'
                  : darkTheme
                  ? 'border-white/20 bg-white/[0.04] text-stone-200 hover:bg-white/10'
                  : 'border-emerald-900/20 bg-white text-[#0D1E17] hover:bg-emerald-50'
              }`}
            >
              Design Product ({designItems.length})
            </button>

            <button
              type="button"
              onClick={() => navigateToCategory('studio')}
              className={`min-h-[40px] rounded-full border px-4 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                activeView === 'studio'
                  ? 'border-[#22C55E] bg-[#22C55E] text-[#041812] font-semibold'
                  : darkTheme
                  ? 'border-white/20 bg-white/[0.04] text-stone-200 hover:bg-white/10'
                  : 'border-emerald-900/20 bg-white text-[#0D1E17] hover:bg-emerald-50'
              }`}
            >
              Cinematography ({cinemaItems.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onDirectContact}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                darkTheme
                  ? 'border-[#22C55E]/60 bg-[#22C55E]/15 text-[#4ADE80] hover:bg-[#22C55E] hover:text-[#041812]'
                  : 'border-emerald-700/40 bg-emerald-50 text-emerald-900 hover:bg-emerald-700 hover:text-white'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {lang === 'rw' ? 'Vugana n’Itsinda Ryacu' : 'Chat with Our Team'}
            </button>
            <p className={`hidden lg:block text-xs ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
              {t.heroKicker}
            </p>
          </div>
        </div>

        {/* ================================================================ */}
        {/* OVERVIEW: TWO MAIN INTERACTIVE CATEGORY CARDS                     */}
        {/* ================================================================ */}
        {activeView === 'overview' && (
          <div className="animate-[fadeIn_240ms_ease-out]">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-12">
              {/* Card 1: Design Product */}
              <div className="flex flex-col items-center">
                <h2 className={`mb-5 font-display text-2xl font-normal tracking-tight sm:text-3xl ${darkTheme ? 'text-white' : 'text-[#0D1E17]'}`}>
                  Design Product
                </h2>
                <button
                  type="button"
                  onClick={() => navigateToCategory('design')}
                  className={`group w-full rounded-[32px] border p-4 sm:p-5 text-left transition-all duration-300 ease-out cursor-pointer
                    active:scale-[0.98] md:hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]
                    ${
                      darkTheme
                        ? 'border-white/25 bg-white/[0.03] hover:border-[#22C55E] hover:bg-white/[0.06] hover:shadow-[0_24px_60px_rgba(34,197,94,0.22)]'
                        : 'border-emerald-900/20 bg-white shadow-sm hover:border-[#16A34A] hover:shadow-xl'
                    }`}
                >
                  <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-[22px] bg-[#0B231B]">
                    <img
                      src={designCoverUrl}
                      alt="Design Product - Engraving, Awards, Print & Branding"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-5">
                      <div>
                        <p className="text-xs font-medium text-emerald-300">
                          {designItems.length} {lang === 'rw' ? 'Serivisi' : 'Services Available'}
                        </p>
                        <p className="mt-0.5 font-display text-lg font-semibold text-white">
                          {lang === 'rw' ? 'Ibyapa, Logo, Ibihembo & Sticker' : 'Engraving, Branding & Large Print'}
                        </p>
                      </div>
                      <span className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#22C55E] px-4 text-xs font-bold text-[#041812] transition-transform duration-300 group-hover:translate-x-1">
                        {lang === 'rw' ? 'Reba' : 'Explore'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              </div>

              {/* Card 2: Cinematography */}
              <div className="flex flex-col items-center">
                <h2 className={`mb-5 font-display text-2xl font-normal tracking-tight sm:text-3xl ${darkTheme ? 'text-white' : 'text-[#0D1E17]'}`}>
                  Cinematography
                </h2>
                <button
                  type="button"
                  onClick={() => navigateToCategory('studio')}
                  className={`group w-full rounded-[32px] border p-4 sm:p-5 text-left transition-all duration-300 ease-out cursor-pointer
                    active:scale-[0.98] md:hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]
                    ${
                      darkTheme
                        ? 'border-white/25 bg-white/[0.03] hover:border-[#22C55E] hover:bg-white/[0.06] hover:shadow-[0_24px_60px_rgba(34,197,94,0.22)]'
                        : 'border-emerald-900/20 bg-white shadow-sm hover:border-[#16A34A] hover:shadow-xl'
                    }`}
                >
                  <div className="relative aspect-[4/4.2] w-full overflow-hidden rounded-[22px] bg-[#0B231B]">
                    <img
                      src={cinemaCoverUrl}
                      alt="Cinematography - Studio Camera Rig, Film & Event Photography"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-5">
                      <div>
                        <p className="text-xs font-medium text-emerald-300">
                          {cinemaItems.length} {lang === 'rw' ? 'Serivisi' : 'Services Available'}
                        </p>
                        <p className="mt-0.5 font-display text-lg font-semibold text-white">
                          {lang === 'rw' ? 'Studio Portraits, Ubukwe & Commercial 4K' : 'Studio Portraits, Events & 4K Film'}
                        </p>
                      </div>
                      <span className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[#22C55E] px-4 text-xs font-bold text-[#041812] transition-transform duration-300 group-hover:translate-x-1">
                        {lang === 'rw' ? 'Reba' : 'Explore'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Quick Capabilities Strip */}
            <div
              className={`mt-12 grid grid-cols-2 gap-6 border-y py-6 lg:grid-cols-4 ${
                darkTheme ? 'border-white/15' : 'border-emerald-900/15'
              }`}
            >
              <div>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#22C55E]">{t.stat1Val}</p>
                <p className={`mt-1 text-xs ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>{t.stat1Label}</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#22C55E]">{t.stat2Val}</p>
                <p className={`mt-1 text-xs ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>{t.stat2Label}</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#22C55E]">{t.stat3Val}</p>
                <p className={`mt-1 text-xs ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>{t.stat3Label}</p>
              </div>
              <div>
                <p className="font-mono text-lg font-semibold tabular-nums text-[#22C55E]">{t.stat4Val}</p>
                <p className={`mt-1 text-xs ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>{t.stat4Label}</p>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* CATEGORY DETAIL VIEW: DESIGN PRODUCT OR CINEMATOGRAPHY           */}
        {/* (Header + Promo Banner above remain 100% visible)                */}
        {/* ================================================================ */}
        {activeView !== 'overview' && (
          <div className="animate-[fadeIn_240ms_ease-out] space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/15 pb-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#22C55E]">
                  {activeView === 'design' ? 'Design Product Catalog' : 'Cinematography & Photography Catalog'}
                </p>
                <h2 className={`mt-1 font-display text-2xl font-semibold sm:text-3xl ${darkTheme ? 'text-white' : 'text-[#0D1E17]'}`}>
                  {activeView === 'design'
                    ? lang === 'rw'
                      ? 'Ibicuruzwa by’Igishushanyo & Icapwa'
                      : 'Design Product & Large-Format Craft'
                    : lang === 'rw'
                    ? 'Sinema, Studio & Amafoto'
                    : 'Cinematography & Studio Production'}
                </h2>
                <p className={`mt-1.5 max-w-2xl text-sm ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
                  {t.catalogSubtitle}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {activeItems.map((item) => {
                const title = lang === 'rw' ? item.title_rw : item.title_en;
                const category = lang === 'rw' ? item.category_rw : item.category_en;
                const description = lang === 'rw' ? item.description_rw : item.description_en;
                const turnaround = lang === 'rw' ? item.turnaround_rw : item.turnaround_en;

                return (
                  <article
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    className={`group flex flex-col overflow-hidden rounded-2xl border transition-all duration-300 cursor-pointer
                      active:scale-[0.99] md:hover:-translate-y-1 ${
                        darkTheme
                          ? 'border-white/15 bg-[#072219]/85 hover:border-[#22C55E]/70 hover:shadow-[0_16px_40px_rgba(34,197,94,0.16)]'
                          : 'border-emerald-900/15 bg-white shadow-sm hover:border-[#16A34A] hover:shadow-lg'
                      }`}
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-emerald-950/30">
                      {brokenImages[item.id] ? (
                        <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-stone-400">
                          <Layers className="h-8 w-8 mb-2" />
                          <span className="text-xs font-medium">{title}</span>
                        </div>
                      ) : (
                        <img
                          src={item.image_url}
                          alt={title}
                          referrerPolicy="no-referrer"
                          onError={() => setBrokenImages((prev) => ({ ...prev, [item.id]: true }))}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <div className={`flex items-center gap-2 text-xs ${darkTheme ? 'text-emerald-200/75' : 'text-stone-500'}`}>
                          <span>{category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{turnaround}</span>
                        </div>
                        <h3 className={`mt-2 font-display text-lg font-semibold ${darkTheme ? 'text-white' : 'text-[#0D1E17]'}`}>
                          {title}
                        </h3>
                        <p className={`mt-2 text-sm leading-relaxed line-clamp-2 ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
                          {description}
                        </p>
                      </div>

                      <div className={`mt-5 flex items-center justify-between border-t pt-4 ${darkTheme ? 'border-white/10' : 'border-stone-100'}`}>
                        <span className={`text-xs ${darkTheme ? 'text-stone-400' : 'text-stone-500'}`}>{t.quoteNote}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOrderClick(item);
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#22C55E] px-3.5 py-1.5 text-xs font-bold text-[#041812] hover:bg-[#34D399] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {t.orderBookCta}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* How Ordering Works */}
        <section className={`mt-14 border-t pt-12 ${darkTheme ? 'border-white/15' : 'border-emerald-900/15'}`}>
          <h2 className={`font-display text-xl font-semibold ${darkTheme ? 'text-white' : 'text-[#0D1E17]'}`}>
            {t.processTitle}
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
            <div className={`rounded-2xl border p-5 ${darkTheme ? 'border-white/10 bg-white/[0.02]' : 'border-emerald-900/10 bg-white'}`}>
              <h3 className="font-display text-base font-semibold text-[#22C55E]">{t.process1Title}</h3>
              <p className={`mt-2 text-sm leading-relaxed ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
                {t.process1Body}
              </p>
            </div>
            <div className={`rounded-2xl border p-5 ${darkTheme ? 'border-white/10 bg-white/[0.02]' : 'border-emerald-900/10 bg-white'}`}>
              <h3 className="font-display text-base font-semibold text-[#22C55E]">{t.process2Title}</h3>
              <p className={`mt-2 text-sm leading-relaxed ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
                {t.process2Body}
              </p>
            </div>
            <div className={`rounded-2xl border p-5 ${darkTheme ? 'border-white/10 bg-white/[0.02]' : 'border-emerald-900/10 bg-white'}`}>
              <h3 className="font-display text-base font-semibold text-[#22C55E]">{t.process3Title}</h3>
              <p className={`mt-2 text-sm leading-relaxed ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
                {t.process3Body}
              </p>
            </div>
          </div>
        </section>
        {/* Direct Inquiry Banner */}
        <section
          className={`mt-12 rounded-2xl border p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4 ${
            darkTheme
              ? 'border-[#22C55E]/30 bg-gradient-to-r from-[#07291E] to-[#041A13]'
              : 'border-emerald-900/15 bg-white shadow-sm'
          }`}
        >
          <div>
            <h3 className={`font-display text-lg font-semibold ${darkTheme ? 'text-white' : 'text-[#0D1E17]'}`}>
              {lang === 'rw'
                ? 'Ufite igitekerezo kihariye cyangwa ikibazo?'
                : 'Need a custom quote or have questions before ordering?'}
            </h3>
            <p className={`mt-1 text-sm ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
              {lang === 'rw'
                ? 'Tangira ikiganiro ako kanya na reception utiriwe uhitamo igicuruzwa mbere.'
                : 'Start a direct conversation with our reception team right now — no product selection required.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onDirectContact}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#22C55E] px-5 py-2.5 text-sm font-bold text-[#041812] hover:bg-[#34D399] transition-colors cursor-pointer shrink-0"
          >
            <MessageSquare className="h-4 w-4" />
            {lang === 'rw' ? 'Chat with Our Team' : 'Chat with Our Team'}
          </button>
        </section>
      </main>

      {/* Footer */}
      <footer className={`relative z-10 border-t ${darkTheme ? 'border-white/15 bg-[#03120D]' : 'border-emerald-900/15 bg-white'}`}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs sm:px-6">
          <div className="flex items-center gap-3">
            <CompanyLogo className="h-10 w-auto" darkBackground={darkTheme} />
            <div>
              <p className="font-display font-bold text-[#22C55E]">{brandName}</p>
              <p className={`mt-1 ${darkTheme ? 'text-stone-400' : 'text-stone-600'}`}>{t.aboutBody}</p>
            </div>
          </div>
          <span className={darkTheme ? 'text-stone-400' : 'text-stone-600'}>
            {locationLabel}
          </span>
        </div>
      </footer>

      {/* Product / Service Detail Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className={`w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl ${
              darkTheme ? 'border-white/20 bg-[#072219] text-white' : 'border-stone-200 bg-white text-[#0D1E17]'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/9] w-full bg-black/40">
              <img
                src={selectedItem.image_url}
                alt={lang === 'rw' ? selectedItem.title_rw : selectedItem.title_en}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close"
                className="absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6">
              <div className={`flex items-center gap-2 text-xs ${darkTheme ? 'text-emerald-300' : 'text-stone-500'}`}>
                <span>{lang === 'rw' ? selectedItem.category_rw : selectedItem.category_en}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {lang === 'rw' ? selectedItem.turnaround_rw : selectedItem.turnaround_en}
                </span>
              </div>
              <h3 className="mt-2 font-display text-2xl font-semibold">
                {lang === 'rw' ? selectedItem.title_rw : selectedItem.title_en}
              </h3>
              <p className={`mt-3 text-sm leading-relaxed ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>
                {lang === 'rw' ? selectedItem.description_rw : selectedItem.description_en}
              </p>
              <p className={`mt-3 text-xs font-medium ${darkTheme ? 'text-emerald-200/80' : 'text-stone-500'}`}>
                {lang === 'rw' ? selectedItem.specs_rw : selectedItem.specs_en}
              </p>

              <div className={`mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-5 ${darkTheme ? 'border-white/10' : 'border-stone-100'}`}>
                <span className={`text-xs font-medium ${darkTheme ? 'text-stone-300' : 'text-stone-600'}`}>{t.quoteNote}</span>
                <button
                  type="button"
                  onClick={() => handleOrderClick(selectedItem)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#22C55E] px-5 py-2.5 text-sm font-bold text-[#041812] hover:bg-[#34D399] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t.orderBookCta}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
