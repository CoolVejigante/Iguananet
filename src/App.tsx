/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * IGUANANET | Luis Casanova
 * Interactive 3D Web Portfolio · 4-Layer Z-Index Architecture
 *
 * Layer 0: The Void (Three.js WebGL Interactive Canvas)
 * Layer 1: The DOM Matrix (2D/UX Scrollytelling, Elevator Pitch, Artworks & Trajectory)
 * Layer 2: The Glass HUD (Industrial UI, Navigation, Telemetry & Official IguanaNet Logo)
 * Layer 3: The Gatekeeper (Cinematic Intro Terminal, Typewriter Manifesto & Neon Tactical Access)
 */

import React, { Suspense, useState, useEffect, useCallback } from 'react';
import { soundEngine } from './services/sound-effects';
import { LanguageProvider } from './context/LanguageContext';
import { InspectionDataProvider } from './context/InspectionDataContext';
import { QualityProvider, useQuality } from './context/QualityContext';
import { IguanaGlassHUD } from './components/IguanaGlassHUD';
import { IguanaGatekeeper } from './components/IguanaGatekeeper';
import { IS_DEBUG_MODE, pushVoidDebugSnapshot } from './debug/debugTelemetry';

const IguanaVoidCanvas = React.lazy(() => import('./components/IguanaVoidCanvas'));
const IguanaPortfolioMatrix = React.lazy(() => import('./components/IguanaPortfolioMatrix'));
const MobileDebugOverlay = IS_DEBUG_MODE
  ? React.lazy(() => import('./components/MobileDebugOverlay'))
  : null;

const StaticVoidGradient: React.FC = () => (
  <div
    className="fixed inset-0 z-0 pointer-events-none select-none bg-[radial-gradient(ellipse_at_top,#244156_0%,#162937_55%,#091218_100%)]"
    style={{ zIndex: 0 }}
    aria-hidden="true"
  />
);

function AppContent() {
  const { profile, tier, reportWebglContextLoss } = useQuality();
  const [showGatekeeper, setShowGatekeeper] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return !new URLSearchParams(window.location.search).has('brief');
    }
    return true;
  });
  const [hasEnteredPortfolio, setHasEnteredPortfolio] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).has('brief');
    }
    return false;
  });
  const [isTheaterMode, setIsTheaterMode] = useState<boolean>(false);
  const [isViewerExpanded, setIsViewerExpanded] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Sync ?debug=1 snapshot when Void WebGL is replaced by CSS gradient (LOW tier)
  useEffect(() => {
    if (!IS_DEBUG_MODE || profile.enableVoidCanvas) return;
    pushVoidDebugSnapshot({
      devicePixelRatio:
        typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
          ? window.devicePixelRatio
          : 1,
      appliedPixelRatio: 1,
      canvasWidthPx: 0,
      canvasHeightPx: 0,
      contextLostCount: 0,
      contextRestoredCount: 0,
      isContextLost: false,
      isDisabledByProfile: true,
      updatedAtMs: performance.now()
    });
  }, [profile.enableVoidCanvas]);

  // Toggle Mute
  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      soundEngine.setMute(next);
      return next;
    });
  }, []);

  const handleToggleTheaterMode = useCallback(() => {
    setIsTheaterMode((prev) => !prev);
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) {
        return;
      }

      // Hotkey F: Desktop Theater Mode (full-width viewer without fullscreen)
      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
          e.preventDefault();
          setIsTheaterMode((prev) => !prev);
          soundEngine.playClickSound();
        }
      }
      // Hotkey M: Mute
      else if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleToggleMute();
      }
      // Numeric Keys 1-3: Quick section jump (disabled while viewer is expanded)
      else if (['1', '2', '3'].includes(e.key) && !e.ctrlKey && !e.metaKey && !isViewerExpanded) {
        soundEngine.playPillarSwitchSound();
        const targets = ['inspection-bay', 'catalogo-produccion', 'identity-hub', 'trajectory-matrix'];
        const targetId = targets[parseInt(e.key) - 1];
        if (targetId) {
          const el = document.getElementById(targetId);
          const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          el?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleToggleMute, isViewerExpanded]);

  return (
    <div
      data-quality-tier={tier}
      data-viewer-mode={isViewerExpanded ? 'expanded' : isTheaterMode ? 'theater' : 'normal'}
      className="relative w-full min-h-dvh-fallback bg-[#244156] text-slate-100 overflow-x-hidden select-none"
    >
      {/* LAYER 0: The Void (Dynamic WebGL Canvas in HIGH/MEDIUM; paused while viewer expanded; CSS gradient in LOW) */}
      {profile.enableVoidCanvas ? (
        <Suspense fallback={<StaticVoidGradient />}>
          <IguanaVoidCanvas
            maxPixelRatio={profile.voidMaxPixelRatio}
            particleCount={profile.voidParticlesCount}
            paused={isViewerExpanded}
            onContextLost={reportWebglContextLoss}
          />
        </Suspense>
      ) : (
        <StaticVoidGradient />
      )}

      {/* LAYER 2: The Glass HUD (Industrial UI & Floating Telemetry) */}
      <IguanaGlassHUD
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        isTheaterMode={isTheaterMode}
        isViewerExpanded={isViewerExpanded}
        onToggleTheaterMode={handleToggleTheaterMode}
        onOpenGatekeeper={() => setShowGatekeeper(true)}
      />

      {/* LAYER 1: The DOM Matrix (Lazy-loaded via import() after exiting Gatekeeper) */}
      {hasEnteredPortfolio && (
        <Suspense
          fallback={
            <div className="relative z-10 w-full min-h-dvh-fallback flex items-center justify-center p-6 font-mono-telemetry text-xs text-[#99EEFF]">
              Cargando módulo 3D &amp; catálogo...
            </div>
          }
        >
          <IguanaPortfolioMatrix
            isTheaterMode={isTheaterMode}
            onToggleTheaterMode={handleToggleTheaterMode}
            isViewerExpanded={isViewerExpanded}
            onViewerExpandedChange={setIsViewerExpanded}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
          />
        </Suspense>
      )}

      {/* LAYER 3: The Gatekeeper (Cinematic Intro Terminal, Language Selector & Manifesto) */}
      {showGatekeeper && (
        <IguanaGatekeeper
          onEnter={() => {
            setHasEnteredPortfolio(true);
            setShowGatekeeper(false);
          }}
          isMuted={isMuted}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Hidden Mobile Debug Overlay (?debug=1 only) */}
      {IS_DEBUG_MODE && MobileDebugOverlay && (
        <Suspense fallback={null}>
          <MobileDebugOverlay />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <QualityProvider>
        <InspectionDataProvider>
          <AppContent />
        </InspectionDataProvider>
      </QualityProvider>
    </LanguageProvider>
  );
}
