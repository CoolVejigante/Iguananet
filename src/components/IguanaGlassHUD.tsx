/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Layer 2: The Glass HUD (Industrial UI, Navigation & Floating Telemetry)
 * Features the official IguanaNet Logo ("in." & Cyber Iguana mascot)
 * Mobile-first: >=44px touch targets, safe-area insets, dropdown menu for <1024px (touch equiv. to 1-3 + Intro),
 * and full Stage Mode exit button.
 */

import React, { useState } from 'react';
import {
  Terminal,
  Volume2,
  VolumeX,
  Eye,
  RectangleHorizontal,
  Globe,
  Briefcase,
  Menu,
  X,
  Gauge,
  Check
} from 'lucide-react';
import { soundEngine } from '../services/sound-effects';
import { useLanguage } from '../context/LanguageContext';
import { useInspectionData } from '../context/InspectionDataContext';
import { useQuality } from '../context/QualityContext';
import { QualityTier } from '../quality/qualityProfiles';
import { PWAInstallButton } from './PWAInstallButton';
import logoCompact from '../assets/images/iguananetconcept-removebg-preview2.png';

interface IguanaGlassHUDProps {
  isMuted: boolean;
  onToggleMute: () => void;
  isTheaterMode: boolean;
  isViewerExpanded?: boolean;
  onToggleTheaterMode: () => void;
  onOpenGatekeeper: () => void;
}

export const IguanaGlassHUD: React.FC<IguanaGlassHUDProps> = ({
  isMuted,
  onToggleMute,
  isTheaterMode,
  isViewerExpanded = false,
  onToggleTheaterMode,
  onOpenGatekeeper
}) => {
  const { language, setLanguage, t } = useLanguage();
  const { isBriefModalOpen, setIsBriefModalOpen } = useInspectionData();
  const { mode, tier, selectManualTier, enableAutoMode } = useQuality();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isQualityMenuOpen, setIsQualityMenuOpen] = useState(false);

  const tierLabel = (targetTier: QualityTier): string => {
    if (targetTier === 'HIGH') return t.hud.qualityHigh;
    if (targetTier === 'MEDIUM') return t.hud.qualityMedium;
    return t.hud.qualityLow;
  };

  const tierShortCode = (targetTier: QualityTier): string => {
    if (language === 'es') {
      return targetTier === 'HIGH' ? 'ALT' : targetTier === 'MEDIUM' ? 'MED' : 'BAJ';
    }
    return targetTier === 'HIGH' ? 'HI' : targetTier === 'MEDIUM' ? 'MED' : 'LOW';
  };

  const scrollTo = (id: string) => {
    soundEngine.playClickSound();
    setIsMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  };

  const handleSetLang = (newLang: 'es' | 'en') => {
    if (language !== newLang) {
      soundEngine.playClickSound();
      setLanguage(newLang);
    }
  };

  if (isViewerExpanded) {
    return null;
  }

  return (
    <header className="viewer-motion fixed top-0 left-0 right-0 z-30 pointer-events-none select-none pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      {/* Top Glass Navigation Bar */}
      <div className="mx-auto px-1.5 sm:px-6 lg:max-xl:px-3 py-2 sm:py-2.5 max-w-7xl lg:max-w-none flex items-center justify-between gap-1 sm:gap-3 lg:max-xl:gap-2 min-w-0 lg:grid lg:max-xl:grid-cols-[auto_minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {/* Official IguanaNet Logo */}
        <button
          type="button"
          onClick={() => scrollTo('inspection-bay')}
          className="viewer-focus-ring min-h-[44px] min-w-[44px] flex items-center justify-center gap-2.5 bg-[#162937]/90 hover:bg-[#1a3142] backdrop-blur-md border border-[#99EEFF]/30 px-2 sm:px-3 lg:max-xl:px-2 py-1 clip-chamfer-45 pointer-events-auto shadow-lg transition-all duration-150 cursor-pointer group shrink-0 lg:justify-self-start"
          title="IguanaNet - Luis Casanova Portfolio"
          aria-label="IguanaNet - Ir al visor 3D"
        >
          <img
            src={logoCompact}
            alt="IguanaNet Logo"
            className="h-7 sm:h-9 lg:max-xl:h-7 w-auto object-contain filter drop-shadow-[0_0_10px_rgba(153,238,255,0.4)]"
          />
          <div className="hidden xl:flex flex-col text-left border-l border-[#99EEFF]/20 pl-2.5">
            <span className="font-heading font-black text-white text-xs tracking-wider group-hover:text-[#99EEFF] transition-colors duration-150">
              LUIS CASANOVA
            </span>
            <span className="text-[10px] font-mono-telemetry text-slate-400">
              {t.hud.roleSubtitle}
            </span>
          </div>
        </button>

        {/* Desktop Section Navigation Tabs (>= 1024px inline with logo & controls) */}
        <nav className="hidden lg:flex lg:justify-self-center items-center gap-0.5 2xl:gap-1 bg-[#162937]/90 backdrop-blur-md border border-[#99EEFF]/30 p-1 clip-chamfer-45 pointer-events-auto shadow-lg text-[11px] lg:max-[87.4375rem]:text-[10px] lg:max-[87.4375rem]:tracking-tight 2xl:text-xs font-mono-telemetry whitespace-nowrap">
          <button
            type="button"
            onClick={() => scrollTo('inspection-bay')}
            className="viewer-focus-ring min-h-[44px] px-2.5 lg:max-[87.4375rem]:px-1.5 py-1.5 rounded hover:bg-[#244156] text-[#99EEFF] hover:text-white transition-colors duration-150 flex items-center gap-1 font-bold cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-[#F57E00] shrink-0" />
            <span>{t.hud.navInspectionBay}</span>
          </button>
          <span className="text-slate-600">/</span>
          <button
            type="button"
            onClick={() => scrollTo('catalogo-produccion')}
            className="viewer-focus-ring min-h-[44px] px-2.5 lg:max-[87.4375rem]:px-1.5 py-1.5 rounded hover:bg-[#244156] text-slate-300 hover:text-[#99EEFF] transition-colors duration-150 cursor-pointer"
          >
            {t.hud.navCatalog}
          </button>
          <span className="text-slate-600">/</span>
          <button
            type="button"
            onClick={() => scrollTo('identity-hub')}
            className="viewer-focus-ring min-h-[44px] px-2.5 lg:max-[87.4375rem]:px-1.5 py-1.5 rounded hover:bg-[#244156] text-slate-300 hover:text-[#99EEFF] transition-colors duration-150 cursor-pointer"
          >
            {t.hud.navManifesto}
          </button>
          <span className="text-slate-600">/</span>
          <button
            type="button"
            onClick={() => scrollTo('trajectory-matrix')}
            className="viewer-focus-ring min-h-[44px] px-2.5 lg:max-[87.4375rem]:px-1.5 py-1.5 rounded hover:bg-[#244156] text-slate-300 hover:text-[#99EEFF] transition-colors duration-150 cursor-pointer"
          >
            {t.hud.navRoadmap}
          </button>
        </nav>

        {/* Tactical Controls & Top Bar Language Switcher */}
        <div className="flex items-center gap-1 sm:gap-1.5 lg:max-xl:gap-1 pointer-events-auto min-w-0 lg:justify-self-end">
          {/* Compact Single-Tap Language Toggle for < 640px and 1024-1535px */}
          <button
            type="button"
            onClick={() => handleSetLang(language === 'es' ? 'en' : 'es')}
            className="viewer-focus-ring flex sm:hidden lg:max-[95.9375rem]:flex min-h-[44px] min-w-[44px] px-2 bg-[#162937]/95 border border-[#99EEFF]/45 rounded font-mono-telemetry text-xs font-bold text-[#99EEFF] items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer"
            title={t.hud.langToggleTooltip}
            aria-label={t.hud.langToggleTooltip}
          >
            {language.toUpperCase()}
          </button>

          {/* Desktop/Tablet Bilingual Switcher: [ ES | EN ] */}
          <div
            className="hidden sm:flex lg:max-[95.9375rem]:hidden items-center bg-[#162937]/95 hover:bg-[#1a3142] border border-[#99EEFF]/40 rounded p-0.5 shadow-md font-mono-telemetry text-xs transition-all duration-150"
            title={t.hud.langToggleTooltip}
          >
            <Globe className="hidden min-[100rem]:block w-3.5 h-3.5 text-[#99EEFF] mx-1.5 shrink-0" />
            <button
              type="button"
              onClick={() => handleSetLang('es')}
              className={`viewer-focus-ring min-h-[44px] min-w-[44px] px-1.5 2xl:px-2 rounded text-[11px] font-bold transition-all duration-150 cursor-pointer ${
                language === 'es'
                  ? 'bg-[#99EEFF] text-black shadow-[0_0_10px_rgba(153,238,255,0.6)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              ES
            </button>
            <span className="text-slate-600 px-0.5">/</span>
            <button
              type="button"
              onClick={() => handleSetLang('en')}
              className={`viewer-focus-ring min-h-[44px] min-w-[44px] px-1.5 2xl:px-2 rounded text-[11px] font-bold transition-all duration-150 cursor-pointer ${
                language === 'en'
                  ? 'bg-[#99EEFF] text-black shadow-[0_0_10px_rgba(153,238,255,0.6)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>

          {/* Client Brief Mode Button */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClickSound();
              setIsMobileMenuOpen(false);
              setIsBriefModalOpen(true);
              scrollTo('inspection-bay');
            }}
            className={`viewer-focus-ring min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 px-2 sm:px-2.5 py-2 border rounded text-[11px] sm:text-xs font-mono-telemetry font-bold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer ${
              isBriefModalOpen
                ? 'bg-[#F57E00] text-black border-[#F57E00]'
                : 'bg-[#162937]/90 hover:bg-[#244156] border-[#99EEFF]/35 text-[#99EEFF]'
            }`}
            title={t.hud.briefTooltip}
          >
            <Briefcase className="w-3.5 h-3.5 hidden sm:inline shrink-0" />
            <span className="lg:max-[95.9375rem]:hidden">{t.hud.briefBtn}</span>
          </button>

          {/* Re-open Gatekeeper Intro (Desktop inline; inside mobile menu on <1024px) */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClickSound();
              onOpenGatekeeper();
            }}
            className="viewer-focus-ring hidden lg:flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2.5 lg:max-[95.9375rem]:px-2 py-2 bg-[#162937]/90 hover:bg-[#244156] border border-[#99EEFF]/30 rounded text-xs font-mono-telemetry text-slate-200 whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer"
            title={t.hud.introGateTooltip}
          >
            <Terminal className="w-3.5 h-3.5 text-[#99EEFF] shrink-0" />
            <span className="lg:max-[95.9375rem]:hidden">{t.hud.introGate}</span>
          </button>

          {/* In-App PWA Install Trigger (only renders when installable or iOS Safari non-standalone) */}
          <div className="hidden lg:flex shrink-0">
            <PWAInstallButton variant="hud" />
          </div>

          {/* Audio Mute/Unmute (Touch equiv. to [M]) */}
          <button
            type="button"
            onClick={() => {
              onToggleMute();
              soundEngine.playClickSound();
            }}
            className={`viewer-focus-ring min-h-[44px] min-w-[44px] p-2 bg-[#162937]/90 hover:bg-[#244156] border border-[#99EEFF]/30 rounded flex items-center justify-center transition-colors duration-150 shrink-0 cursor-pointer ${
              isMuted ? 'text-slate-500' : 'text-[#99EEFF]'
            }`}
            title={isMuted ? t.hud.audioTooltipOff : t.hud.audioTooltipOn}
            aria-label={isMuted ? t.hud.audioTooltipOff : t.hud.audioTooltipOn}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Desktop-only Theater Mode Toggle ([F]) */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClickSound();
              onToggleTheaterMode();
            }}
            aria-pressed={isTheaterMode}
            className={`viewer-focus-ring hidden lg:flex min-h-[44px] min-w-[44px] p-2 border rounded items-center justify-center transition-colors duration-150 shrink-0 cursor-pointer ${
              isTheaterMode
                ? 'bg-[#F57E00] text-black border-[#F57E00]'
                : 'bg-[#162937]/90 hover:bg-[#244156] border-[#99EEFF]/30 text-slate-300'
            }`}
            title={isTheaterMode ? t.hud.stageTooltipExit : t.hud.stageTooltipEnter}
            aria-label={isTheaterMode ? t.hud.stageTooltipExit : t.hud.stageTooltipEnter}
          >
            <RectangleHorizontal className="w-4 h-4" />
          </button>

          {/* Manual Quality Selector Popover Trigger (>= 640px bar) */}
          <div className="relative hidden sm:block shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClickSound();
                setIsQualityMenuOpen((prev) => !prev);
              }}
              aria-expanded={isQualityMenuOpen}
              aria-label={t.hud.qualityMenuTitle}
              className={`viewer-focus-ring min-h-[44px] min-w-[44px] px-2.5 lg:max-[95.9375rem]:px-2 py-2 border rounded text-[11px] font-mono-telemetry font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors duration-150 ${
                isQualityMenuOpen
                  ? 'bg-[#F57E00] text-black border-[#F57E00]'
                  : 'bg-[#162937]/90 hover:bg-[#244156] border-[#99EEFF]/35 text-[#99EEFF]'
              }`}
              title={`${t.hud.qualityMenuTitle} · ${mode === 'auto' ? t.hud.qualityAutoActive : t.hud.qualityManualActive}`}
            >
              <Gauge className="w-3.5 h-3.5 shrink-0" />
              <span className="lg:max-[95.9375rem]:hidden">
                {mode === 'auto'
                  ? `AUTO · ${tierShortCode(tier)}`
                  : tierLabel(tier).toUpperCase()}
              </span>
            </button>

            {isQualityMenuOpen && (
              <div
                role="menu"
                aria-label={t.hud.qualityMenuTitle}
                className="absolute right-0 mt-2 w-60 bg-[#0e1b24]/98 backdrop-blur-xl border border-[#99EEFF]/45 rounded-lg p-2 shadow-2xl flex flex-col gap-1 font-mono-telemetry text-xs z-40"
              >
                <div className="px-2 py-1 text-[10px] text-[#F57E00] font-bold border-b border-[#99EEFF]/15 flex items-center justify-between">
                  <span>{t.hud.qualityMenuTitle}</span>
                  <span className="text-[9px] text-slate-400">
                    {mode === 'auto' ? 'AUTO' : 'MANUAL'}
                  </span>
                </div>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={mode === 'auto'}
                  onClick={() => {
                    soundEngine.playClickSound();
                    enableAutoMode();
                    setIsQualityMenuOpen(false);
                  }}
                  className={`viewer-focus-ring min-h-[44px] px-2.5 py-1.5 rounded flex items-center justify-between text-left cursor-pointer transition-colors duration-150 ${
                    mode === 'auto'
                      ? 'bg-[#99EEFF] text-black font-bold'
                      : 'bg-[#162937]/70 hover:bg-[#244156] text-slate-200'
                  }`}
                >
                  <span>
                    {t.hud.qualityAuto} ({tierShortCode(tier)})
                  </span>
                  {mode === 'auto' && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
                {(['HIGH', 'MEDIUM', 'LOW'] as QualityTier[]).map((opt) => {
                  const isSelectedManual = mode === 'manual' && tier === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelectedManual}
                      onClick={() => {
                        soundEngine.playClickSound();
                        selectManualTier(opt);
                        setIsQualityMenuOpen(false);
                      }}
                      className={`viewer-focus-ring min-h-[44px] px-2.5 py-1.5 rounded flex items-center justify-between text-left cursor-pointer transition-colors duration-150 ${
                        isSelectedManual
                          ? 'bg-[#F57E00] text-black font-bold'
                          : 'bg-[#162937]/70 hover:bg-[#244156] text-slate-200'
                      }`}
                    >
                      <span>{tierLabel(opt)}</span>
                      {isSelectedManual && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
                <div className="px-2 pt-1 text-[10px] text-slate-400 border-t border-[#99EEFF]/15">
                  {mode === 'auto' ? t.hud.qualityAutoActive : t.hud.qualityManualActive}
                </div>
              </div>
            )}
          </div>

          {/* Section Jump + Quality Menu Dropdown (< 1024px: fits cleanly on 320px+) */}
          <button
            type="button"
            onClick={() => {
              soundEngine.playClickSound();
              setIsQualityMenuOpen(false);
              setIsMobileMenuOpen((prev) => !prev);
            }}
            aria-expanded={isMobileMenuOpen}
            aria-label={language === 'es' ? 'Menú de secciones y calidad' : 'Sections & quality menu'}
            className={`viewer-focus-ring lg:hidden min-h-[44px] min-w-[44px] px-1.5 border rounded flex items-center justify-center gap-1 transition-colors duration-150 shrink-0 cursor-pointer ${
              isMobileMenuOpen
                ? 'bg-[#F57E00] text-black border-[#F57E00]'
                : 'bg-[#162937]/90 hover:bg-[#244156] border-[#99EEFF]/35 text-[#99EEFF]'
            }`}
          >
            {isMobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            <span className="sm:hidden text-[9px] font-mono-telemetry font-bold">
              {tierShortCode(tier)}
            </span>
          </button>
        </div>
      </div>

      {/* Dropdown Navigation Panel for < 1024px (320 / 360 / 390 / 768 px) */}
      {isMobileMenuOpen && (
        <div className="lg:hidden px-2 sm:px-6 pb-2 flex justify-end pointer-events-none">
          <nav
            aria-label={language === 'es' ? 'Navegación móvil' : 'Mobile navigation'}
            className="pointer-events-auto w-[min(calc(100vw-1rem),300px)] bg-[#0e1b24]/95 backdrop-blur-xl border border-[#99EEFF]/40 rounded-lg p-2 shadow-2xl flex flex-col gap-1.5 font-mono-telemetry text-xs"
          >
            <button
              type="button"
              onClick={() => scrollTo('inspection-bay')}
              className="viewer-focus-ring min-h-[44px] px-3 py-2 rounded bg-[#162937]/80 hover:bg-[#244156] text-[#99EEFF] font-bold flex items-center gap-2 text-left transition-colors duration-150 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#F57E00] shrink-0" />
              <span className="truncate">{t.hud.navInspectionBay}</span>
            </button>
            <button
              type="button"
              onClick={() => scrollTo('catalogo-produccion')}
              className="viewer-focus-ring min-h-[44px] px-3 py-2 rounded bg-[#162937]/60 hover:bg-[#244156] text-slate-200 flex items-center text-left transition-colors duration-150 cursor-pointer"
            >
              <span className="truncate">{t.hud.navCatalog}</span>
            </button>
            <button
              type="button"
              onClick={() => scrollTo('identity-hub')}
              className="viewer-focus-ring min-h-[44px] px-3 py-2 rounded bg-[#162937]/60 hover:bg-[#244156] text-slate-200 flex items-center text-left transition-colors duration-150 cursor-pointer"
            >
              <span className="truncate">{t.hud.navManifesto}</span>
            </button>
            <button
              type="button"
              onClick={() => scrollTo('trajectory-matrix')}
              className="viewer-focus-ring min-h-[44px] px-3 py-2 rounded bg-[#162937]/60 hover:bg-[#244156] text-slate-200 flex items-center text-left transition-colors duration-150 cursor-pointer"
            >
              <span className="truncate">{t.hud.navRoadmap}</span>
            </button>
            <div className="border-t border-[#99EEFF]/20 pt-1.5 space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClickSound();
                  setIsMobileMenuOpen(false);
                  onOpenGatekeeper();
                }}
                className="viewer-focus-ring w-full min-h-[44px] px-3 py-2 rounded bg-[#244156]/80 hover:bg-[#2e526d] text-slate-100 flex items-center gap-2 text-left transition-colors duration-150 cursor-pointer"
              >
                <Terminal className="w-4 h-4 text-[#99EEFF] shrink-0" />
                <span>{t.hud.introGate}</span>
              </button>
              <PWAInstallButton
                variant="menu"
                onActionStart={() => setIsMobileMenuOpen(false)}
              />
            </div>

            {/* Quality Profile Selector inside <1024px HUD menu */}
            <div className="border-t border-[#99EEFF]/20 pt-2 space-y-1.5">
              <div className="px-1 flex items-center justify-between text-[10px] text-[#F57E00] font-bold">
                <span className="flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5" />
                  <span>{t.hud.qualityBtn}</span>
                </span>
                <span className="text-slate-400 font-normal">
                  {mode === 'auto' ? `AUTO · ${tierLabel(tier)}` : tierLabel(tier)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClickSound();
                    enableAutoMode();
                  }}
                  className={`viewer-focus-ring min-h-[44px] px-2 py-1.5 rounded text-[11px] font-bold border flex items-center justify-center gap-1 transition-colors duration-150 cursor-pointer ${
                    mode === 'auto'
                      ? 'bg-[#99EEFF] text-black border-[#99EEFF]'
                      : 'bg-[#162937]/70 text-slate-200 border-[#99EEFF]/25'
                  }`}
                >
                  <span>{t.hud.qualityAuto}</span>
                </button>
                {(['HIGH', 'MEDIUM', 'LOW'] as QualityTier[]).map((opt) => {
                  const isSelectedManual = mode === 'manual' && tier === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        soundEngine.playClickSound();
                        selectManualTier(opt);
                      }}
                      className={`viewer-focus-ring min-h-[44px] px-2 py-1.5 rounded text-[11px] font-bold border flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                        isSelectedManual
                          ? 'bg-[#F57E00] text-black border-[#F57E00]'
                          : 'bg-[#162937]/70 text-slate-200 border-[#99EEFF]/25'
                      }`}
                    >
                      <span>{tierLabel(opt)}</span>
                    </button>
                  );
                })}
              </div>
              <div className="px-1 text-[10px] text-slate-400">
                {mode === 'auto' ? t.hud.qualityAutoActive : t.hud.qualityManualActive}
              </div>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
};
