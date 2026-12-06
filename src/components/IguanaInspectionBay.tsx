/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Section 2: Inspection Bay - SGX.Showcase
 * The Grimoire v2026.5 Architecture:
 * - RoomEnvironment (prevents pitch-black PBR models)
 * - DRACOLoader with official Google CDN ('https://www.gstatic.com/draco/versioned/decoders/1.5.6/')
 * - CORS mitigation: loader.setCrossOrigin('anonymous')
 * - Deep GPU memory cleanup (.dispose()) on geometries, materials, and textures
 * - Wireframe Toggle (Tangerine #F57E00)
 * - Telemetry Box: Vertices, Triangles, DRACO compression status, Draw Calls
 */

import React, { Suspense, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import {
  Box,
  Layers,
  RotateCw,
  RefreshCw,
  Upload,
  Cpu,
  ShieldCheck,
  Sun,
  Eye,
  Activity,
  AlertCircle,
  X,
  Palette,
  CheckCircle2,
  Terminal,
  Maximize2,
  Sliders,
  Play,
  Pause,
  HelpCircle,
  Boxes,
  Sparkles,
  ExternalLink,
  Split,
  Ruler,
  Trash2,
  FileCheck2,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  RectangleHorizontal,
  FileText,
  Briefcase,
  Lock,
  Unlock
} from 'lucide-react';
import type { GltfIssueSeverity, GltfValidationReport } from 'gltf-validator';
import { soundEngine } from '../services/sound-effects';
import { useLanguage } from '../context/LanguageContext';
import { useQuality } from '../context/QualityContext';
import { ExpandableViewer } from './ExpandableViewer';
import {
  ExpandedHudChrome,
  MoreToolsDrawer,
  TelemetryDrawer
} from './InspectionBayOverlays';
import {
  useInspectionData,
  MeasurementRecord,
  GltfValidationSummary
} from '../context/InspectionDataContext';
import {
  BLENDER_MODELS_REGISTRY,
  BuiltinModelId,
  HEAVY_MODEL_THRESHOLD_BYTES,
  isBuiltinModelId,
  NON_INSPECTABLE_MODELS,
  resolveModelUrl
} from '../models/registry';
import {
  AUDIT_PROFILES,
  AUDIT_PROFILE_LIST,
  AuditProfileId,
  BYTES_PER_MB,
  DEFAULT_AUDIT_PROFILE_ID,
  isAuditProfileId
} from '../audit/profiles';
import {
  AuditCriterionStatus,
  AuditGlobalVerdict,
  evaluate
} from '../audit/evaluate';
import { validateGlbBytes, hasExternalGltfResources } from '../audit/validateGltf';
import {
  CLIENT_BRIEFS_BY_ID,
  ClientBriefId,
  evaluateClientBrief
} from '../briefs';
import { StatusChip, StatusChipTone } from './StatusChip';
import type { AuditReportData } from './AuditReportModal';
import type { CatalogModelChoice } from './ClientBriefModal';
import {
  IS_DEBUG_MODE,
  pushMainDebugSnapshot,
  registerResetMinFpsHandler
} from '../debug/debugTelemetry';
import {
  disposeGroupChildren,
  disposeMaterialTree,
  disposeObject3D
} from '../utils/threeDispose';

const AuditReportModal = React.lazy(() =>
  import('./AuditReportModal').then((m) => ({ default: m.AuditReportModal }))
);
const ClientBriefModal = React.lazy(() =>
  import('./ClientBriefModal').then((m) => ({ default: m.ClientBriefModal }))
);

interface IguanaInspectionBayProps {
  initialModel?: BuiltinModelId;
  inspectRequestSeq?: number;
  onModelChange?: (modelId: BuiltinModelId) => void;
  onExpandedChange?: (expanded: boolean) => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  isTheaterMode?: boolean;
  onToggleTheaterMode?: () => void;
}

export interface ExplodedComponent {
  mesh: THREE.Object3D;
  originalPosition: THREE.Vector3;
  direction: THREE.Vector3;
  distance: number;
  name: string;
}

export const IguanaInspectionBay: React.FC<IguanaInspectionBayProps> = ({
  initialModel = 'TERMINAL',
  inspectRequestSeq = 0,
  onModelChange,
  onExpandedChange,
  isMuted = false,
  onToggleMute,
  isTheaterMode = false,
  onToggleTheaterMode
}) => {
  const { t, language } = useLanguage();
  const {
    mode: qualityMode,
    tier: qualityTier,
    profile: qualityProfile,
    isCoarsePointer,
    lowDowngradeNoticeVisible,
    selectManualTier,
    enableAutoMode,
    reportFpsSample,
    reportWebglContextLoss,
    dismissLowDowngradeNotice
  } = useQuality();
  const {
    measurements,
    addMeasurement,
    clearMeasurements,
    setAuditSnapshot,
    isBriefModalOpen,
    setIsBriefModalOpen,
    selectedBriefId,
    setSelectedBriefId
  } = useInspectionData();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const prevInitialModelPropRef = useRef<BuiltinModelId>(initialModel);
  const prevInspectRequestSeqRef = useRef<number>(inspectRequestSeq);
  const loadSeqRef = useRef<number>(0);
  const validationSeqRef = useRef<number>(0);
  const dracoLoaderRef = useRef<DRACOLoader | null>(null);
  const contextRecoveryTimerRef = useRef<number | null>(null);
  const uploadedFileRef = useRef<File | null>(null);
  const latestAssetBufferRef = useRef<{
    buffer: ArrayBuffer | null;
    fileName: string;
    kind: 'glb' | 'gltf-embedded' | 'gltf-external' | 'obj' | 'stl' | 'procedural';
  } | null>(null);

  const [auditProfileId, setAuditProfileId] = useState<AuditProfileId>(() => {
    if (typeof window === 'undefined') return DEFAULT_AUDIT_PROFILE_ID;
    const param = new URLSearchParams(window.location.search).get('profile');
    return isAuditProfileId(param) ? param : DEFAULT_AUDIT_PROFILE_ID;
  });
  const auditProfileIdRef = useRef<AuditProfileId>(auditProfileId);
  auditProfileIdRef.current = auditProfileId;

  const [validationState, setValidationState] = useState<{
    status: 'idle' | 'validating' | 'ready' | 'not_applicable' | 'error';
    report: GltfValidationReport | null;
    errorMessage: string | null;
  }>({
    status: 'idle',
    report: null,
    errorMessage: null
  });
  const [isValidatorDropdownOpen, setIsValidatorDropdownOpen] = useState<boolean>(false);
  const [activeReport, setActiveReport] = useState<AuditReportData | null>(null);

  const [activeModelId, setActiveModelId] = useState<BuiltinModelId>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('model');
      if (isBuiltinModelId(param)) return param;
    }
    return initialModel;
  });
  const [isWireframe, setIsWireframe] = useState<boolean>(false);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [exposure, setExposure] = useState<number>(1.15);
  const [uploadedModelName, setUploadedModelName] = useState<string | null>(null);
  const [isLoadingModel, setIsLoadingModel] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [webglError, setWebglError] = useState<boolean>(false);
  const [isContextRecovering, setIsContextRecovering] = useState<boolean>(false);
  const [isContextSlowRecovery, setIsContextSlowRecovery] = useState<boolean>(false);
  const [isCanvasFocused, setIsCanvasFocused] = useState<boolean>(false);
  const [hasRequestedModel, setHasRequestedModel] = useState<boolean>(false);
  const [pendingHeavyConfirm, setPendingHeavyConfirm] = useState<{
    modelId: BuiltinModelId;
    title: string;
    fileName: string;
    sizeBytes: number;
  } | null>(null);
  const [isTelemetryOpen, setIsTelemetryOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    return !coarse && window.innerWidth >= 1024 && window.innerHeight >= 540;
  });
  const [isMorePanelOpen, setIsMorePanelOpen] = useState<boolean>(false);
  const [isViewerExpandedState, setIsViewerExpandedState] = useState<boolean>(false);
  const [isExpandedQualityOpen, setIsExpandedQualityOpen] = useState<boolean>(false);
  const [isExpandedControlsVisible, setIsExpandedControlsVisible] = useState<boolean>(true);
  const [isControlFocusedWithin, setIsControlFocusedWithin] = useState<boolean>(false);
  const [isPointerInsideControls, setIsPointerInsideControls] = useState<boolean>(false);
  const [isPortraitViewport, setIsPortraitViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth;
  });
  const [isCompactViewport, setIsCompactViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  });
  const [isRotateHintDismissed, setIsRotateHintDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem('iguananet_rotate_hint_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [isTouchHintDismissed, setIsTouchHintDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem('iguananet_touch_hint_dismissed') === '1';
    } catch {
      return false;
    }
  });

  const autoHideTimerRef = useRef<number | null>(null);
  const isViewerExpandedRef = useRef<boolean>(false);
  isViewerExpandedRef.current = isViewerExpandedState;
  const isExpandedControlsVisibleRef = useRef<boolean>(true);
  isExpandedControlsVisibleRef.current = isExpandedControlsVisible;
  const toggleExpandRef = useRef<() => void>(() => {});

  const clearAutoHideTimer = useCallback(() => {
    if (autoHideTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  const hasOpenBlockingPanel =
    isTelemetryOpen ||
    isMorePanelOpen ||
    isExpandedQualityOpen ||
    isBriefModalOpen ||
    Boolean(activeReport) ||
    Boolean(pendingHeavyConfirm) ||
    isContextRecovering ||
    !hasRequestedModel ||
    Boolean(uploadError) ||
    isControlFocusedWithin ||
    isPointerInsideControls;

  const keepControlsOpenRef = useRef<boolean>(false);
  keepControlsOpenRef.current = hasOpenBlockingPanel;

  const scheduleAutoHide = useCallback(() => {
    clearAutoHideTimer();
    if (typeof window === 'undefined') return;
    if (!isViewerExpandedRef.current || keepControlsOpenRef.current) return;
    autoHideTimerRef.current = window.setTimeout(() => {
      autoHideTimerRef.current = null;
      if (isViewerExpandedRef.current && !keepControlsOpenRef.current) {
        setIsExpandedControlsVisible(false);
      }
    }, 3000);
  }, [clearAutoHideTimer]);

  const wakeExpandedControls = useCallback(() => {
    if (!isViewerExpandedRef.current) return;
    if (!isExpandedControlsVisibleRef.current) {
      setIsExpandedControlsVisible(true);
    }
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  const wakeExpandedControlsRef = useRef(wakeExpandedControls);
  wakeExpandedControlsRef.current = wakeExpandedControls;

  useEffect(() => {
    if (!isViewerExpandedState) {
      clearAutoHideTimer();
      setIsExpandedControlsVisible(true);
      return;
    }
    if (hasOpenBlockingPanel) {
      clearAutoHideTimer();
      setIsExpandedControlsVisible(true);
      return;
    }
    scheduleAutoHide();
    return () => clearAutoHideTimer();
  }, [isViewerExpandedState, hasOpenBlockingPanel, scheduleAutoHide, clearAutoHideTimer]);

  const handleExpandedChange = useCallback(
    (expanded: boolean) => {
      setIsViewerExpandedState(expanded);
      isViewerExpandedRef.current = expanded;
      setIsExpandedQualityOpen(false);
      setIsMorePanelOpen(false);
      if (expanded) {
        // Always start expanded mode clean with telemetry collapsed and controls revealed for 3s
        setIsTelemetryOpen(false);
        setIsExpandedControlsVisible(true);
      } else {
        setIsControlFocusedWithin(false);
        setIsPointerInsideControls(false);
        if (isCoarsePointerRef.current) {
          mountRef.current?.blur();
          setIsCanvasFocused(false);
        }
        clearAutoHideTimer();
      }
      onExpandedChange?.(expanded);
    },
    [onExpandedChange, clearAutoHideTimer]
  );

  const handleDismissRotateHint = useCallback(() => {
    setIsRotateHintDismissed(true);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('iguananet_rotate_hint_dismissed', '1');
      } catch {
        // Ignore storage errors in private browsing
      }
    }
  }, []);

  const handleDismissTouchHint = useCallback(() => {
    setIsTouchHintDismissed(true);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('iguananet_touch_hint_dismissed', '1');
      } catch {
        // Ignore storage errors in private browsing
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOrientationState = () => {
      const w = window.visualViewport?.width ?? window.innerWidth;
      const h = window.visualViewport?.height ?? window.innerHeight;
      setIsPortraitViewport(h > w);
      setIsCompactViewport(w < 768);
    };

    syncOrientationState();
    window.addEventListener('resize', syncOrientationState);
    window.addEventListener('orientationchange', syncOrientationState);
    window.visualViewport?.addEventListener('resize', syncOrientationState);
    return () => {
      window.removeEventListener('resize', syncOrientationState);
      window.removeEventListener('orientationchange', syncOrientationState);
      window.visualViewport?.removeEventListener('resize', syncOrientationState);
    };
  }, []);

  const hasRequestedModelRef = useRef<boolean>(false);
  hasRequestedModelRef.current = hasRequestedModel;
  const isLoadingModelRef = useRef<boolean>(false);
  isLoadingModelRef.current = isLoadingModel;
  const isWireframeRef = useRef<boolean>(false);
  isWireframeRef.current = isWireframe;
  const activeModelIdRef = useRef<BuiltinModelId>(activeModelId);
  activeModelIdRef.current = activeModelId;
  const qualityProfileRef = useRef(qualityProfile);
  qualityProfileRef.current = qualityProfile;
  const qualityModeRef = useRef(qualityMode);
  qualityModeRef.current = qualityMode;
  const isCoarsePointerRef = useRef(isCoarsePointer);
  isCoarsePointerRef.current = isCoarsePointer;
  const reportFpsSampleRef = useRef(reportFpsSample);
  reportFpsSampleRef.current = reportFpsSample;
  const reportWebglContextLossRef = useRef(reportWebglContextLoss);
  reportWebglContextLossRef.current = reportWebglContextLoss;
  const isTheaterModeRef = useRef(isTheaterMode);
  isTheaterModeRef.current = isTheaterMode;
  const isCanvasFocusedRef = useRef(isCanvasFocused);
  isCanvasFocusedRef.current = isCanvasFocused;

  const getSharedDracoLoader = useCallback((): DRACOLoader => {
    if (!dracoLoaderRef.current) {
      const loader = new DRACOLoader();
      loader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
      loader.preload();
      dracoLoaderRef.current = loader;
    }
    return dracoLoaderRef.current;
  }, []);

  useEffect(() => {
    return () => {
      if (dracoLoaderRef.current) {
        dracoLoaderRef.current.dispose();
        dracoLoaderRef.current = null;
      }
    };
  }, []);

  // Herramienta MEDIR (Raycaster 3D + Etiquetas proyectadas por ref)
  const [isMeasureMode, setIsMeasureMode] = useState<boolean>(false);
  const [pendingMeasurePoint, setPendingMeasurePoint] = useState<{ x: number; y: number; z: number } | null>(null);

  // Exploded View State (Cinemática y Despiece 3D)
  const [isExplodedView, setIsExplodedView] = useState<boolean>(false);
  const [explodeFactor, setExplodeFactor] = useState<number>(0);
  const [autoExplode, setAutoExplode] = useState<boolean>(false);
  const [showGuideLines, setShowGuideLines] = useState<boolean>(true);
  const [activeExplodedCount, setActiveExplodedCount] = useState<number>(0);
  const [isDecomposedStructure, setIsDecomposedStructure] = useState<boolean>(false);

  const explodedComponentsRef = useRef<ExplodedComponent[]>([]);
  const explodeFactorRef = useRef<number>(0);
  const autoExplodeRef = useRef<boolean>(false);
  const autoRotateRef = useRef<boolean>(false);
  const showGuideLinesRef = useRef<boolean>(true);

  const activeModelKey = uploadedModelName ? `upload:${uploadedModelName}` : activeModelId;
  const activeModelDisplayName =
    uploadedModelName || BLENDER_MODELS_REGISTRY[activeModelId]?.title || activeModelId;
  const visibleMeasurements = useMemo(
    () => measurements.filter((m) => m.modelKey === activeModelKey),
    [measurements, activeModelKey]
  );

  const isMeasureModeRef = useRef<boolean>(false);
  const normalizationFactorRef = useRef<number>(1);
  const pendingPointRef = useRef<{ localPoint: THREE.Vector3; modelKey: string } | null>(null);
  const activeModelKeyRef = useRef<string>(activeModelKey);
  const activeModelDisplayNameRef = useRef<string>(activeModelDisplayName);
  const addMeasurementRef = useRef(addMeasurement);
  const measureLabelRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingLabelRef = useRef<HTMLDivElement | null>(null);
  const measureRenderItemsRef = useRef<
    Array<{
      id: string;
      localA: THREE.Vector3;
      localB: THREE.Vector3;
      markerA: THREE.Mesh;
      markerB: THREE.Mesh;
      line: THREE.Line;
      posAttr: THREE.BufferAttribute;
    }>
  >([]);
  const pendingRenderItemRef = useRef<{
    localA: THREE.Vector3;
    marker: THREE.Mesh;
  } | null>(null);

  activeModelKeyRef.current = activeModelKey;
  activeModelDisplayNameRef.current = activeModelDisplayName;
  addMeasurementRef.current = addMeasurement;

  const perfMonitorRef = useRef<{
    lastTime: number;
    deltas: number[];
    recentFpsSamples: Array<{ t: number; fps: number }>;
    lastUiUpdate: number;
    fps: number;
    minFps: number | null;
    frameTimeMs: number;
  }>({
    lastTime: 0,
    deltas: [],
    recentFpsSamples: [],
    lastUiUpdate: 0,
    fps: 60,
    minFps: null,
    frameTimeMs: 16.7
  });
  const [perfStats, setPerfStats] = useState<{ fps: number; frameTimeMs: number }>({
    fps: 60,
    frameTimeMs: 16.7
  });

  const renderInfoRef = useRef<{
    calls: number | null;
    triangles: number | null;
    committedCalls: number | null;
    committedTriangles: number | null;
    needsSync: boolean;
  }>({
    calls: null,
    triangles: null,
    committedCalls: null,
    committedTriangles: null,
    needsSync: true
  });

  const [stats, setStats] = useState<{
    vertices: number | null;
    triangles: number | null;
    drawCalls: number | null;
    fileSizeBytes: number | null;
    maxTextureResolution: number | null;
    dimensionsMeters: { x: number; y: number; z: number } | null;
    dracoStatus: string;
  }>({
    vertices: null,
    triangles: null,
    drawCalls: null,
    fileSizeBytes: null,
    maxTextureResolution: null,
    dimensionsMeters: null,
    dracoStatus: '—'
  });

  const sceneRefs = useRef<{
    scene: THREE.Scene | null;
    camera: THREE.PerspectiveCamera | null;
    renderer: THREE.WebGLRenderer | null;
    controls: OrbitControls | null;
    keyLight: THREE.DirectionalLight | null;
    currentMeshGroup: THREE.Group | null;
    pmremGenerator: THREE.PMREMGenerator | null;
    envTarget: THREE.WebGLRenderTarget | null;
    guideLinesGroup: THREE.Group | null;
    measureGroup: THREE.Group | null;
    emitMainDebug: (() => void) | null;
    syncLayoutResize: (() => void) | null;
  }>({
    scene: null,
    camera: null,
    renderer: null,
    controls: null,
    keyLight: null,
    currentMeshGroup: null,
    pmremGenerator: null,
    envTarget: null,
    guideLinesGroup: null,
    measureGroup: null,
    emitMainDebug: null,
    syncLayoutResize: null
  });

  const focusCanvas = useCallback(() => {
    const container = mountRef.current;
    if (!container) return;
    container.style.touchAction = 'none';
    container.style.overscrollBehavior = 'none';
    const domEl = sceneRefs.current.renderer?.domElement;
    if (domEl) {
      domEl.style.touchAction = 'none';
      domEl.style.overscrollBehavior = 'none';
    }
    container.focus({ preventScroll: true });
    setIsCanvasFocused(true);
  }, []);

  const blurCanvas = useCallback(() => {
    const container = mountRef.current;
    const lockedNow = isViewerExpandedRef.current;
    if (container) {
      container.style.touchAction = lockedNow ? 'none' : 'pan-y';
      container.style.overscrollBehavior = lockedNow ? 'none' : 'auto';
      const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
      if (activeEl && container.contains(activeEl)) {
        activeEl.blur();
      }
      container.blur();
    }
    const domEl = sceneRefs.current.renderer?.domElement;
    if (domEl) {
      domEl.style.touchAction = lockedNow ? 'none' : 'pan-y';
      domEl.style.overscrollBehavior = lockedNow ? 'none' : 'auto';
    }
    setIsCanvasFocused(false);
  }, []);

  const uploadedModelRef = useRef<{
    object: THREE.Object3D | null;
    originalMaterialsMap: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  }>({
    object: null,
    originalMaterialsMap: new Map()
  });

  // PASO 3: LIMPIEZA PROFUNDA DE MEMORIA GPU (.dispose())
  // Libera geometrías, materiales (incluidos originales en wireframe) y texturas al cambiar de modelo para evitar memory leaks
  const disposeGroup = (
    group: THREE.Group,
    extraMaterials?: Iterable<THREE.Material | THREE.Material[]>
  ) => {
    disposeGroupChildren(group, extraMaterials);
  };

  const formatDistanceMeters = (meters: number): string => {
    return meters < 1 ? `${meters.toFixed(3)} m` : `${meters.toFixed(2)} m`;
  };

  const formatFileSizeMb = (bytes: number | null): string => {
    if (bytes === null || !Number.isFinite(bytes)) return '—';
    return `${(bytes / BYTES_PER_MB).toFixed(2)} MB`;
  };

  const extractMaxTextureResolution = (
    materialsMap: Map<THREE.Mesh, THREE.Material | THREE.Material[]>
  ): number | null => {
    const textureSlots = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'aoMap',
      'emissiveMap',
      'bumpMap',
      'displacementMap',
      'alphaMap',
      'lightMap',
      'envMap',
      'clearcoatMap',
      'clearcoatNormalMap',
      'clearcoatRoughnessMap',
      'sheenColorMap',
      'sheenRoughnessMap',
      'specularColorMap',
      'specularIntensityMap',
      'transmissionMap',
      'thicknessMap',
      'iridescenceMap',
      'iridescenceThicknessMap',
      'anisotropyMap'
    ] as const;

    const visitedTextures = new Set<THREE.Texture>();
    materialsMap.forEach((matOrArr) => {
      const mats = Array.isArray(matOrArr) ? matOrArr : [matOrArr];
      for (const mat of mats) {
        if (!mat) continue;
        const record = mat as unknown as Record<string, unknown>;
        for (const slot of textureSlots) {
          const tex = record[slot];
          if (tex && typeof tex === 'object' && (tex as THREE.Texture).isTexture) {
            visitedTextures.add(tex as THREE.Texture);
          }
        }
      }
    });

    if (visitedTextures.size === 0) {
      return 0;
    }

    let maxPx = 0;
    let hasUnresolved = false;
    visitedTextures.forEach((tex) => {
      const img = tex.image as
        | {
            width?: number;
            height?: number;
            naturalWidth?: number;
            naturalHeight?: number;
            videoWidth?: number;
            videoHeight?: number;
          }
        | undefined;
      const w = img?.naturalWidth || img?.videoWidth || img?.width || 0;
      const h = img?.naturalHeight || img?.videoHeight || img?.height || 0;
      const dim = Math.max(w, h);
      if (dim > 0 && Number.isFinite(dim)) {
        if (dim > maxPx) maxPx = dim;
      } else {
        hasUnresolved = true;
      }
    });

    if (hasUnresolved && maxPx === 0) {
      return null;
    }
    return hasUnresolved ? null : maxPx;
  };

  const syncMeasureProjections = useCallback(() => {
    if (
      measureRenderItemsRef.current.length === 0 &&
      !pendingRenderItemRef.current
    ) {
      return;
    }
    const camera = sceneRefs.current.camera;
    const renderer = sceneRefs.current.renderer;
    const targetGroup = sceneRefs.current.currentMeshGroup;
    if (!camera || !renderer || !targetGroup) return;

    const width = renderer.domElement.clientWidth || 1;
    const height = renderer.domElement.clientHeight || 1;

    targetGroup.updateMatrixWorld();
    const matrix = targetGroup.matrixWorld;

    const worldA = new THREE.Vector3();
    const worldB = new THREE.Vector3();
    const worldMid = new THREE.Vector3();

    for (const item of measureRenderItemsRef.current) {
      worldA.copy(item.localA).applyMatrix4(matrix);
      worldB.copy(item.localB).applyMatrix4(matrix);

      item.markerA.position.copy(worldA);
      item.markerB.position.copy(worldB);
      item.posAttr.setXYZ(0, worldA.x, worldA.y, worldA.z);
      item.posAttr.setXYZ(1, worldB.x, worldB.y, worldB.z);
      item.posAttr.needsUpdate = true;

      const labelEl = measureLabelRefs.current.get(item.id);
      if (labelEl) {
        worldMid.copy(worldA).add(worldB).multiplyScalar(0.5).project(camera);
        if (worldMid.z < -1 || worldMid.z > 1) {
          labelEl.style.display = 'none';
        } else {
          const x = (worldMid.x * 0.5 + 0.5) * width;
          const y = (-worldMid.y * 0.5 + 0.5) * height;
          labelEl.style.display = 'flex';
          labelEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -135%)`;
        }
      }
    }

    const pendingItem = pendingRenderItemRef.current;
    const pendingEl = pendingLabelRef.current;
    if (pendingItem) {
      worldA.copy(pendingItem.localA).applyMatrix4(matrix);
      pendingItem.marker.position.copy(worldA);
      if (pendingEl) {
        worldMid.copy(worldA).project(camera);
        if (worldMid.z < -1 || worldMid.z > 1) {
          pendingEl.style.display = 'none';
        } else {
          const x = (worldMid.x * 0.5 + 0.5) * width;
          const y = (-worldMid.y * 0.5 + 0.5) * height;
          pendingEl.style.display = 'flex';
          pendingEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -140%)`;
        }
      }
    }
  }, []);

  // Build high-detail composite 3D models (3-12 parts, varied roughness/metalness)
  const buildCompositeModel = useCallback((type: BuiltinModelId, wireframeMode: boolean): THREE.Group => {
    const group = new THREE.Group();

    // Standard materials
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x244156,
      metalness: 0.88,
      roughness: 0.22,
      wireframe: wireframeMode
    });

    const darkChassisMat = new THREE.MeshStandardMaterial({
      color: 0x111c24,
      metalness: 0.65,
      roughness: 0.45,
      wireframe: wireframeMode
    });

    const tealAccentMat = new THREE.MeshStandardMaterial({
      color: 0x99eeff,
      emissive: wireframeMode ? 0xf57e00 : 0x004455,
      emissiveIntensity: 0.6,
      metalness: 0.9,
      roughness: 0.15,
      wireframe: wireframeMode
    });

    const tangerineMat = new THREE.MeshStandardMaterial({
      color: 0xf57e00,
      emissive: 0xf57e00,
      emissiveIntensity: 0.7,
      metalness: 0.5,
      roughness: 0.3,
      wireframe: wireframeMode
    });

    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xb87333,
      metalness: 0.95,
      roughness: 0.2,
      wireframe: wireframeMode
    });

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x99eeff,
      metalness: 0.1,
      roughness: 0.05,
      transmission: 0.9,
      thickness: 1.2,
      transparent: true,
      opacity: 0.8,
      wireframe: wireframeMode
    });

    if (type === 'TERMINAL') {
      // 1. Retro Cyber Terminal / Smartphone
      // Main Console Body
      const bodyGeo = new THREE.BoxGeometry(3.2, 1.4, 2.2);
      const body = new THREE.Mesh(bodyGeo, darkChassisMat);
      body.position.y = -0.4;
      body.name = 'Chasis Principal Unibody';
      group.add(body);

      // Chamfered bezel hood
      const hoodGeo = new THREE.BoxGeometry(2.6, 2.0, 1.6);
      const hood = new THREE.Mesh(hoodGeo, steelMat);
      hood.position.set(0, 1.0, -0.2);
      hood.rotation.x = -0.12;
      hood.name = 'Marco Biselado Frontal';
      group.add(hood);

      // CRT curved screen
      const screenGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.4, 32, 1, false, Math.PI * 0.7, Math.PI * 0.6);
      const screenMat = new THREE.MeshStandardMaterial({
        color: wireframeMode ? 0xf57e00 : 0x091c24,
        emissive: wireframeMode ? 0xf57e00 : 0x00ffff,
        emissiveIntensity: wireframeMode ? 0.9 : 0.45,
        roughness: 0.1,
        metalness: 0.3,
        wireframe: wireframeMode
      });
      const screen = new THREE.Mesh(screenGeo, screenMat);
      screen.position.set(0, 1.05, 0.45);
      screen.rotation.y = Math.PI / 2;
      screen.name = 'Display Táctil OLED Retro';
      group.add(screen);

      // Keyboard tray deck
      const kbGeo = new THREE.BoxGeometry(2.8, 0.18, 1.2);
      const kb = new THREE.Mesh(kbGeo, steelMat);
      kb.position.set(0, 0.15, 1.1);
      kb.rotation.x = 0.15;
      kb.name = 'Módulo Teclado Táctil';
      group.add(kb);

      // Vacuum Tube Diodes (retro-industrial detail)
      for (let i = -2; i <= 2; i++) {
        const tubeBaseGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.15, 16);
        const tubeBase = new THREE.Mesh(tubeBaseGeo, copperMat);
        tubeBase.position.set(i * 0.4, 2.05, -0.4);
        tubeBase.name = `Base Diodo ${i + 3}`;
        group.add(tubeBase);

        const glassBulbGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.45, 16);
        const glassBulb = new THREE.Mesh(glassBulbGeo, glassMat);
        glassBulb.position.set(i * 0.4, 2.3, -0.4);
        glassBulb.name = `Bulbo Cristal ${i + 3}`;
        group.add(glassBulb);

        const filamentGeo = new THREE.BoxGeometry(0.02, 0.25, 0.02);
        const filament = new THREE.Mesh(filamentGeo, tangerineMat);
        filament.position.set(i * 0.4, 2.3, -0.4);
        filament.name = `Filamento Lumínico ${i + 3}`;
        group.add(filament);
      }

      // Cooling Heat Sink Fins
      for (let j = 0; j < 8; j++) {
        const finGeo = new THREE.BoxGeometry(0.04, 0.8, 1.4);
        const fin = new THREE.Mesh(finGeo, tealAccentMat);
        fin.position.set(-1.45 + j * 0.12, 0.9, -0.9);
        fin.name = `Aleta Disipadora ${j + 1}`;
        group.add(fin);
      }
    } else if (type === 'DRONE') {
      // 2. Recon Drone Iguana-X
      const bodyGeo = new THREE.CapsuleGeometry(0.7, 1.8, 16, 24);
      const body = new THREE.Mesh(bodyGeo, steelMat);
      body.rotation.x = Math.PI / 2;
      body.name = 'Fuselaje Pod Central';
      group.add(body);

      const eyeGeo = new THREE.SphereGeometry(0.42, 24, 24);
      const eyeMat = new THREE.MeshStandardMaterial({
        color: 0x99eeff,
        emissive: 0x99eeff,
        emissiveIntensity: 0.9,
        wireframe: wireframeMode
      });
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(0, 0, 1.15);
      eye.name = 'Sensor Gimbal Ocular';
      group.add(eye);

      const angles = [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4];
      angles.forEach((ang, idx) => {
        const armGeo = new THREE.BoxGeometry(1.6, 0.12, 0.35);
        const arm = new THREE.Mesh(armGeo, darkChassisMat);
        arm.position.set(Math.cos(ang) * 1.2, Math.sin(ang) * 0.6, 0);
        arm.rotation.z = ang;
        arm.name = `Brazo Outrigger ${idx + 1}`;
        group.add(arm);

        const podGeo = new THREE.CylinderGeometry(0.35, 0.38, 0.8, 18);
        const pod = new THREE.Mesh(podGeo, tealAccentMat);
        pod.position.set(Math.cos(ang) * 2.1, Math.sin(ang) * 1.0, 0);
        pod.name = `Turbina Pod ${idx + 1}`;
        group.add(pod);

        const flameGeo = new THREE.ConeGeometry(0.24, 0.6, 16);
        const flame = new THREE.Mesh(flameGeo, tangerineMat);
        flame.position.set(Math.cos(ang) * 2.1, Math.sin(ang) * 1.0 - 0.5, 0);
        flame.rotation.x = Math.PI;
        flame.name = `Tobera Propulsora ${idx + 1}`;
        group.add(flame);
      });

      const antennaGeo = new THREE.CylinderGeometry(0.04, 0.08, 1.6, 12);
      const antenna = new THREE.Mesh(antennaGeo, copperMat);
      antenna.position.set(0, 1.1, -0.6);
      antenna.rotation.x = -0.3;
      antenna.name = 'Antena Direccional';
      group.add(antenna);
    } else if (type === 'ARCHVIZ') {
      // 3. Plato Arqueológico Ceremonial (Patrimonio Cultural)
      const plateRimGeo = new THREE.CylinderGeometry(2.4, 2.1, 0.22, 32);
      const plateRim = new THREE.Mesh(plateRimGeo, copperMat);
      plateRim.name = 'Borde Ceremonial Biselado';
      group.add(plateRim);

      const basinGeo = new THREE.CylinderGeometry(2.0, 1.8, 0.12, 32);
      const basin = new THREE.Mesh(basinGeo, darkChassisMat);
      basin.position.y = 0.08;
      basin.name = 'Cuenco Cerámico Ancestral';
      group.add(basin);

      const medallionGeo = new THREE.CylinderGeometry(0.85, 0.85, 0.06, 24);
      const medallion = new THREE.Mesh(medallionGeo, tangerineMat);
      medallion.position.y = 0.15;
      medallion.name = 'Medallón Iconográfico Central';
      group.add(medallion);

      for (let g = 0; g < 8; g++) {
        const ang = (g * Math.PI) / 4;
        const glyphGeo = new THREE.BoxGeometry(0.3, 0.08, 0.2);
        const glyph = new THREE.Mesh(glyphGeo, tealAccentMat);
        glyph.position.set(Math.cos(ang) * 1.5, 0.16, Math.sin(ang) * 1.5);
        glyph.rotation.y = -ang;
        glyph.name = `Relieve Glífico ${g + 1}`;
        group.add(glyph);
      }
    } else if (type === 'FUSION_CORE') {
      // 4. FUSION_CORE: Apartamento Retrofuturista (ArchViz Modular Concept)
      // Losa de cimentación y pedestal
      const slabGeo = new THREE.BoxGeometry(4.5, 0.3, 4.5);
      const slab = new THREE.Mesh(slabGeo, darkChassisMat);
      slab.position.y = -1.4;
      slab.name = 'Losa de Cimentación & Suelo';
      group.add(slab);

      // Módulo habitacional voladizo (Cantilever)
      const moduleGeo = new THREE.BoxGeometry(3.6, 1.4, 2.4);
      const mod = new THREE.Mesh(moduleGeo, steelMat);
      mod.position.set(0.4, 0.4, 0);
      mod.name = 'Módulo Habitacional Cantilever';
      group.add(mod);

      // Muro cortina de vidrio panorámico
      const glassWallGeo = new THREE.BoxGeometry(3.4, 1.1, 0.1);
      const glassWall = new THREE.Mesh(glassWallGeo, glassMat);
      glassWall.position.set(0.4, 0.4, 1.22);
      glassWall.name = 'Muro Cortina Panorámico de Vidrio';
      group.add(glassWall);

      // Columnas y pórticos estructurales
      [
        [-1.6, -1.6],
        [-1.6, 1.6],
        [1.8, -1.6],
        [1.8, 1.6]
      ].forEach(([cx, cz], i) => {
        const colGeo = new THREE.CylinderGeometry(0.18, 0.22, 2.2, 16);
        const col = new THREE.Mesh(colGeo, copperMat);
        col.position.set(cx, -0.3, cz);
        col.name = `Pilar Estructural ${i + 1}`;
        group.add(col);
      });

      // Persianas y louvers solares superiores
      for (let k = 0; k < 6; k++) {
        const louverGeo = new THREE.BoxGeometry(3.8, 0.05, 0.4);
        const louver = new THREE.Mesh(louverGeo, tangerineMat);
        louver.position.set(0.4, 1.25 + k * 0.12, 0.8 - k * 0.25);
        louver.rotation.x = 0.35;
        louver.name = `Persiana Louver Solar ${k + 1}`;
        group.add(louver);
      }
    } else if (type === 'MICROWAVE') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 1.6), darkChassisMat);
      body.name = 'Chasis Microondas';
      group.add(body);
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 0.1), glassMat);
      door.position.set(-0.3, 0, 0.85);
      door.name = 'Puerta Translúcida Reforzada';
      group.add(door);
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.15, 16), tangerineMat);
      dial.position.set(0.8, 0.2, 0.85);
      dial.rotation.x = Math.PI / 2;
      dial.name = 'Dial Selector Táctil';
      group.add(dial);
    } else if (type === 'GARITA') {
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 2.2, 16), steelMat);
      turret.name = 'Cuerpo Cilindro Garita';
      group.add(turret);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), copperMat);
      dome.position.y = 1.1;
      dome.name = 'Cúpula Colonial Garita';
      group.add(dome);
    } else if (type === 'ATM') {
      const terminal = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.2, 1.4), darkChassisMat);
      terminal.name = 'Chasis Terminal ATM';
      group.add(terminal);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 0.1), tealAccentMat);
      screen.position.set(0, 0.6, 0.72);
      screen.name = 'Pantalla Interfaz ATM';
      group.add(screen);
    } else if (type === 'ROBOT') {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 0.9), darkChassisMat);
      torso.name = 'Torso Droide Y2K';
      group.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 16), steelMat);
      head.position.y = 1.2;
      head.name = 'Cabeza Sensorial';
      group.add(head);
      const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 12), tangerineMat);
      eye.position.set(0, 1.2, 0.5);
      eye.rotation.x = Math.PI / 2;
      eye.name = 'Visor Óptico';
      group.add(eye);
    } else if (type === 'FOUNTAIN') {
      const basin = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 3.2), tealAccentMat);
      basin.name = 'Brocal Exterior Turquesa';
      group.add(basin);
      const tier = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 2.0), tangerineMat);
      tier.position.y = 0.35;
      tier.name = 'Pileta Escalonada Coral';
      group.add(tier);
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.6, 0.45), darkChassisMat);
      pillar.position.y = 1.1;
      pillar.name = 'Columna Central Fuente';
      group.add(pillar);
    }

    let realVerts = 0;
    group.traverse((node) => {
      if ((node as THREE.Mesh).isMesh) {
        const pos = (node as THREE.Mesh).geometry?.attributes?.position;
        if (pos) realVerts += pos.count;
      }
    });
    const fallbackSize = new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3());
    const hasFallbackSize =
      isFinite(fallbackSize.x) &&
      isFinite(fallbackSize.y) &&
      isFinite(fallbackSize.z) &&
      (fallbackSize.x > 0 || fallbackSize.y > 0 || fallbackSize.z > 0);

    renderInfoRef.current.needsSync = true;
    setStats({
      vertices: realVerts > 0 ? realVerts : null,
      triangles: null,
      drawCalls: null,
      fileSizeBytes: null,
      maxTextureResolution: 0,
      dimensionsMeters: hasFallbackSize
        ? { x: fallbackSize.x, y: fallbackSize.y, z: fallbackSize.z }
        : null,
      dracoStatus: 'PROCEDURAL FALLBACK'
    });

    normalizationFactorRef.current = 1;
    return group;
  }, []);

  // ============================================================================
  // PASO 4: RESET DE CÁMARA & CONTROLES ORBITALES
  // ============================================================================
  const handleResetCamera = useCallback(() => {
    soundEngine.playClickSound();
    if (sceneRefs.current.camera && sceneRefs.current.controls) {
      sceneRefs.current.camera.position.set(4.2, 3.0, 5.0);
      sceneRefs.current.controls.target.set(0, 0, 0);
      sceneRefs.current.controls.update();
    }
    if (sceneRefs.current.currentMeshGroup) {
      sceneRefs.current.currentMeshGroup.rotation.set(0, 0, 0);
    }
  }, []);

  // ============================================================================
  // MOTOR DE VISTA EXPLOSIONADA (DISASSEMBLY & EXPLODED VIEW VECTOR ENGINE)
  // ============================================================================
  const applyExplosion = useCallback((factor = explodeFactorRef.current) => {
    const comps = explodedComponentsRef.current;
    if (!comps || comps.length === 0) return;

    // 1. Desplazar cada pieza a lo largo de su vector normalizado
    comps.forEach((comp) => {
      const offset = comp.direction.clone().multiplyScalar(comp.distance * factor);
      comp.mesh.position.copy(comp.originalPosition).add(offset);
    });

    // 2. Trazar líneas guía CAD vectoriales entre el punto de ensamble original y actual
    const linesGroup = sceneRefs.current.guideLinesGroup;
    if (!linesGroup) return;

    // Limpieza de mallas previas de líneas
    while (linesGroup.children.length > 0) {
      const child = linesGroup.children[0] as THREE.LineSegments;
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
      linesGroup.remove(child);
    }

    if (factor > 0.02 && showGuideLinesRef.current) {
      const points: THREE.Vector3[] = [];
      comps.forEach((comp) => {
        const p0 = new THREE.Vector3();
        const p1 = new THREE.Vector3();

        // Posición de anclaje original en espacio global
        const parentMat = comp.mesh.parent ? comp.mesh.parent.matrixWorld : new THREE.Matrix4();
        p0.copy(comp.originalPosition).applyMatrix4(parentMat);

        // Posición actual desplazada en espacio global
        comp.mesh.getWorldPosition(p1);

        points.push(p0);
        points.push(p1);
      });

      if (points.length > 0) {
        const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
        const lineMat = new THREE.LineDashedMaterial({
          color: 0x99eeff,
          dashSize: 0.12,
          gapSize: 0.08,
          transparent: true,
          opacity: 0.75
        });
        const lines = new THREE.LineSegments(lineGeo, lineMat);
        lines.computeLineDistances();
        linesGroup.add(lines);
      }
    }
  }, []);

  // Configuración de nodos y vectores para el despiece automático
  const setupExplodedComponents = useCallback((object: THREE.Object3D, modelLabel: string) => {
    const comps: ExplodedComponent[] = [];
    const modelBox = new THREE.Box3().setFromObject(object);
    const modelCenter = modelBox.getCenter(new THREE.Vector3());

    const meshes: THREE.Mesh[] = [];
    object.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        meshes.push(child as THREE.Mesh);
      }
    });

    console.table([
      {
        modelo: modelLabel,
        cantidadMeshHijos: meshes.length,
        esExplosionable: meshes.length >= 2
      }
    ]);

    if (meshes.length > 1) {
      meshes.forEach((mesh, index) => {
        const rawName = (mesh.name || '').toLowerCase();
        let dir = new THREE.Vector3();
        let dist = 1.8;
        let label = mesh.name || `Componente ${index + 1}`;

        if (rawName.includes('cube.042') || rawName.includes('body') || rawName.includes('chassis') || rawName.includes('chasis')) {
          dir.set(0, 0, -0.7);
          dist = 1.3;
          label = language === 'es' ? 'Chasis Principal Unibody (Titanio)' : 'Titanium Unibody Chassis';
        } else if (rawName.includes('cylinder.034') || (rawName.includes('button') && index === 1)) {
          dir.set(1.8, -0.35, 0);
          dist = 2.2;
          label = language === 'es' ? 'Botón Inferior Lateral (Volumen)' : 'Lower Lateral Button (Volume)';
        } else if (rawName.includes('cylinder.036') || (rawName.includes('button') && index === 2)) {
          dir.set(1.8, 0.35, 0);
          dist = 2.2;
          label = language === 'es' ? 'Botón Superior Lateral (Power)' : 'Upper Lateral Button (Power)';
        } else if (rawName.includes('cylinder.035') || rawName.includes('dial') || rawName.includes('antenna')) {
          dir.set(-0.4, 2.0, 0.3);
          dist = 2.5;
          label = language === 'es' ? 'Selector Giratorio / Antena Óptica' : 'Rotary Selector / Optical Antenna';
        } else if (rawName.includes('screen') || rawName.includes('pantalla')) {
          dir.set(0, 0, 1.8);
          dist = 2.2;
          label = language === 'es' ? 'Display Táctil OLED Retro' : 'Retro OLED Touch Display';
        } else if (rawName.includes('bezel') || rawName.includes('hood') || rawName.includes('marco')) {
          dir.set(0, 0, 0.9);
          dist = 1.2;
          label = language === 'es' ? 'Marco Biselado Frontal' : 'Front Beveled Bezel';
        } else if (rawName.includes('kb') || rawName.includes('teclado')) {
          dir.set(0, -0.9, 1.3);
          dist = 1.6;
          label = language === 'es' ? 'Módulo Teclado Táctil' : 'Tactile Keyboard Module';
        } else if (rawName.includes('slab') || rawName.includes('cimentacion')) {
          dir.set(0, -1.8, 0);
          dist = 1.8;
          label = language === 'es' ? 'Losa de Cimentación & Suelo' : 'Foundation Slab & Floor';
        } else if (rawName.includes('mod') || rawName.includes('habitat')) {
          dir.set(0.4, 0.4, -0.8);
          dist = 1.6;
          label = language === 'es' ? 'Pabellón Habitacional Cantilever' : 'Cantilever Habitat Pavilion';
        } else if (rawName.includes('glass') || rawName.includes('vidrio')) {
          dir.set(0.4, 0.4, 2.0);
          dist = 2.4;
          label = language === 'es' ? 'Muro Cortina Panorámico de Vidrio' : 'Panoramic Glass Curtain Wall';
        } else if (rawName.includes('col') || rawName.includes('pilar')) {
          const colCenter = new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3());
          dir.set(colCenter.x > 0 ? 1.5 : -1.5, -0.4, colCenter.z > 0 ? 1.5 : -1.5);
          dist = 2.0;
          label = language === 'es' ? 'Pilar Espacial Estructural' : 'Structural Spaceframe Column';
        } else if (rawName.includes('louver') || rawName.includes('pergola')) {
          dir.set(0.3, 2.2, 0.6);
          dist = 2.5;
          label = language === 'es' ? 'Lamas de Protección Solar' : 'Solar Shading Louvers';
        } else if (rawName.includes('tube') || rawName.includes('diodo')) {
          dir.set(0, 2.0, -0.3);
          dist = 2.2;
          label = language === 'es' ? 'Diodos de Vacío Lumínicos' : 'Vacuum Tube Diodes';
        } else if (rawName.includes('fin') || rawName.includes('aleta')) {
          dir.set(-1.8, 0, 0);
          dist = 2.0;
          label = language === 'es' ? 'Aleta Disipadora Térmica' : 'Thermal Dissipation Fin';
        } else if (rawName.includes('microwave.001') || rawName.includes('puerta') || rawName.includes('door')) {
          dir.set(0, 0, 2.0);
          dist = 2.2;
          label = language === 'es' ? 'Puerta / Enclosure Frontal' : 'Front Door / Enclosure';
        } else if (rawName.includes('microwave.002') || rawName.includes('panel') || rawName.includes('dial')) {
          dir.set(1.8, 0.4, 0.8);
          dist = 2.0;
          label = language === 'es' ? 'Bandeja & Interfaz Control' : 'Turntable & Control Panel';
        } else if (rawName.includes('microwave')) {
          dir.set(0, 0, -0.6);
          dist = 1.0;
          label = language === 'es' ? 'Chasis Cavidad Reforzada' : 'Reinforced Cavity Chassis';
        } else if (rawName.includes('pcylinder') || rawName.includes('cupula') || rawName.includes('dome')) {
          dir.set(0, 2.4, 0);
          dist = 2.4;
          label = language === 'es' ? 'Cúpula & Remate Superior' : 'Dome & Upper Pinnacle';
        } else if (rawName.includes('polysurface') || rawName.includes('muro') || rawName.includes('base')) {
          dir.set(0, -1.2, 0);
          dist = 1.4;
          label = language === 'es' ? 'Cuerpo Garita & Aspilleras' : 'Sentry Watchtower & Loophole Base';
        } else if (rawName.includes('head') || rawName.includes('cabeza')) {
          dir.set(0, 2.6, 0);
          dist = 2.6;
          label = language === 'es' ? 'Módulo Craneal & Sensores' : 'Cranial Module & Sensors';
        } else if (rawName.includes('neck') || rawName.includes('cuello')) {
          dir.set(0, 1.2, 0);
          dist = 1.4;
          label = language === 'es' ? 'Cuello Articulado' : 'Articulated Neck';
        } else if (rawName.includes('arm') || rawName.includes('brazo')) {
          dir.set(2.0, 0.3, 0);
          dist = 2.2;
          label = language === 'es' ? 'Extremidades Superiores (Brazos)' : 'Upper Limbs (Arms)';
        } else if (rawName.includes('hand') || rawName.includes('mano')) {
          dir.set(2.8, -0.2, 0.4);
          dist = 2.8;
          label = language === 'es' ? 'Efectores Finales (Manos)' : 'End Effectors (Hands)';
        } else if (rawName.includes('leg') || rawName.includes('feet') || rawName.includes('pierna') || rawName.includes('pie')) {
          dir.set(0, -2.4, 0);
          dist = 2.4;
          label = language === 'es' ? 'Locomoción & Pies' : 'Locomotion & Feet';
        } else if (rawName.includes('torso')) {
          dir.set(0, 0, 0);
          dist = 0;
          label = language === 'es' ? 'Chasis Torso Central' : 'Central Torso Chassis';
        } else {
          const b = new THREE.Box3().setFromObject(mesh);
          const c = b.getCenter(new THREE.Vector3());
          dir.copy(c).sub(modelCenter);
          if (dir.lengthSq() < 0.001) {
            dir.set((index % 2 === 0 ? 1 : -1) * 0.8, 1.2, (index % 3 === 0 ? 1 : -1) * 0.8);
          } else {
            dir.normalize();
          }
          dist = 1.8;
        }

        comps.push({
          mesh,
          originalPosition: mesh.position.clone(),
          direction: dir,
          distance: dist,
          name: label
        });
      });
    }

    explodedComponentsRef.current = comps;
    setActiveExplodedCount(comps.length);
  }, [language]);

  // ============================================================================
  // PASO 5: PROCESAMIENTO, CENTRADO Y NORMALIZACIÓN DE ESCALA (THREE.Box3)
  // ============================================================================
  const processLoadedAsset = useCallback(
    (
      object: THREE.Object3D,
      fileName: string,
      isDraco = false,
      targetScale = 3.2,
      wireframeMode = false,
      compressionLabel?: string,
      fileSizeBytes: number | null = null
    ) => {
      if (!sceneRefs.current.scene) return;

      // 1. Limpieza profunda en la GPU del modelo anterior (geometrías, materiales, texturas y mapa PBR original)
      if (sceneRefs.current.currentMeshGroup) {
        sceneRefs.current.scene.remove(sceneRefs.current.currentMeshGroup);
        disposeGroup(
          sceneRefs.current.currentMeshGroup,
          uploadedModelRef.current.originalMaterialsMap.values()
        );
      }

      const wrapper = new THREE.Group();
      uploadedModelRef.current.originalMaterialsMap.clear();
      uploadedModelRef.current.object = null;

      let totalVerts = 0;

      // 2. Travesía de la jerarquía de nodos de Blender
      object.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          const shadowsOn = qualityProfileRef.current.shadowsEnabled;
          mesh.castShadow = shadowsOn;
          mesh.receiveShadow = shadowsOn;

          // Almacenar el material PBR original para alternar wireframe sin pérdida de texturas
          if (mesh.material) {
            uploadedModelRef.current.originalMaterialsMap.set(
              mesh,
              Array.isArray(mesh.material) ? [...mesh.material] : mesh.material
            );

            // Si el visor está en modo Wireframe al cargar, aplicar Tangerine #F57E00
            if (wireframeMode) {
              mesh.material = new THREE.MeshStandardMaterial({
                color: 0xf57e00,
                emissive: 0xf57e00,
                emissiveIntensity: 0.6,
                wireframe: true
              });
            }
          }

          // Extracción de telemetría técnica real del asset de Blender
          if (mesh.geometry) {
            const pos = mesh.geometry.attributes.position;
            if (pos) totalVerts += pos.count;
          }
        }
      });

      const maxTextureResolution = extractMaxTextureResolution(
        uploadedModelRef.current.originalMaterialsMap
      );

      // 3. Centrado del modelo en el origen (0, 0, 0)
      const box = new THREE.Box3().setFromObject(object);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());

      const hasValidSize =
        isFinite(size.x) &&
        isFinite(size.y) &&
        isFinite(size.z) &&
        (size.x > 0 || size.y > 0 || size.z > 0);
      const dimensionsMeters = hasValidSize
        ? { x: size.x, y: size.y, z: size.z }
        : null;

      object.position.sub(center);
      wrapper.add(object);

      // 4. Normalización automática de escala para presentación equilibrada
      const maxDim = Math.max(size.x, size.y, size.z);
      const normFactor = maxDim > 0 && isFinite(maxDim) ? targetScale / maxDim : 1;
      normalizationFactorRef.current = normFactor;
      if (maxDim > 0 && isFinite(maxDim)) {
        wrapper.scale.setScalar(normFactor);
      }

      // 5. Ajuste sobre el pedestal de inspección industrial
      const fitted = new THREE.Box3().setFromObject(wrapper);
      if (fitted.min.y < -1.5) {
        wrapper.position.y += (-1.5 - fitted.min.y);
      }

      wrapper.rotation.set(0, 0, 0);
      sceneRefs.current.scene.add(wrapper);
      sceneRefs.current.currentMeshGroup = wrapper;
      uploadedModelRef.current.object = object;

      // 6. Configurar componentes dinámicos para la Vista Explosionada
      setupExplodedComponents(object, fileName);

      // 7. Actualización de telemetría de inspección (triangles/drawCalls se leen tras renderizar el frame)
      renderInfoRef.current.needsSync = true;
      setStats({
        vertices: totalVerts > 0 ? totalVerts : null,
        triangles: null,
        drawCalls: null,
        fileSizeBytes,
        maxTextureResolution,
        dimensionsMeters,
        dracoStatus:
          compressionLabel ??
          (isDraco ? 'DRACO v1.5.6 (GOOGLE CDN)' : 'GLTF / GLB (SIN DRACO)')
      });

      pendingPointRef.current = null;
      setPendingMeasurePoint(null);
      setUploadedModelName(fileName);
      setUploadError(null);
      setIsLoadingModel(false);
      setAutoRotate(false);
      autoRotateRef.current = false;
      handleResetCamera();
    },
    [handleResetCamera, setupExplodedComponents]
  );

  // ============================================================================
  // PASO 2: CARGADOR DE MODELOS MANUALES BLENDER (.GLB) CON DRACOLOADER
  // ============================================================================
  const loadBlenderGlbModel = useCallback(
    async (modelId: BuiltinModelId, wireframeMode: boolean) => {
      const meta = BLENDER_MODELS_REGISTRY[modelId];
      if (!meta) return;

      if (NON_INSPECTABLE_MODELS.includes(modelId)) {
        setIsLoadingModel(false);
        setUploadError(
          language === 'es'
            ? `El prop "${meta.title}" está reservado para exhibición en catálogo y no está disponible para inspección en el visor 3D.`
            : `The prop "${meta.title}" is reserved for catalog exhibition only and is not available in the 3D inspection viewer.`
        );
        return;
      }

      const seq = ++loadSeqRef.current;
      setIsLoadingModel(true);
      setUploadError(null);
      soundEngine.playModelLoadSound();

      // Resetear estado de explosión, rotación y punto de medición pendiente para el nuevo modelo
      pendingPointRef.current = null;
      setPendingMeasurePoint(null);
      setIsExplodedView(false);
      setExplodeFactor(0);
      explodeFactorRef.current = 0;
      setAutoExplode(false);
      autoExplodeRef.current = false;
      setIsDecomposedStructure(false);
      setAutoRotate(false);
      autoRotateRef.current = false;

      // Resolver URL Same-Origin considerando Vite BASE_URL (/Iguananet/ o /)
      const resolvedUrl = resolveModelUrl(meta.relativePath);
      const lastSlash = resolvedUrl.lastIndexOf('/');
      const basePath = lastSlash >= 0 ? resolvedUrl.slice(0, lastSlash + 1) : '';

      const triggerProceduralFallback = (err: unknown) => {
        if (seq !== loadSeqRef.current) return;
        console.warn(`[Iguana3D] Fallback procedural activo para ${meta.title} (${resolvedUrl}):`, err);
        latestAssetBufferRef.current = {
          buffer: null,
          fileName: meta.fileName,
          kind: 'procedural'
        };
        validationSeqRef.current += 1;
        setValidationState({
          status: 'not_applicable',
          report: null,
          errorMessage: null
        });
        setIsValidatorDropdownOpen(false);
        if (sceneRefs.current.scene) {
          if (sceneRefs.current.currentMeshGroup) {
            sceneRefs.current.scene.remove(sceneRefs.current.currentMeshGroup);
            disposeGroup(
              sceneRefs.current.currentMeshGroup,
              uploadedModelRef.current.originalMaterialsMap.values()
            );
          }
          uploadedModelRef.current.originalMaterialsMap.clear();
          uploadedModelRef.current.object = null;
          const fallbackGroup = buildCompositeModel(modelId, wireframeMode);
          sceneRefs.current.scene.add(fallbackGroup);
          sceneRefs.current.currentMeshGroup = fallbackGroup;
          setupExplodedComponents(fallbackGroup, modelId);
        }
        setIsLoadingModel(false);
      };

      try {
        const response = await fetch(resolvedUrl);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} al descargar ${resolvedUrl}`);
        }
        const buffer = await response.arrayBuffer();
        if (seq !== loadSeqRef.current) return;

        const downloadedBytes = buffer.byteLength;
        latestAssetBufferRef.current = {
          buffer,
          fileName: meta.fileName,
          kind: 'glb'
        };
        validationSeqRef.current += 1;
        setValidationState({
          status: 'idle',
          report: null,
          errorMessage: null
        });
        setIsValidatorDropdownOpen(false);

        // Reutilizar instancia única de DRACOLoader (WASM oficial Google CDN)
        const dracoLoader = getSharedDracoLoader();

        // Inicializar cargador GLTF conectado al decodificador DRACO compartido
        const gltfLoader = new GLTFLoader();
        gltfLoader.setDRACOLoader(dracoLoader);
        gltfLoader.setCrossOrigin('anonymous');

        gltfLoader.parse(
          buffer,
          basePath,
          (gltf) => {
            if (seq !== loadSeqRef.current) {
              disposeObject3D(gltf.scene);
              return;
            }
            const hasDraco = Boolean(
              gltf.parser?.json?.extensionsUsed?.includes('KHR_draco_mesh_compression')
            );
            processLoadedAsset(
              gltf.scene,
              `${meta.title} (${meta.fileName})`,
              hasDraco,
              meta.targetScale,
              wireframeMode,
              undefined,
              downloadedBytes
            );
          },
          (err) => {
            triggerProceduralFallback(err);
          }
        );
      } catch (err) {
        triggerProceduralFallback(err);
      }
    },
    [processLoadedAsset, buildCompositeModel, setupExplodedComponents, getSharedDracoLoader, language]
  );

  // ============================================================================
  // INICIALIZACIÓN DE THREE.JS CON ROOMENVIRONMENT & PERFIL DE CALIDAD
  // ============================================================================
  const webglContextKey = `${qualityProfile.antialias ? 'aa1' : 'aa0'}-${qualityProfile.powerPreference}`;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialQuality = qualityProfileRef.current;

    // 1. Escena WebGL con fondo oscuro industrial
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x162937);
    sceneRefs.current.scene = scene;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    // 2. Cámara de perspectiva
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(4.2, 3.0, 5.0);
    sceneRefs.current.camera = camera;

    // 3. Renderizador con perfil de calidad activo (ALTO / MEDIO / BAJO)
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: initialQuality.antialias,
        powerPreference: initialQuality.powerPreference
      });
      setWebglError(false);
    } catch (err) {
      console.warn('WebGL context creation failed in IguanaInspectionBay:', err);
      setWebglError(true);
      return;
    }

    let mainContextLostCount = 0;
    let mainContextRestoredCount = 0;
    let isMainContextLost = false;
    let isDisposed = false;
    let isIntersectionVisible = true;
    let isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
    let animId = 0;
    let autoExplodeAccumulatedMs = 0;

    const emitMainDebug = () => {
      if (!IS_DEBUG_MODE || !renderer) return;
      const perf = perfMonitorRef.current;
      const info = renderer.info;
      pushMainDebugSnapshot({
        avgFps: perf.deltas.length > 0 ? perf.fps : null,
        minFps: perf.minFps,
        frameTimeMs: perf.deltas.length > 0 ? perf.frameTimeMs : null,
        devicePixelRatio:
          typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
            ? window.devicePixelRatio
            : 1,
        appliedPixelRatio: renderer.getPixelRatio(),
        canvasWidthPx: renderer.domElement.width,
        canvasHeightPx: renderer.domElement.height,
        cssWidthPx: renderer.domElement.clientWidth,
        cssHeightPx: renderer.domElement.clientHeight,
        qualityProfile: `${qualityModeRef.current === 'auto' ? 'AUTO' : 'MANUAL'} · ${qualityProfileRef.current.debugLabel}`,
        auditProfileId: auditProfileIdRef.current,
        renderCalls: info.render.calls,
        renderTriangles: info.render.triangles,
        memoryGeometries: info.memory.geometries,
        memoryTextures: info.memory.textures,
        contextLostCount: mainContextLostCount,
        contextRestoredCount: mainContextRestoredCount,
        isContextLost: isMainContextLost,
        activeModel: activeModelDisplayNameRef.current,
        updatedAtMs: performance.now()
      });
    };

    const bakeRoomEnvironment = () => {
      if (!sceneRefs.current.pmremGenerator) {
        sceneRefs.current.pmremGenerator = new THREE.PMREMGenerator(renderer);
      }
      const pmrem = sceneRefs.current.pmremGenerator;
      sceneRefs.current.envTarget?.dispose();
      const roomEnv = new RoomEnvironment();
      const envTarget = pmrem.fromScene(roomEnv, 0.04);
      roomEnv.dispose();
      sceneRefs.current.envTarget = envTarget;
      scene.environment = envTarget.texture;
    };

    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, initialQuality.maxPixelRatio)
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = exposure;
    renderer.shadowMap.enabled = initialQuality.shadowsEnabled;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    sceneRefs.current.renderer = renderer;
    sceneRefs.current.emitMainDebug = emitMainDebug;

    // 4. OrbitControls con amortiguación suave
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 20;
    controls.minDistance = 1.2;
    const lockedNow = isCanvasFocusedRef.current || isViewerExpandedRef.current;
    container.style.touchAction = lockedNow ? 'none' : 'pan-y';
    container.style.overscrollBehavior = lockedNow ? 'none' : 'auto';
    renderer.domElement.style.touchAction = lockedNow ? 'none' : 'pan-y';
    renderer.domElement.style.overscrollBehavior = lockedNow ? 'none' : 'auto';
    sceneRefs.current.controls = controls;

    // 5. Entorno RoomEnvironment (previene modelos PBR negros sin luz HDRI externa)
    bakeRoomEnvironment();

    // 6. Plataforma de iluminación de estudio de inspección
    const keyLight = new THREE.DirectionalLight(0xffeedd, 2.0);
    keyLight.position.set(6, 8, 6);
    keyLight.castShadow = initialQuality.shadowsEnabled;
    scene.add(keyLight);
    sceneRefs.current.keyLight = keyLight;

    const rimLight = new THREE.DirectionalLight(0x99eeff, 1.4);
    rimLight.position.set(-6, 4, -6);
    scene.add(rimLight);

    const groundHemi = new THREE.HemisphereLight(0x99eeff, 0x162937, 0.6);
    scene.add(groundHemi);

    // Cuadrícula pedestal de inspección industrial
    const grid = new THREE.GridHelper(16, 20, 0xf57e00, 0x244156);
    grid.position.y = -1.6;
    scene.add(grid);

    // Barra de referencia física de 1.00 m sobre el pedestal + etiqueta
    const scaleRefGroup = new THREE.Group();
    scaleRefGroup.position.set(2.4, -1.6, 2.2);

    const barMat = new THREE.MeshBasicMaterial({ color: 0xf57e00 });
    const capMat = new THREE.MeshBasicMaterial({ color: 0x99eeff });
    const barGeo = new THREE.BoxGeometry(1.0, 0.04, 0.06);
    const capGeo = new THREE.BoxGeometry(0.04, 0.14, 0.14);

    const scaleBar = new THREE.Mesh(barGeo, barMat);
    scaleBar.position.y = 0.02;
    const capLeft = new THREE.Mesh(capGeo, capMat);
    capLeft.position.set(-0.5, 0.07, 0);
    const capRight = new THREE.Mesh(capGeo, capMat);
    capRight.position.set(0.5, 0.07, 0);
    scaleRefGroup.add(scaleBar, capLeft, capRight);

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 256;
    labelCanvas.height = 64;
    const lctx = labelCanvas.getContext('2d');
    if (lctx) {
      lctx.fillStyle = 'rgba(14, 27, 36, 0.9)';
      lctx.fillRect(4, 4, 248, 56);
      lctx.strokeStyle = '#99EEFF';
      lctx.lineWidth = 3;
      lctx.strokeRect(4, 4, 248, 56);
      lctx.fillStyle = '#FFFFFF';
      lctx.font = 'bold 28px monospace';
      lctx.textAlign = 'center';
      lctx.textBaseline = 'middle';
      lctx.fillText('1.00 m', 128, 34);
    }
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const labelMat = new THREE.SpriteMaterial({ map: labelTex, transparent: true });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 0.32, 0);
    labelSprite.scale.set(0.95, 0.24, 1);
    scaleRefGroup.add(labelSprite);
    scene.add(scaleRefGroup);

    // Grupo para líneas guía CAD vectoriales de la Vista Explosionada
    const guideLinesGroup = new THREE.Group();
    scene.add(guideLinesGroup);
    sceneRefs.current.guideLinesGroup = guideLinesGroup;

    // Grupo dedicado para marcadores y segmentos de la herramienta MEDIR
    const measureGroup = new THREE.Group();
    scene.add(measureGroup);
    sceneRefs.current.measureGroup = measureGroup;

    // Raycaster sobre canvas para MEDIR + detector unificado de doble toque/doble clic compatible con OrbitControls
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let measureDownPos: { x: number; y: number; pointerId: number } | null = null;
    const activePointers = new Map<
      number,
      { startX: number; startY: number; pointerType: string; moved: boolean }
    >();
    let gestureHadMultiTouch = false;
    let lastCleanTap: { x: number; y: number; time: number; pointerType: string } | null = null;

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) {
        return;
      }

      activePointers.set(e.pointerId, {
        startX: e.clientX,
        startY: e.clientY,
        pointerType: e.pointerType,
        moved: false
      });

      if (activePointers.size >= 2) {
        gestureHadMultiTouch = true;
        lastCleanTap = null;
      }

      if (isViewerExpandedRef.current) {
        wakeExpandedControlsRef.current();
      }

      if (!isMeasureModeRef.current || e.button !== 0) {
        measureDownPos = null;
        return;
      }
      measureDownPos = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      const tracked = activePointers.get(e.pointerId);
      if (tracked && !tracked.moved) {
        const moveThreshold = tracked.pointerType === 'mouse' ? 4 : 8;
        if (Math.hypot(e.clientX - tracked.startX, e.clientY - tracked.startY) > moveThreshold) {
          tracked.moved = true;
        }
      }
      if (isViewerExpandedRef.current && e.pointerType === 'mouse') {
        wakeExpandedControlsRef.current();
      }
    };

    const onCanvasPointerCancel = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        gestureHadMultiTouch = false;
      }
      lastCleanTap = null;
      if (measureDownPos && measureDownPos.pointerId === e.pointerId) {
        measureDownPos = null;
      }
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      const tracked = activePointers.get(e.pointerId);
      activePointers.delete(e.pointerId);
      const hadMultiTouch = gestureHadMultiTouch || activePointers.size > 0;
      if (activePointers.size === 0) {
        gestureHadMultiTouch = false;
      }

      const isCleanTap =
        Boolean(tracked) &&
        !tracked!.moved &&
        !hadMultiTouch &&
        activePointers.size === 0;

      if (isCleanTap) {
        const now = performance.now();
        if (
          !isMeasureModeRef.current &&
          lastCleanTap &&
          lastCleanTap.pointerType === e.pointerType &&
          now - lastCleanTap.time <= 320 &&
          Math.hypot(e.clientX - lastCleanTap.x, e.clientY - lastCleanTap.y) <= 28
        ) {
          lastCleanTap = null;
          measureDownPos = null;
          soundEngine.playClickSound();
          toggleExpandRef.current();
          return;
        }
        lastCleanTap = {
          x: e.clientX,
          y: e.clientY,
          time: now,
          pointerType: e.pointerType
        };
        if (isViewerExpandedRef.current && !isExpandedControlsVisibleRef.current) {
          wakeExpandedControlsRef.current();
        }
      } else if (hadMultiTouch || tracked?.moved) {
        lastCleanTap = null;
      }

      if (!isMeasureModeRef.current || !measureDownPos || e.pointerId !== measureDownPos.pointerId) {
        return;
      }
      const distPx = Math.hypot(e.clientX - measureDownPos.x, e.clientY - measureDownPos.y);
      measureDownPos = null;

      // Clic sin arrastre (< 4 px ratón, < 10 px táctil); movimientos mayores corresponden a OrbitControls
      const tapThresholdPx = e.pointerType === 'touch' ? 10 : 4;
      if (distPx >= tapThresholdPx) return;

      const targetGroup = sceneRefs.current.currentMeshGroup;
      if (!targetGroup) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      targetGroup.updateMatrixWorld(true);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster
        .intersectObject(targetGroup, true)
        .filter((hit) => (hit.object as THREE.Mesh).isMesh);

      if (hits.length === 0) return;

      const worldHit = hits[0].point.clone();
      const localHit = targetGroup.worldToLocal(worldHit.clone());

      const pending = pendingPointRef.current;
      if (!pending || pending.modelKey !== activeModelKeyRef.current) {
        pendingPointRef.current = {
          localPoint: localHit,
          modelKey: activeModelKeyRef.current
        };
        setPendingMeasurePoint({ x: localHit.x, y: localHit.y, z: localHit.z });
        soundEngine.playClickSound();
        return;
      }

      const worldA = pending.localPoint.clone().applyMatrix4(targetGroup.matrixWorld);
      const sceneDistance = worldA.distanceTo(worldHit);
      const normFactor = normalizationFactorRef.current > 0 ? normalizationFactorRef.current : 1;
      const distanceMeters = sceneDistance / normFactor;

      const record: MeasurementRecord = {
        id: `meas-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        modelKey: activeModelKeyRef.current,
        modelName: activeModelDisplayNameRef.current,
        distanceMeters,
        sceneDistance,
        normalizationFactor: normFactor,
        pointA: {
          x: pending.localPoint.x,
          y: pending.localPoint.y,
          z: pending.localPoint.z
        },
        pointB: {
          x: localHit.x,
          y: localHit.y,
          z: localHit.z
        },
        createdAt: new Date().toISOString()
      };

      pendingPointRef.current = null;
      setPendingMeasurePoint(null);
      addMeasurementRef.current(record);
      soundEngine.playPillarSwitchSound();
    };

    renderer.domElement.addEventListener('pointerdown', onCanvasPointerDown);
    renderer.domElement.addEventListener('pointermove', onCanvasPointerMove);
    renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);
    renderer.domElement.addEventListener('pointercancel', onCanvasPointerCancel);

    // Política cero-descarga anticipada: ningún .glb se descarga hasta que el usuario lo pida.
    // Solo si se reconstruyó el WebGLRenderer por cambio de calidad o faltan recursos tras restaurarse el contexto, re-hidratamos desde memoria/estado.
    const hydrateActiveModelFromCache = () => {
      if (!hasRequestedModelRef.current || isDisposed) return;
      const cached = latestAssetBufferRef.current;
      if (cached?.buffer && (cached.kind === 'glb' || cached.kind === 'gltf-embedded')) {
        const meta = BLENDER_MODELS_REGISTRY[activeModelIdRef.current];
        const dracoLoader = getSharedDracoLoader();
        const gltfLoader = new GLTFLoader();
        gltfLoader.setDRACOLoader(dracoLoader);
        gltfLoader.setCrossOrigin('anonymous');
        gltfLoader.parse(
          cached.buffer,
          '',
          (gltf) => {
            if (isDisposed) {
              disposeObject3D(gltf.scene);
              return;
            }
            const hasDraco = Boolean(
              gltf.parser?.json?.extensionsUsed?.includes('KHR_draco_mesh_compression')
            );
            processLoadedAsset(
              gltf.scene,
              cached.fileName === meta?.fileName ? `${meta.title} (${meta.fileName})` : cached.fileName,
              hasDraco,
              meta?.targetScale ?? 3.2,
              isWireframeRef.current,
              undefined,
              cached.buffer ? cached.buffer.byteLength : null
            );
          },
          () => {
            if (!isDisposed) {
              loadBlenderGlbModel(activeModelIdRef.current, isWireframeRef.current);
            }
          }
        );
      } else if (cached?.kind === 'procedural') {
        const fallbackGroup = buildCompositeModel(activeModelIdRef.current, isWireframeRef.current);
        scene.add(fallbackGroup);
        sceneRefs.current.currentMeshGroup = fallbackGroup;
        setupExplodedComponents(fallbackGroup, activeModelIdRef.current);
      } else if ((cached?.kind === 'obj' || cached?.kind === 'stl') && uploadedFileRef.current) {
        const pendingUpload = uploadedFileRef.current;
        void Promise.resolve().then(async () => {
          if (isDisposed) return;
          const ext = pendingUpload.name.split('.').pop()?.toLowerCase();
          if (ext === 'obj') {
            const [text, { OBJLoader }] = await Promise.all([
              pendingUpload.text(),
              import('three/examples/jsm/loaders/OBJLoader.js')
            ]);
            if (isDisposed) return;
            const obj = new OBJLoader().parse(text);
            processLoadedAsset(obj, pendingUpload.name, false, 3.2, isWireframeRef.current, 'SIN COMPRESIÓN', pendingUpload.size);
          } else if (ext === 'stl') {
            const [buffer, { STLLoader }] = await Promise.all([
              pendingUpload.arrayBuffer(),
              import('three/examples/jsm/loaders/STLLoader.js')
            ]);
            if (isDisposed) return;
            const geo = new STLLoader().parse(buffer);
            const mat = new THREE.MeshStandardMaterial({ color: 0x99eeff, metalness: 0.85, roughness: 0.2 });
            const group = new THREE.Group();
            group.add(new THREE.Mesh(geo, mat));
            processLoadedAsset(group, pendingUpload.name, false, 3.2, isWireframeRef.current, 'SIN COMPRESIÓN', buffer.byteLength);
          }
        });
      } else {
        loadBlenderGlbModel(activeModelIdRef.current, isWireframeRef.current);
      }
    };

    const needsModelReloadAfterRestore = (): boolean => {
      if (!hasRequestedModelRef.current) return false;
      const group = sceneRefs.current.currentMeshGroup;
      if (!group || group.children.length === 0) return true;
      let broken = false;
      group.traverse((child) => {
        if (broken) return;
        const withMat = child as THREE.Object3D & { material?: THREE.Material | THREE.Material[] };
        if (!withMat.material) return;
        const mats = Array.isArray(withMat.material) ? withMat.material : [withMat.material];
        for (const mat of mats) {
          if (!mat) continue;
          const record = mat as unknown as Record<string, unknown>;
          for (const key of Object.keys(record)) {
            const val = record[key];
            if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
              const img = (val as THREE.Texture).image as HTMLImageElement | undefined;
              if (img && typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) {
                if (!img.complete || img.naturalWidth === 0) {
                  broken = true;
                  return;
                }
              }
            }
          }
        }
      });
      return broken;
    };

    if (hasRequestedModelRef.current) {
      hydrateActiveModelFromCache();
    }

    // 7. Bucle de renderizado a 60 FPS con pausa en document.hidden / fuera de pantalla y reanudación sin saltos
    const initPerfTime = performance.now();
    let lastExplodeUiUpdate = initPerfTime;
    perfMonitorRef.current.lastTime = initPerfTime;
    perfMonitorRef.current.lastUiUpdate = initPerfTime;
    perfMonitorRef.current.deltas = [];

    const canAnimate = (): boolean =>
      !isDisposed && !isMainContextLost && isIntersectionVisible && !isDocumentHidden;

    const stopLoop = () => {
      if (animId !== 0) {
        cancelAnimationFrame(animId);
        animId = 0;
      }
      perfMonitorRef.current.lastTime = 0;
    };

    const animate = () => {
      if (!canAnimate()) {
        animId = 0;
        return;
      }

      const now = performance.now();
      const perf = perfMonitorRef.current;
      let frameDeltaMs = 16.67;
      if (perf.lastTime > 0) {
        const rawDelta = now - perf.lastTime;
        if (rawDelta > 0 && rawDelta < 1000) {
          frameDeltaMs = rawDelta;
          perf.deltas.push(rawDelta);
          if (perf.deltas.length > 30) {
            perf.deltas.shift();
          }
          const avgDelta =
            perf.deltas.reduce((sum, d) => sum + d, 0) / perf.deltas.length;
          perf.frameTimeMs = avgDelta;
          perf.fps = Math.round(1000 / avgDelta);

          if (IS_DEBUG_MODE) {
            const instFps = Math.max(1, Math.round(1000 / rawDelta));
            perf.recentFpsSamples.push({ t: now, fps: instFps });
            while (
              perf.recentFpsSamples.length > 0 &&
              now - perf.recentFpsSamples[0].t > 10000
            ) {
              perf.recentFpsSamples.shift();
            }
            let minSample = instFps;
            for (let i = 0; i < perf.recentFpsSamples.length; i++) {
              if (perf.recentFpsSamples[i].fps < minSample) {
                minSample = perf.recentFpsSamples[i].fps;
              }
            }
            perf.minFps = minSample;
          }
        }
      }
      perf.lastTime = now;

      const shouldUpdateUi = now - perf.lastUiUpdate >= 500;
      const clampedDeltaMs = Math.min(frameDeltaMs, 50);

      if (sceneRefs.current.currentMeshGroup && autoRotateRef.current) {
        sceneRefs.current.currentMeshGroup.rotation.y += 0.005 * (clampedDeltaMs / 16.6667);
      }

      if (autoExplodeRef.current) {
        autoExplodeAccumulatedMs += clampedDeltaMs;
        const factor = (Math.sin(autoExplodeAccumulatedMs * 0.0014) + 1) * 0.45;
        explodeFactorRef.current = factor;
        applyExplosion();
        if (now - lastExplodeUiUpdate >= 100) {
          lastExplodeUiUpdate = now;
          setExplodeFactor(explodeFactorRef.current);
        }
      }

      controls.update();
      syncMeasureProjections();
      renderer.render(scene, camera);

      const renderCalls = renderer.info.render.calls;
      const renderTris = renderer.info.render.triangles;
      renderInfoRef.current.calls = renderCalls;
      renderInfoRef.current.triangles = renderTris;

      if (shouldUpdateUi && perf.deltas.length > 0) {
        perf.lastUiUpdate = now;
        setPerfStats({ fps: perf.fps, frameTimeMs: perf.frameTimeMs });
        if (hasRequestedModelRef.current && !isLoadingModelRef.current) {
          reportFpsSampleRef.current(perf.fps, now);
        }
        if (IS_DEBUG_MODE) {
          emitMainDebug();
        }
      }

      if (
        renderInfoRef.current.needsSync ||
        (shouldUpdateUi &&
          (renderInfoRef.current.committedCalls !== renderCalls ||
            renderInfoRef.current.committedTriangles !== renderTris))
      ) {
        renderInfoRef.current.needsSync = false;
        renderInfoRef.current.committedCalls = renderCalls;
        renderInfoRef.current.committedTriangles = renderTris;
        setStats((prev) => ({
          ...prev,
          triangles: renderTris > 0 ? renderTris : null,
          drawCalls: renderCalls > 0 ? renderCalls : null
        }));
      }

      animId = 0;
      if (canAnimate()) {
        animId = requestAnimationFrame(animate);
      }
    };

    const syncLoopState = () => {
      if (!canAnimate()) {
        stopLoop();
      } else if (animId === 0) {
        perfMonitorRef.current.lastTime = performance.now();
        animId = requestAnimationFrame(animate);
      }
    };

    // Listeners WebGL Context Lost / Restored (no duplican la recuperación interna de Three.js)
    const onContextLost = (event: Event) => {
      event.preventDefault();
      isMainContextLost = true;
      mainContextLostCount += 1;
      console.warn('WebGL context lost in IguanaInspectionBay');
      syncLoopState();
      setIsContextRecovering(true);
      setIsContextSlowRecovery(false);
      if (contextRecoveryTimerRef.current !== null) {
        window.clearTimeout(contextRecoveryTimerRef.current);
      }
      contextRecoveryTimerRef.current = window.setTimeout(() => {
        contextRecoveryTimerRef.current = null;
        if (!isDisposed && isMainContextLost) {
          setIsContextSlowRecovery(true);
        }
      }, 8000);
      reportWebglContextLossRef.current();
      emitMainDebug();
    };

    const onContextRestored = () => {
      if (contextRecoveryTimerRef.current !== null) {
        window.clearTimeout(contextRecoveryTimerRef.current);
        contextRecoveryTimerRef.current = null;
      }
      isMainContextLost = false;
      mainContextRestoredCount += 1;
      setIsContextRecovering(false);
      setIsContextSlowRecovery(false);
      setWebglError(false);

      // Re-hornear solo el entorno PMREM (offscreen FBO perdido) y validar si el modelo activo necesita recarga
      bakeRoomEnvironment();
      applyViewportResize(true);
      if (needsModelReloadAfterRestore()) {
        hydrateActiveModelFromCache();
      }
      emitMainDebug();
      syncLoopState();
    };

    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);
    if (IS_DEBUG_MODE) {
      registerResetMinFpsHandler(() => {
        perfMonitorRef.current.recentFpsSamples = [];
        perfMonitorRef.current.minFps =
          perfMonitorRef.current.deltas.length > 0 ? perfMonitorRef.current.fps : null;
        emitMainDebug();
      });
    }
    emitMainDebug();

    // Redimensionamiento responsivo unificado: ResizeObserver + visualViewport/orientationchange con debounce corto y alineación rAF
    let resizeDebounceId = 0;
    let resizeRafId = 0;
    let lastObservedWidth = Math.round(container.clientWidth || width);
    let lastObservedHeight = Math.round(container.clientHeight || height);
    let lastObservedPr = renderer.getPixelRatio();

    const applyViewportResize = (forceRender = false) => {
      if (isDisposed || !renderer) return;
      const rect = container.getBoundingClientRect();
      const nextWidth = Math.round(container.clientWidth || rect.width);
      const nextHeight = Math.round(container.clientHeight || rect.height);
      if (nextWidth <= 0 || nextHeight <= 0) return;

      const targetPr = Math.min(
        window.devicePixelRatio || 1,
        qualityProfileRef.current.maxPixelRatio
      );
      if (
        !forceRender &&
        nextWidth === lastObservedWidth &&
        nextHeight === lastObservedHeight &&
        targetPr === lastObservedPr
      ) {
        return;
      }

      lastObservedWidth = nextWidth;
      lastObservedHeight = nextHeight;
      lastObservedPr = targetPr;

      if (renderer.getPixelRatio() !== targetPr) {
        renderer.setPixelRatio(targetPr);
      }
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight, false);
      syncMeasureProjections();
      if (canAnimate()) {
        renderer.render(scene, camera);
      }
      emitMainDebug();
    };

    const scheduleDebouncedResize = () => {
      window.clearTimeout(resizeDebounceId);
      resizeDebounceId = window.setTimeout(() => {
        resizeDebounceId = 0;
        cancelAnimationFrame(resizeRafId);
        resizeRafId = requestAnimationFrame(() => {
          resizeRafId = 0;
          applyViewportResize(false);
        });
      }, 80);
    };

    sceneRefs.current.syncLayoutResize = scheduleDebouncedResize;

    const handleVisibilityChange = () => {
      isDocumentHidden = typeof document !== 'undefined' ? document.hidden : false;
      syncLoopState();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Pausar renderizado cuando el visor sale de pantalla y reanudar al volver
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isIntersectionVisible = entry.isIntersecting;
        syncLoopState();
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    const resizeObserver = new ResizeObserver(() => {
      scheduleDebouncedResize();
    });
    resizeObserver.observe(container);
    window.addEventListener('orientationchange', scheduleDebouncedResize);
    window.visualViewport?.addEventListener('resize', scheduleDebouncedResize);
    window.visualViewport?.addEventListener('scroll', scheduleDebouncedResize);

    syncLoopState();

    return () => {
      isDisposed = true;
      window.clearTimeout(resizeDebounceId);
      cancelAnimationFrame(resizeRafId);
      if (contextRecoveryTimerRef.current !== null) {
        window.clearTimeout(contextRecoveryTimerRef.current);
        contextRecoveryTimerRef.current = null;
      }
      stopLoop();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('orientationchange', scheduleDebouncedResize);
      window.visualViewport?.removeEventListener('resize', scheduleDebouncedResize);
      window.visualViewport?.removeEventListener('scroll', scheduleDebouncedResize);
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.removeEventListener('pointermove', onCanvasPointerMove);
      renderer.domElement.removeEventListener('pointerup', onCanvasPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onCanvasPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (IS_DEBUG_MODE) {
        registerResetMinFpsHandler(null);
      }

      controls.dispose();
      grid.dispose();

      if (sceneRefs.current.guideLinesGroup) {
        disposeGroup(sceneRefs.current.guideLinesGroup);
      }
      if (sceneRefs.current.measureGroup) {
        disposeGroup(sceneRefs.current.measureGroup);
      }
      measureRenderItemsRef.current = [];
      pendingRenderItemRef.current = null;

      if (sceneRefs.current.currentMeshGroup) {
        disposeGroup(
          sceneRefs.current.currentMeshGroup,
          uploadedModelRef.current.originalMaterialsMap.values()
        );
      } else {
        for (const mat of uploadedModelRef.current.originalMaterialsMap.values()) {
          disposeMaterialTree(mat);
        }
      }
      uploadedModelRef.current.originalMaterialsMap.clear();
      uploadedModelRef.current.object = null;

      barGeo.dispose();
      capGeo.dispose();
      barMat.dispose();
      capMat.dispose();
      labelTex.dispose();
      labelMat.dispose();
      sceneRefs.current.envTarget?.dispose();
      sceneRefs.current.envTarget = null;
      scene.environment = null;
      sceneRefs.current.pmremGenerator?.dispose();
      sceneRefs.current.pmremGenerator = null;

      try {
        renderer.dispose();
      } catch (e) {
        console.warn('Renderer cleanup warning:', e);
      }
      sceneRefs.current.renderer = null;
      sceneRefs.current.controls = null;
      sceneRefs.current.keyLight = null;
      sceneRefs.current.emitMainDebug = null;
      sceneRefs.current.syncLayoutResize = null;
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [
    webglContextKey,
    loadBlenderGlbModel,
    processLoadedAsset,
    buildCompositeModel,
    setupExplodedComponents,
    applyExplosion,
    syncMeasureProjections,
    getSharedDracoLoader
  ]);

  // Actualizar pixelRatio, sombras y telemetría cuando cambia el perfil sin requerir nuevo contexto WebGL (ej. MEDIO <-> BAJO)
  useEffect(() => {
    const renderer = sceneRefs.current.renderer;
    const container = mountRef.current;
    const keyLight = sceneRefs.current.keyLight;
    if (!renderer || !container) return;

    const targetPr = Math.min(window.devicePixelRatio || 1, qualityProfile.maxPixelRatio);
    if (renderer.getPixelRatio() !== targetPr) {
      renderer.setPixelRatio(targetPr);
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 500;
      if (w > 0 && h > 0) {
        renderer.setSize(w, h, false);
      }
    }

    renderer.shadowMap.enabled = qualityProfile.shadowsEnabled;
    if (keyLight) {
      keyLight.castShadow = qualityProfile.shadowsEnabled;
    }
    if (sceneRefs.current.currentMeshGroup) {
      sceneRefs.current.currentMeshGroup.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          node.castShadow = qualityProfile.shadowsEnabled;
          node.receiveShadow = qualityProfile.shadowsEnabled;
        }
      });
    }
    sceneRefs.current.emitMainDebug?.();
  }, [qualityProfile, qualityMode, qualityTier]);

  // Sincronizar layout tras cambios de expandido/teatro/telemetría usando el mismo debounce de ResizeObserver
  useEffect(() => {
    sceneRefs.current.syncLayoutResize?.();
  }, [isViewerExpandedState, isTheaterMode, isTelemetryOpen]);

  // Mantener refs sincronizadas con el estado reactivo
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    isMeasureModeRef.current = isMeasureMode;
  }, [isMeasureMode]);

  useEffect(() => {
    showGuideLinesRef.current = showGuideLines;
    applyExplosion(explodeFactorRef.current);
  }, [showGuideLines, applyExplosion]);

  // Sincronizar touch-action: none y overscroll-behavior: none mientras el visor esté enfocado o expandido
  useEffect(() => {
    const isTouchLocked = isCanvasFocused || isViewerExpandedState;
    const container = mountRef.current;
    const domEl = sceneRefs.current.renderer?.domElement;

    if (container) {
      container.style.touchAction = isTouchLocked ? 'none' : 'pan-y';
      container.style.overscrollBehavior = isTouchLocked ? 'none' : 'auto';
    }
    if (domEl) {
      domEl.style.touchAction = isTouchLocked ? 'none' : 'pan-y';
      domEl.style.overscrollBehavior = isTouchLocked ? 'none' : 'auto';
    }

    if (!isTouchLocked || typeof document === 'undefined') return;

    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    const prevBodyOverscroll = document.body.style.overscrollBehavior;
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';

    return () => {
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      document.body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, [isCanvasFocused, isViewerExpandedState, webglContextKey]);

  // En táctil (NORMAL / TEATRO): al tocar fuera del visor cuando está bloqueado, desbloquea el scroll
  useEffect(() => {
    if (!isCanvasFocused || isViewerExpandedState || typeof document === 'undefined') {
      return;
    }
    const handleOutsidePointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && !isCoarsePointer) return;
      const container = mountRef.current;
      const target = e.target as Node | null;
      if (!container || (target && !container.contains(target))) {
        blurCanvas();
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, { capture: true });
    };
  }, [isCanvasFocused, isViewerExpandedState, isCoarsePointer, blurCanvas]);

  // En táctil (NORMAL / TEATRO): evita zoom de página en Safari al pellizcar con 2 dedos sin bloquear el scroll vertical con 1 dedo (pan-y)
  useEffect(() => {
    if (!isCoarsePointer || isViewerExpandedState) return;
    const container = mountRef.current;
    if (!container) return;

    const preventSafariGesture = (event: Event) => {
      if (typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
    };

    const handleTwoFingerTouchMove = (event: TouchEvent) => {
      if (event.touches.length >= 2 && event.cancelable) {
        event.preventDefault();
      }
    };

    container.addEventListener('gesturestart', preventSafariGesture, { passive: false });
    container.addEventListener('gesturechange', preventSafariGesture, { passive: false });
    container.addEventListener('gestureend', preventSafariGesture, { passive: false });
    container.addEventListener('touchmove', handleTwoFingerTouchMove, { passive: false });

    return () => {
      container.removeEventListener('gesturestart', preventSafariGesture);
      container.removeEventListener('gesturechange', preventSafariGesture);
      container.removeEventListener('gestureend', preventSafariGesture);
      container.removeEventListener('touchmove', handleTwoFingerTouchMove);
    };
  }, [isCoarsePointer, isViewerExpandedState]);

  // Cancelar medición pendiente, salir de modo MEDIR o cerrar paneles abiertos con Esc antes de salir de expandido
  useEffect(() => {
    const handleMeasureEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const targetTag = (e.target as HTMLElement | null)?.tagName;
      if (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) return;

      if (isExpandedQualityOpen) {
        e.stopPropagation();
        setIsExpandedQualityOpen(false);
        return;
      }
      if (isMorePanelOpen) {
        e.stopPropagation();
        setIsMorePanelOpen(false);
        return;
      }
      if (isTelemetryOpen && isViewerExpandedRef.current) {
        e.stopPropagation();
        setIsTelemetryOpen(false);
        return;
      }

      if (pendingPointRef.current) {
        e.stopPropagation();
        pendingPointRef.current = null;
        setPendingMeasurePoint(null);
        soundEngine.playClickSound();
      } else if (isMeasureModeRef.current) {
        e.stopPropagation();
        isMeasureModeRef.current = false;
        setIsMeasureMode(false);
        soundEngine.playClickSound();
      }
    };
    window.addEventListener('keydown', handleMeasureEsc, true);
    return () => window.removeEventListener('keydown', handleMeasureEsc, true);
  }, [isExpandedQualityOpen, isMorePanelOpen, isTelemetryOpen]);

  // Reconstruir marcadores 3D y líneas de medición del modelo activo
  useEffect(() => {
    const measureGroup = sceneRefs.current.measureGroup;
    if (!measureGroup) return;

    disposeGroup(measureGroup);
    measureRenderItemsRef.current = [];
    pendingRenderItemRef.current = null;

    for (const item of visibleMeasurements) {
      const localA = new THREE.Vector3(item.pointA.x, item.pointA.y, item.pointA.z);
      const localB = new THREE.Vector3(item.pointB.x, item.pointB.y, item.pointB.z);

      const sphereGeoA = new THREE.SphereGeometry(0.036, 14, 14);
      const sphereGeoB = new THREE.SphereGeometry(0.036, 14, 14);
      const markerMatA = new THREE.MeshBasicMaterial({ color: 0xf57e00, depthTest: false });
      const markerMatB = new THREE.MeshBasicMaterial({ color: 0xf57e00, depthTest: false });
      const markerA = new THREE.Mesh(sphereGeoA, markerMatA);
      const markerB = new THREE.Mesh(sphereGeoB, markerMatB);
      markerA.renderOrder = 999;
      markerB.renderOrder = 999;

      const positions = new Float32Array([
        localA.x,
        localA.y,
        localA.z,
        localB.x,
        localB.y,
        localB.z
      ]);
      const lineGeo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(positions, 3);
      lineGeo.setAttribute('position', posAttr);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x99eeff,
        depthTest: false,
        transparent: true,
        opacity: 0.95
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 998;
      line.frustumCulled = false;

      measureGroup.add(line, markerA, markerB);
      measureRenderItemsRef.current.push({
        id: item.id,
        localA,
        localB,
        markerA,
        markerB,
        line,
        posAttr
      });
    }

    if (pendingMeasurePoint) {
      const localA = new THREE.Vector3(
        pendingMeasurePoint.x,
        pendingMeasurePoint.y,
        pendingMeasurePoint.z
      );
      const pendingGeo = new THREE.SphereGeometry(0.042, 16, 16);
      const pendingMat = new THREE.MeshBasicMaterial({ color: 0xf57e00, depthTest: false });
      const marker = new THREE.Mesh(pendingGeo, pendingMat);
      marker.renderOrder = 999;
      measureGroup.add(marker);
      pendingRenderItemRef.current = { localA, marker };
    }

    syncMeasureProjections();
  }, [visibleMeasurements, pendingMeasurePoint, activeModelKey, isLoadingModel, syncMeasureProjections]);

  // Manejadores para la Vista Explosionada
  const handleExplodeSliderChange = (newFactor: number) => {
    setAutoExplode(false);
    autoExplodeRef.current = false;
    setExplodeFactor(newFactor);
    explodeFactorRef.current = newFactor;
    if (newFactor > 0.01 && !isExplodedView) {
      setIsExplodedView(true);
    } else if (newFactor <= 0.01 && isExplodedView) {
      setIsExplodedView(false);
    }
    applyExplosion(newFactor);
  };

  const handleToggleExplodedView = () => {
    if (activeExplodedCount < 2) return;

    const next = !isExplodedView;
    setIsExplodedView(next);
    soundEngine.playPillarSwitchSound();

    if (next) {
      const defaultFactor = 0.75;
      setExplodeFactor(defaultFactor);
      explodeFactorRef.current = defaultFactor;
      applyExplosion(defaultFactor);
    } else {
      setAutoExplode(false);
      autoExplodeRef.current = false;
      setExplodeFactor(0);
      explodeFactorRef.current = 0;
      applyExplosion(0);
    }
  };

  const handleToggleAutoExplode = () => {
    const next = !autoExplode;
    setAutoExplode(next);
    autoExplodeRef.current = next;
    soundEngine.playClickSound();
    if (next && !isExplodedView) {
      setIsExplodedView(true);
    } else if (!next) {
      setExplodeFactor(explodeFactorRef.current);
    }
  };

  const handleToggleApartmentDecomposed = (decomposed: boolean) => {
    setIsDecomposedStructure(decomposed);
    soundEngine.playClickSound();

    if (sceneRefs.current.scene) {
      if (sceneRefs.current.currentMeshGroup) {
        sceneRefs.current.scene.remove(sceneRefs.current.currentMeshGroup);
        disposeGroup(
          sceneRefs.current.currentMeshGroup,
          uploadedModelRef.current.originalMaterialsMap.values()
        );
      }
      uploadedModelRef.current.originalMaterialsMap.clear();
      uploadedModelRef.current.object = null;

      if (decomposed) {
        latestAssetBufferRef.current = {
          buffer: null,
          fileName: 'FUSION_CORE_DECOMPOSED',
          kind: 'procedural'
        };
        validationSeqRef.current += 1;
        setValidationState({ status: 'not_applicable', report: null, errorMessage: null });
        setIsValidatorDropdownOpen(false);
        const compositeGroup = buildCompositeModel('FUSION_CORE', isWireframe);
        sceneRefs.current.scene.add(compositeGroup);
        sceneRefs.current.currentMeshGroup = compositeGroup;
        setupExplodedComponents(compositeGroup, 'FUSION_CORE');
        setIsExplodedView(true);
        setExplodeFactor(0.75);
        explodeFactorRef.current = 0.75;
        applyExplosion(0.75);
      } else {
        loadBlenderGlbModel('FUSION_CORE', isWireframe);
        setIsExplodedView(false);
        setExplodeFactor(0);
        explodeFactorRef.current = 0;
      }
    }
  };

  const handleTogglePhoneDecomposed = (decomposed: boolean) => {
    setIsDecomposedStructure(decomposed);
    soundEngine.playClickSound();

    if (sceneRefs.current.scene) {
      if (sceneRefs.current.currentMeshGroup) {
        sceneRefs.current.scene.remove(sceneRefs.current.currentMeshGroup);
        disposeGroup(
          sceneRefs.current.currentMeshGroup,
          uploadedModelRef.current.originalMaterialsMap.values()
        );
      }
      uploadedModelRef.current.originalMaterialsMap.clear();
      uploadedModelRef.current.object = null;

      if (decomposed) {
        latestAssetBufferRef.current = {
          buffer: null,
          fileName: 'TERMINAL_DECOMPOSED',
          kind: 'procedural'
        };
        validationSeqRef.current += 1;
        setValidationState({ status: 'not_applicable', report: null, errorMessage: null });
        setIsValidatorDropdownOpen(false);
        const compositeGroup = buildCompositeModel('TERMINAL', isWireframe);
        sceneRefs.current.scene.add(compositeGroup);
        sceneRefs.current.currentMeshGroup = compositeGroup;
        setupExplodedComponents(compositeGroup, 'TERMINAL');
        setIsExplodedView(true);
        setExplodeFactor(0.75);
        explodeFactorRef.current = 0.75;
        applyExplosion(0.75);
      } else {
        loadBlenderGlbModel('TERMINAL', isWireframe);
      }
    }
  };

  // Solicitud controlada de descarga .glb con confirmación en móviles si pesa > 3 MB
  const requestBuiltinModelLoad = useCallback(
    async (id: BuiltinModelId, wireframeOverride?: boolean) => {
      const meta = BLENDER_MODELS_REGISTRY[id];
      if (!meta) return;

      if (NON_INSPECTABLE_MODELS.includes(id)) {
        setUploadError(
          language === 'es'
            ? `El prop "${meta.title}" está reservado para exhibición y no está disponible para inspección en el visor 3D.`
            : `The prop "${meta.title}" is reserved for exhibition and is not available in the 3D inspection viewer.`
        );
        return;
      }

      let realSizeBytes = meta.fileSizeBytes;
      if (!Number.isFinite(realSizeBytes) || realSizeBytes <= 0) {
        try {
          const headRes = await fetch(resolveModelUrl(meta.relativePath), { method: 'HEAD' });
          const len = Number(headRes.headers.get('content-length'));
          if (Number.isFinite(len) && len > 0) realSizeBytes = len;
        } catch {
          realSizeBytes = 0;
        }
      }

      if (isCoarsePointerRef.current && realSizeBytes > HEAVY_MODEL_THRESHOLD_BYTES) {
        const descTitles: Record<BuiltinModelId, string> = {
          TERMINAL: t.inspectionBay.modelDescriptions.terminal.title,
          DRONE: t.inspectionBay.modelDescriptions.drone.title,
          ARCHVIZ: t.inspectionBay.modelDescriptions.archviz.title,
          FUSION_CORE: t.inspectionBay.modelDescriptions.fusionCore.title,
          MICROWAVE: t.inspectionBay.modelDescriptions.microwave.title,
          GARITA: t.inspectionBay.modelDescriptions.garita.title,
          ATM: t.inspectionBay.modelDescriptions.atm.title,
          ROBOT: t.inspectionBay.modelDescriptions.robot.title,
          FOUNTAIN: t.inspectionBay.modelDescriptions.fountain.title
        };
        setPendingHeavyConfirm({
          modelId: id,
          title: descTitles[id] || meta.title,
          fileName: meta.fileName,
          sizeBytes: realSizeBytes
        });
        return;
      }

      setPendingHeavyConfirm(null);
      uploadedFileRef.current = null;
      setHasRequestedModel(true);
      hasRequestedModelRef.current = true;
      loadBlenderGlbModel(id, wireframeOverride ?? isWireframeRef.current);
    },
    [language, loadBlenderGlbModel, t]
  );

  const handleConfirmHeavyModel = () => {
    if (!pendingHeavyConfirm) return;
    const { modelId } = pendingHeavyConfirm;
    soundEngine.playClickSound();
    setPendingHeavyConfirm(null);
    uploadedFileRef.current = null;
    setHasRequestedModel(true);
    hasRequestedModelRef.current = true;
    loadBlenderGlbModel(modelId, isWireframe);
  };

  const handleCancelHeavyModel = () => {
    soundEngine.playClickSound();
    setPendingHeavyConfirm(null);
  };

  // Sincronizar selección externa desde el catálogo ÚNICAMENTE cuando el usuario pulsa Inspeccionar 3D
  useEffect(() => {
    const modelChanged = initialModel && initialModel !== prevInitialModelPropRef.current;
    const clickedCatalogInspect = inspectRequestSeq !== prevInspectRequestSeqRef.current;
    if (!modelChanged && !clickedCatalogInspect) return;

    prevInitialModelPropRef.current = initialModel;
    prevInspectRequestSeqRef.current = inspectRequestSeq;

    if (NON_INSPECTABLE_MODELS.includes(initialModel)) {
      setUploadError(
        language === 'es'
          ? `El prop "${BLENDER_MODELS_REGISTRY[initialModel]?.title || initialModel}" está reservado para exhibición y no está disponible para inspección en el visor 3D.`
          : `The prop "${BLENDER_MODELS_REGISTRY[initialModel]?.title || initialModel}" is reserved for exhibition and is not available in the 3D inspection viewer.`
      );
      return;
    }

    setActiveModelId(initialModel);
    setUploadedModelName(null);
    setUploadError(null);
    void requestBuiltinModelLoad(initialModel, isWireframe);
  }, [initialModel, inspectRequestSeq, isWireframe, requestBuiltinModelLoad, language]);

  // Manejador de cambio manual de modelo mediante pestañas o modal
  const handleModelSelect = (id: BuiltinModelId) => {
    prevInitialModelPropRef.current = id;
    setActiveModelId(id);
    setUploadedModelName(null);
    setUploadError(null);
    setAutoRotate(false);
    autoRotateRef.current = false;
    void requestBuiltinModelLoad(id, isWireframe);
    onModelChange?.(id);
  };

  // Alternar modo Wireframe en color Tangerine (#F57E00) con restauración de texturas PBR
  const handleToggleWireframe = () => {
    const nextWire = !isWireframe;
    setIsWireframe(nextWire);
    soundEngine.playWireframeToggleSound(nextWire);

    if (uploadedModelRef.current.object) {
      // Alternar en el modelo de Blender activo
      uploadedModelRef.current.object.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (mesh.material) {
            const orig = uploadedModelRef.current.originalMaterialsMap.get(mesh);
            if (nextWire) {
              if (orig && mesh.material !== orig) {
                disposeMaterialTree(mesh.material);
              }
              // Modo Wireframe Tangerine
              mesh.material = new THREE.MeshStandardMaterial({
                color: 0xf57e00,
                emissive: 0xf57e00,
                emissiveIntensity: 0.6,
                wireframe: true
              });
            } else if (orig) {
              if (mesh.material !== orig) {
                disposeMaterialTree(mesh.material);
              }
              // Restaurar material PBR original de Blender
              mesh.material = orig;
            }
          }
        }
      });
    } else if (sceneRefs.current.scene) {
      // Toggle en modelo procedural de fallback
      if (sceneRefs.current.currentMeshGroup) {
        sceneRefs.current.scene.remove(sceneRefs.current.currentMeshGroup);
        disposeGroup(
          sceneRefs.current.currentMeshGroup,
          uploadedModelRef.current.originalMaterialsMap.values()
        );
      }
      uploadedModelRef.current.originalMaterialsMap.clear();
      const newGroup = buildCompositeModel(activeModelId, nextWire);
      sceneRefs.current.scene.add(newGroup);
      sceneRefs.current.currentMeshGroup = newGroup;
    }
  };

  // Ejecutar validador oficial glTF usando el ArrayBuffer ya descargado/leído
  const runGltfValidation = useCallback(async (buffer: ArrayBuffer, fileName: string) => {
    const valSeq = ++validationSeqRef.current;
    setValidationState({
      status: 'validating',
      report: null,
      errorMessage: null
    });

    try {
      const report = await validateGlbBytes(buffer, fileName);
      if (valSeq !== validationSeqRef.current) return;
      setValidationState({
        status: 'ready',
        report,
        errorMessage: null
      });
    } catch (err: unknown) {
      if (valSeq !== validationSeqRef.current) return;
      const message = err instanceof Error ? err.message : 'Error ejecutando gltf-validator';
      setValidationState({
        status: 'error',
        report: null,
        errorMessage: message
      });
    }
  }, []);

  const handleManualValidate = () => {
    const cached = latestAssetBufferRef.current;
    if (!cached || !cached.buffer) return;
    if (cached.kind !== 'glb' && cached.kind !== 'gltf-embedded') return;
    soundEngine.playClickSound();
    void runGltfValidation(cached.buffer, cached.fileName);
  };

  // Load Model with DRACOLoader Google CDN standard & dynamic OBJ/STL loaders
  const handleLoadFile = useCallback(
    async (file: File) => {
      const seq = ++loadSeqRef.current;
      uploadedFileRef.current = file;
      pendingPointRef.current = null;
      setPendingMeasurePoint(null);
      setPendingHeavyConfirm(null);
      setHasRequestedModel(true);
      hasRequestedModelRef.current = true;
      setIsLoadingModel(true);
      setUploadError(null);
      setAutoRotate(false);
      autoRotateRef.current = false;
      setIsValidatorDropdownOpen(false);
      soundEngine.playModelLoadSound();

      const ext = file.name.split('.').pop()?.toLowerCase();

      try {
        if (ext === 'glb' || ext === 'gltf') {
          const buffer = await file.arrayBuffer();
          if (seq !== loadSeqRef.current) return;
          const uploadedBytes = buffer.byteLength;

          let kind: 'glb' | 'gltf-embedded' | 'gltf-external' = 'glb';
          if (ext === 'gltf') {
            const text = new TextDecoder().decode(buffer);
            kind = hasExternalGltfResources(text) ? 'gltf-external' : 'gltf-embedded';
          }

          latestAssetBufferRef.current = {
            buffer,
            fileName: file.name,
            kind
          };

          if (kind === 'gltf-external') {
            validationSeqRef.current += 1;
            setValidationState({
              status: 'not_applicable',
              report: null,
              errorMessage: null
            });
          } else if (kind === 'glb') {
            void runGltfValidation(buffer, file.name);
          } else {
            validationSeqRef.current += 1;
            setValidationState({
              status: 'idle',
              report: null,
              errorMessage: null
            });
          }

          // Reutilizar instancia única de DRACOLoader (Mandato SGX)
          const dracoLoader = getSharedDracoLoader();

          const gltfLoader = new GLTFLoader();
          gltfLoader.setDRACOLoader(dracoLoader);
          gltfLoader.setCrossOrigin('anonymous');

          gltfLoader.parse(
            buffer,
            '',
            (gltf) => {
              if (seq !== loadSeqRef.current) {
                disposeObject3D(gltf.scene);
                return;
              }
              const hasDraco = Boolean(
                gltf.parser?.json?.extensionsUsed?.includes('KHR_draco_mesh_compression')
              );
              processLoadedAsset(
                gltf.scene,
                file.name,
                hasDraco,
                3.2,
                false,
                undefined,
                uploadedBytes
              );
            },
            (err) => {
              if (seq !== loadSeqRef.current) return;
              console.error('Error parseando GLTF/DRACO:', err);
              setUploadError('Error parseando el archivo 3D. Asegúrate de que sea un modelo .GLB/.GLTF válido.');
              setIsLoadingModel(false);
            }
          );
        } else if (ext === 'obj') {
          latestAssetBufferRef.current = {
            buffer: null,
            fileName: file.name,
            kind: 'obj'
          };
          validationSeqRef.current += 1;
          setValidationState({
            status: 'not_applicable',
            report: null,
            errorMessage: null
          });
          const [text, { OBJLoader }] = await Promise.all([
            file.text(),
            import('three/examples/jsm/loaders/OBJLoader.js')
          ]);
          if (seq !== loadSeqRef.current) return;
          const objLoader = new OBJLoader();
          const obj = objLoader.parse(text);
          processLoadedAsset(obj, file.name, false, 3.2, false, 'SIN COMPRESIÓN', file.size);
        } else if (ext === 'stl') {
          latestAssetBufferRef.current = {
            buffer: null,
            fileName: file.name,
            kind: 'stl'
          };
          validationSeqRef.current += 1;
          setValidationState({
            status: 'not_applicable',
            report: null,
            errorMessage: null
          });
          const [buffer, { STLLoader }] = await Promise.all([
            file.arrayBuffer(),
            import('three/examples/jsm/loaders/STLLoader.js')
          ]);
          if (seq !== loadSeqRef.current) return;
          const stlLoader = new STLLoader();
          const geo = stlLoader.parse(buffer);
          const mat = new THREE.MeshStandardMaterial({
            color: 0x99eeff,
            metalness: 0.85,
            roughness: 0.2
          });
          const mesh = new THREE.Mesh(geo, mat);
          const group = new THREE.Group();
          group.add(mesh);
          processLoadedAsset(group, file.name, false, 3.2, false, 'SIN COMPRESIÓN', buffer.byteLength);
        } else {
          setUploadError(`Formato ".${ext}" no soportado. Sube un archivo .glb, .gltf, .obj o .stl.`);
          setIsLoadingModel(false);
        }
      } catch (err: unknown) {
        if (seq !== loadSeqRef.current) return;
        console.error(err);
        const message = err instanceof Error ? err.message : 'Error inesperado al cargar el archivo 3D.';
        setUploadError(message);
        setIsLoadingModel(false);
      }
    },
    [processLoadedAsset, runGltfValidation, getSharedDracoLoader]
  );

  const gltfErrorsMetric =
    validationState.status === 'ready' && validationState.report
      ? validationState.report.issues.numErrors
      : null;

  const activeAuditProfile = AUDIT_PROFILES[auditProfileId];
  const auditEvaluation = useMemo(
    () =>
      evaluate(activeAuditProfile, {
        fileSizeBytes: stats.fileSizeBytes,
        triangles: stats.triangles,
        drawCalls: stats.drawCalls,
        maxTextureResolution: stats.maxTextureResolution,
        gltfErrors: gltfErrorsMetric
      }),
    [
      activeAuditProfile,
      stats.fileSizeBytes,
      stats.triangles,
      stats.drawCalls,
      stats.maxTextureResolution,
      gltfErrorsMetric
    ]
  );

  // Sincronizar ?profile= en la URL (sin recargar)
  const handleAuditProfileChange = (nextId: AuditProfileId) => {
    soundEngine.playClickSound();
    setAuditProfileId(nextId);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('profile', nextId);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  };

  // Asegurar que ?profile= exista en la URL si el usuario llegó con un parámetro o default
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('profile') !== auditProfileId) {
      url.searchParams.set('profile', auditProfileId);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, [auditProfileId]);

  // Sincronizar ?model= en la URL para enlace compartible
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('model') !== activeModelId) {
      url.searchParams.set('model', activeModelId);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, [activeModelId]);

  const gltfValidationSummary = useMemo<GltfValidationSummary>(
    () => ({
      status: validationState.status,
      validatorVersion: validationState.report?.validatorVersion ?? null,
      numErrors: validationState.report?.issues.numErrors ?? null,
      numWarnings: validationState.report?.issues.numWarnings ?? null,
      numInfos: validationState.report?.issues.numInfos ?? null,
      numHints: validationState.report?.issues.numHints ?? null,
      errorMessage: validationState.errorMessage
    }),
    [validationState]
  );

  // Guardar evaluación actual en el estado compartido para el informe
  useEffect(() => {
    setAuditSnapshot({
      modelKey: activeModelKey,
      modelName: activeModelDisplayName,
      profileId: auditProfileId,
      metrics: {
        fileSizeBytes: stats.fileSizeBytes,
        triangles: stats.triangles,
        drawCalls: stats.drawCalls,
        maxTextureResolution: stats.maxTextureResolution,
        gltfErrors: gltfErrorsMetric
      },
      evaluation: auditEvaluation,
      gltfValidation: gltfValidationSummary,
      updatedAt: new Date().toISOString()
    });
  }, [
    activeModelKey,
    activeModelDisplayName,
    auditProfileId,
    stats.fileSizeBytes,
    stats.triangles,
    stats.drawCalls,
    stats.maxTextureResolution,
    gltfErrorsMetric,
    auditEvaluation,
    gltfValidationSummary,
    setAuditSnapshot
  ]);

  // Captura bajo demanda: renderiza + toDataURL en el mismo tick (sin activar preserveDrawingBuffer permanente)
  const captureViewportScreenshot = useCallback((): string | null => {
    const renderer = sceneRefs.current.renderer;
    const scene = sceneRefs.current.scene;
    const camera = sceneRefs.current.camera;
    if (!renderer || !scene || !camera) return null;
    try {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL('image/png');
    } catch (err) {
      console.error('Error capturing WebGL viewport snapshot:', err);
      return null;
    }
  }, []);

  // FPS promedio real medido; devuelve null si aún no hay muestras
  const getMeasuredAverageFps = useCallback((): number | null => {
    const deltas = perfMonitorRef.current.deltas;
    if (!deltas || deltas.length === 0) return null;
    const sum = deltas.reduce((acc, d) => acc + d, 0);
    if (sum <= 0 || !Number.isFinite(sum)) return null;
    const avgDelta = sum / deltas.length;
    return avgDelta > 0 ? Math.round(1000 / avgDelta) : null;
  }, []);

  const buildShareUrl = useCallback(
    (briefId?: ClientBriefId): string => {
      if (typeof window === 'undefined') return '';
      const url = new URL(window.location.href);
      url.searchParams.set('model', activeModelId);
      url.searchParams.set(
        'profile',
        briefId ? CLIENT_BRIEFS_BY_ID[briefId].referenceProfileId : auditProfileId
      );
      if (briefId) {
        url.searchParams.set('brief', briefId);
      } else {
        url.searchParams.delete('brief');
      }
      url.searchParams.set('lang', language);
      return url.toString();
    },
    [activeModelId, auditProfileId, language]
  );

  const briefCatalogChoices = useMemo<CatalogModelChoice[]>(() => {
    const descMap: Record<BuiltinModelId, { title: string; category: string }> = {
      TERMINAL: t.inspectionBay.modelDescriptions.terminal,
      DRONE: t.inspectionBay.modelDescriptions.drone,
      ARCHVIZ: t.inspectionBay.modelDescriptions.archviz,
      FUSION_CORE: t.inspectionBay.modelDescriptions.fusionCore,
      MICROWAVE: t.inspectionBay.modelDescriptions.microwave,
      GARITA: t.inspectionBay.modelDescriptions.garita,
      ATM: t.inspectionBay.modelDescriptions.atm,
      ROBOT: t.inspectionBay.modelDescriptions.robot,
      FOUNTAIN: t.inspectionBay.modelDescriptions.fountain
    };
    return Object.values(BLENDER_MODELS_REGISTRY).map((meta) => ({
      id: meta.id,
      title: descMap[meta.id]?.title ?? meta.title,
      fileName: meta.fileName,
      category: descMap[meta.id]?.category ?? meta.category
    }));
  }, [t]);

  const handleOpenBriefInReport = (briefId: ClientBriefId) => {
    soundEngine.playClickSound();
    const brief = CLIENT_BRIEFS_BY_ID[briefId];
    const summary = evaluateClientBrief(brief, {
      fileSizeBytes: stats.fileSizeBytes,
      triangles: stats.triangles,
      drawCalls: stats.drawCalls,
      maxTextureResolution: stats.maxTextureResolution,
      gltfErrors: gltfErrorsMetric
    });
    const screenshotDataUrl = captureViewportScreenshot();
    const assetName = uploadedModelName
      ? uploadedModelName
      : BLENDER_MODELS_REGISTRY[activeModelId]?.title ?? null;

    setIsBriefModalOpen(false);
    setActiveReport({
      assetName,
      modelId: activeModelId,
      isUploadedFile: Boolean(uploadedModelName),
      generatedAtIso: new Date().toISOString(),
      profile: brief.budgetProfile,
      dimensionsMeters: stats.dimensionsMeters,
      averageFps: getMeasuredAverageFps(),
      evaluation: summary.evaluation,
      validatorSummary: gltfValidationSummary,
      validatorMessages: validationState.report?.issues.messages ?? [],
      measurements: visibleMeasurements,
      screenshotDataUrl,
      shareUrl: buildShareUrl(briefId),
      briefContext: {
        brief,
        summary
      }
    });
  };

  const handleOpenAuditReport = () => {
    soundEngine.playClickSound();
    const screenshotDataUrl = captureViewportScreenshot();
    const assetName = uploadedModelName
      ? uploadedModelName
      : BLENDER_MODELS_REGISTRY[activeModelId]?.title ?? null;

    setActiveReport({
      assetName,
      modelId: activeModelId,
      isUploadedFile: Boolean(uploadedModelName),
      generatedAtIso: new Date().toISOString(),
      profile: activeAuditProfile,
      dimensionsMeters: stats.dimensionsMeters,
      averageFps: getMeasuredAverageFps(),
      evaluation: auditEvaluation,
      validatorSummary: gltfValidationSummary,
      validatorMessages: validationState.report?.issues.messages ?? [],
      measurements: visibleMeasurements,
      screenshotDataUrl,
      shareUrl: buildShareUrl()
    });
  };

  const getStatusLabel = (status: AuditCriterionStatus | AuditGlobalVerdict): string => {
    switch (status) {
      case 'pass':
        return t.inspectionBay.auditPass;
      case 'warn':
        return t.inspectionBay.auditWarn;
      case 'fail':
        return t.inspectionBay.auditFail;
      default:
        return t.inspectionBay.auditUnknown;
    }
  };

  const getStatusTone = (status: AuditCriterionStatus | AuditGlobalVerdict): StatusChipTone => {
    switch (status) {
      case 'pass':
        return 'pass';
      case 'warn':
        return 'warn';
      case 'fail':
        return 'fail';
      default:
        return 'neutral';
    }
  };

  const getSeverityChipProps = (
    severity: GltfIssueSeverity
  ): { label: string; tone: StatusChipTone } => {
    switch (severity) {
      case 0:
        return { label: t.inspectionBay.validatorSeverityError, tone: 'fail' };
      case 1:
        return { label: t.inspectionBay.validatorSeverityWarning, tone: 'warn' };
      case 2:
        return { label: t.inspectionBay.validatorSeverityInfo, tone: 'info' };
      default:
        return { label: t.inspectionBay.validatorSeverityHint, tone: 'neutral' };
    }
  };

  // File input change
  const onFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleLoadFile(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const isTouchLocked = isCanvasFocused || isViewerExpandedState;
  const activeModelTitle =
    uploadedModelName || BLENDER_MODELS_REGISTRY[activeModelId]?.title || activeModelId;
  const isExplodeReadyBuiltin =
    (activeModelId === 'TERMINAL' || activeModelId === 'ROBOT') && !uploadedModelName;

  const inspectableModels = useMemo(
    () =>
      Object.values(BLENDER_MODELS_REGISTRY).filter(
        (m) => !NON_INSPECTABLE_MODELS.includes(m.id)
      ),
    []
  );

  const handleStepModel = useCallback(
    (delta: -1 | 1) => {
      if (inspectableModels.length === 0) return;
      soundEngine.playClickSound();
      const currentIdx = inspectableModels.findIndex((m) => m.id === activeModelId);
      const safeIdx = currentIdx >= 0 ? currentIdx : 0;
      const nextIdx = (safeIdx + delta + inspectableModels.length) % inspectableModels.length;
      const nextMeta = inspectableModels[nextIdx];
      if (!nextMeta) return;
      prevInitialModelPropRef.current = nextMeta.id;
      setActiveModelId(nextMeta.id);
      setUploadedModelName(null);
      setUploadError(null);
      setAutoRotate(false);
      autoRotateRef.current = false;
      void requestBuiltinModelLoad(nextMeta.id, isWireframeRef.current);
      onModelChange?.(nextMeta.id);
    },
    [inspectableModels, activeModelId, requestBuiltinModelLoad, onModelChange]
  );

  const telemetryBodyContent = (
    <>
      <div className="space-y-1 font-mono-telemetry text-[11px]">
        <div className="flex justify-between items-center text-slate-300">
          <span className="text-slate-400">{t.inspectionBay.vertices}:</span>
          <span className="text-[#99EEFF] font-bold">
            {stats.vertices !== null ? stats.vertices.toLocaleString() : '—'}
          </span>
        </div>
        <div className="flex justify-between items-center text-slate-300">
          <span className="text-slate-400">{t.inspectionBay.triangles} / TRIS:</span>
          <span className="text-[#F57E00] font-bold">
            {stats.triangles !== null ? stats.triangles.toLocaleString() : '—'}
          </span>
        </div>
        <div className="flex justify-between items-center text-slate-300">
          <span className="text-slate-400">{t.inspectionBay.drawCalls}:</span>
          <span className="text-white font-bold">
            {stats.drawCalls !== null ? stats.drawCalls : '—'}
          </span>
        </div>
        <div className="pt-1 border-t border-[#99EEFF]/15 space-y-0.5">
          <div className="flex justify-between items-center text-slate-300 gap-2">
            <span className="text-slate-400">
              {language === 'es' ? 'Dim. (1u = 1 m):' : 'Dim. (1u = 1 m):'}
            </span>
            <span className="text-[#99EEFF] font-bold text-right">
              {stats.dimensionsMeters
                ? `${stats.dimensionsMeters.x.toFixed(2)} × ${stats.dimensionsMeters.y.toFixed(2)} × ${stats.dimensionsMeters.z.toFixed(2)} m`
                : '—'}
            </span>
          </div>
          <div className="text-[9px] text-[#F57E00] font-bold tracking-wider uppercase">
            {language === 'es' ? 'ESCALA VISUAL NORMALIZADA' : 'VISUAL SCALE NORMALIZED'}
          </div>
        </div>
        <div className="flex justify-between items-center text-slate-300 gap-2">
          <span className="text-slate-400 shrink-0">{t.inspectionBay.dracoStatus}:</span>
          <span
            className={`font-semibold text-[10px] text-right truncate ${
              stats.dracoStatus.includes('DRACO v1.5.6') ? 'text-emerald-400' : 'text-slate-300'
            }`}
          >
            {stats.dracoStatus}
          </span>
        </div>
        {isExplodedView && (
          <div className="flex justify-between items-center text-slate-200 pt-1 border-t border-[#F57E00]/40">
            <span className="text-[#F57E00] font-bold">
              {language === 'es' ? 'DESPIECE:' : 'EXPLOSION:'}
            </span>
            <span className="text-[#99EEFF] font-bold">
              {Math.round(explodeFactor * 100)}% ({activeExplodedCount}{' '}
              {language === 'es' ? 'piezas' : 'parts'})
            </span>
          </div>
        )}
      </div>

      {/* Auditoría Khronos 3D Commerce: Selector de Perfil + Tabla PASA/REVISAR/FALLA */}
      <div className="pt-2 border-t border-[#99EEFF]/25 space-y-2">
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <span className="font-heading font-bold text-[10px] tracking-wider text-[#99EEFF] uppercase">
            {t.inspectionBay.auditTitle}
          </span>
          <div className="flex items-center gap-1.5">
            <StatusChip
              size="sm"
              tone={getStatusTone(auditEvaluation.globalVerdict)}
              label={`${t.inspectionBay.auditVerdictLabel} ${getStatusLabel(
                auditEvaluation.globalVerdict
              )}`}
            />
            <button
              type="button"
              onClick={handleOpenAuditReport}
              className="viewer-focus-ring min-h-[44px] sm:min-h-0 inline-flex items-center gap-1 px-3 py-2 sm:px-2 sm:py-0.5 rounded bg-[#F57E00] hover:bg-[#ff9424] text-black font-mono-telemetry text-[11px] sm:text-[10px] font-bold transition-colors duration-150 shadow-sm cursor-pointer"
              title={t.inspectionBay.reportTitle}
            >
              <FileText className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span>{t.inspectionBay.reportBtn}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono-telemetry text-[11px] sm:text-[10px]">
          <label htmlFor="audit-profile-select" className="text-slate-400 shrink-0">
            {t.inspectionBay.auditProfileLabel}
          </label>
          <select
            id="audit-profile-select"
            value={auditProfileId}
            onChange={(e) => {
              if (isAuditProfileId(e.target.value)) {
                handleAuditProfileChange(e.target.value);
              }
            }}
            className="viewer-focus-ring w-full min-h-[44px] sm:min-h-0 bg-[#162937] text-[#99EEFF] border border-[#99EEFF]/40 rounded px-2.5 py-2 sm:px-2 sm:py-1 text-[11px] sm:text-[10px] font-bold transition-colors duration-150 cursor-pointer"
          >
            {AUDIT_PROFILE_LIST.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {language === 'es' ? profile.labelEs : profile.labelEn}
              </option>
            ))}
          </select>
        </div>

        <table className="w-full font-mono-telemetry text-[10px] border-collapse">
          <tbody>
            <tr className="border-b border-[#99EEFF]/10">
              <td className="py-1 text-slate-400">{t.inspectionBay.auditWeight}</td>
              <td className="py-1 text-right text-slate-200 pr-2">
                {formatFileSizeMb(auditEvaluation.criteria.fileSizeBytes.value)} /{' '}
                {(auditEvaluation.criteria.fileSizeBytes.limit / BYTES_PER_MB).toFixed(1)} MB
              </td>
              <td className="py-1 text-right">
                <StatusChip
                  tone={getStatusTone(auditEvaluation.criteria.fileSizeBytes.status)}
                  label={getStatusLabel(auditEvaluation.criteria.fileSizeBytes.status)}
                />
              </td>
            </tr>
            <tr className="border-b border-[#99EEFF]/10">
              <td className="py-1 text-slate-400">
                {language === 'es' ? 'Triángulos' : 'Triangles'}
              </td>
              <td className="py-1 text-right text-slate-200 pr-2">
                {auditEvaluation.criteria.triangles.value !== null
                  ? auditEvaluation.criteria.triangles.value.toLocaleString()
                  : '—'}{' '}
                / {auditEvaluation.criteria.triangles.limit.toLocaleString()}
              </td>
              <td className="py-1 text-right">
                <StatusChip
                  tone={getStatusTone(auditEvaluation.criteria.triangles.status)}
                  label={getStatusLabel(auditEvaluation.criteria.triangles.status)}
                />
              </td>
            </tr>
            <tr className="border-b border-[#99EEFF]/10">
              <td className="py-1 text-slate-400">Draw Calls</td>
              <td className="py-1 text-right text-slate-200 pr-2">
                {auditEvaluation.criteria.drawCalls.value !== null
                  ? auditEvaluation.criteria.drawCalls.value
                  : '—'}{' '}
                / &lt;{auditEvaluation.criteria.drawCalls.target} (
                {auditEvaluation.criteria.drawCalls.limit})
              </td>
              <td className="py-1 text-right">
                <StatusChip
                  tone={getStatusTone(auditEvaluation.criteria.drawCalls.status)}
                  label={getStatusLabel(auditEvaluation.criteria.drawCalls.status)}
                />
              </td>
            </tr>
            <tr className="border-b border-[#99EEFF]/10">
              <td className="py-1 text-slate-400">{t.inspectionBay.auditMaxTex}</td>
              <td className="py-1 text-right text-slate-200 pr-2">
                {auditEvaluation.criteria.maxTextureResolution.value !== null
                  ? `${auditEvaluation.criteria.maxTextureResolution.value} px`
                  : '—'}{' '}
                / {auditEvaluation.criteria.maxTextureResolution.limit} px
              </td>
              <td className="py-1 text-right">
                <StatusChip
                  tone={getStatusTone(auditEvaluation.criteria.maxTextureResolution.status)}
                  label={getStatusLabel(auditEvaluation.criteria.maxTextureResolution.status)}
                />
              </td>
            </tr>
            <tr>
              <td className="py-1 text-slate-400">{t.inspectionBay.auditGltfValidator}</td>
              <td className="py-1 text-right text-slate-200 pr-2">
                {validationState.status === 'not_applicable'
                  ? t.inspectionBay.validatorNotApplicable
                  : auditEvaluation.criteria.gltfErrors.value !== null
                    ? `${auditEvaluation.criteria.gltfErrors.value} / 0 ${t.inspectionBay.validatorErrors}`
                    : t.inspectionBay.validatorPending}
              </td>
              <td className="py-1 text-right">
                <StatusChip
                  tone={getStatusTone(auditEvaluation.criteria.gltfErrors.status)}
                  label={getStatusLabel(auditEvaluation.criteria.gltfErrors.status)}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Chip VALIDADOR KHRONOS + Desplegable de Mensajes */}
      <div className="pt-2 border-t border-[#99EEFF]/25 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <FileCheck2 className="w-3.5 h-3.5 text-[#99EEFF] shrink-0" />
            <span className="font-heading font-bold text-[10px] tracking-wider text-white truncate">
              {t.inspectionBay.validatorTitle}
            </span>
          </div>
          {validationState.status === 'not_applicable' ? (
            <StatusChip tone="neutral" label={t.inspectionBay.validatorNotApplicable} />
          ) : (
            <button
              type="button"
              onClick={handleManualValidate}
              disabled={
                isLoadingModel ||
                validationState.status === 'validating' ||
                !latestAssetBufferRef.current?.buffer
              }
              className="viewer-focus-ring min-h-[44px] sm:min-h-0 px-3 py-2 sm:px-2 sm:py-0.5 rounded bg-[#244156] hover:bg-[#F57E00] hover:text-black text-[#99EEFF] border border-[#99EEFF]/45 hover:border-[#F57E00] font-mono-telemetry text-[11px] sm:text-[10px] font-bold transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {validationState.status === 'validating'
                ? t.inspectionBay.validatorRunning
                : t.inspectionBay.validatorBtn}
            </button>
          )}
        </div>

        {validationState.status === 'ready' && validationState.report && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap">
                <StatusChip
                  tone={validationState.report.issues.numErrors > 0 ? 'fail' : 'pass'}
                  label={`${validationState.report.issues.numErrors} ${t.inspectionBay.validatorErrors}`}
                />
                <StatusChip
                  tone={validationState.report.issues.numWarnings > 0 ? 'warn' : 'neutral'}
                  label={`${validationState.report.issues.numWarnings} ${t.inspectionBay.validatorWarnings}`}
                />
                <StatusChip
                  tone={validationState.report.issues.numInfos > 0 ? 'info' : 'neutral'}
                  label={`${validationState.report.issues.numInfos} ${t.inspectionBay.validatorInfos}`}
                />
              </div>
              <button
                type="button"
                onClick={() => setIsValidatorDropdownOpen((prev) => !prev)}
                className="viewer-focus-ring min-h-[44px] sm:min-h-0 px-2 py-1.5 sm:px-0 sm:py-0 rounded inline-flex items-center gap-1 text-[11px] sm:text-[10px] font-mono-telemetry text-[#99EEFF] hover:text-white transition-colors duration-150 cursor-pointer"
              >
                <span>
                  {isValidatorDropdownOpen
                    ? t.inspectionBay.validatorHideMessages
                    : t.inspectionBay.validatorShowMessages}{' '}
                  ({validationState.report.issues.messages.length})
                </span>
                {isValidatorDropdownOpen ? (
                  <ChevronUp className="w-3 h-3" />
                ) : (
                  <ChevronDown className="w-3 h-3" />
                )}
              </button>
            </div>

            {isValidatorDropdownOpen && (
              <div className="max-h-44 overflow-y-auto rounded bg-[#162937]/90 border border-[#99EEFF]/25 p-2 space-y-1.5 font-mono-telemetry text-[10px]">
                {validationState.report.issues.messages.length === 0 ? (
                  <p className="text-emerald-300">{t.inspectionBay.validatorNoMessages}</p>
                ) : (
                  validationState.report.issues.messages.map((msg, idx) => {
                    const sev = getSeverityChipProps(msg.severity);
                    return (
                      <div
                        key={`${msg.code}-${idx}`}
                        className="p-1.5 rounded bg-[#0e1b24]/85 border border-[#99EEFF]/15 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1.5 flex-wrap">
                          <StatusChip tone={sev.tone} label={sev.label} />
                          <span className="text-[9px] text-slate-300 font-bold truncate">
                            {msg.code}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-200 leading-snug break-words">
                          {msg.message}
                        </p>
                        {(msg.pointer || typeof msg.offset === 'number') && (
                          <p className="text-[9px] text-slate-400 break-all">
                            {msg.pointer ?? `offset:${msg.offset}`}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
                {validationState.report.issues.truncated && (
                  <p className="text-[9px] text-amber-300">
                    {t.inspectionBay.validatorTruncated}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {validationState.status === 'error' && validationState.errorMessage && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <StatusChip tone="fail" label={t.inspectionBay.validatorSeverityError} />
            <span className="text-[10px] font-mono-telemetry text-red-300 break-all">
              {validationState.errorMessage}
            </span>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-[#99EEFF]/20 flex items-center gap-2 text-[10px] text-slate-300">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>
          {language === 'es'
            ? 'RoomEnvironment activo (Cero PBR oscuro)'
            : 'RoomEnvironment active (No dark PBR)'}
        </span>
      </div>
    </>
  );

  const showExpandedChrome = isExpandedControlsVisible || hasOpenBlockingPanel;

  return (
    <ExpandableViewer
      id="inspection-bay"
      onExpandedChange={handleExpandedChange}
      className={`relative w-full flex flex-col overflow-hidden ${
        isTheaterMode
          ? 'bg-[#091218] h-[68dvh] sm:h-[72dvh] lg:h-[78dvh] min-h-[380px] sm:min-h-[420px] lg:min-h-[580px] lg:max-h-[900px] border-y border-[#99EEFF]/35'
          : 'bg-[#162937] h-full min-h-[68vh] min-h-[68dvh] sm:min-h-[380px] lg:min-h-[540px] border border-[#99EEFF]/30 sm:rounded-sm'
      }`}
      expandedClassName="!min-h-dvh-fallback !h-dvh-fallback !max-h-none !border-0 !rounded-none !bg-[#091218]"
    >
      {({ isExpanded, toggleExpand }) => {
        toggleExpandRef.current = toggleExpand;

        return (
          <div
            onPointerMove={() => {
              if (isExpanded) wakeExpandedControls();
            }}
            onKeyDownCapture={() => {
              if (isExpanded) wakeExpandedControls();
            }}
            onFocusCapture={(e) => {
              if (!isExpanded) return;
              const target = e.target as HTMLElement | null;
              const isCanvasSurface = target === mountRef.current;
              setIsControlFocusedWithin(!isCanvasSurface);
              if (!isCanvasSurface) {
                wakeExpandedControls();
              }
            }}
            onBlurCapture={(e) => {
              const wrapper = e.currentTarget;
              const related = e.relatedTarget as HTMLElement | null;
              if (!related || !wrapper.contains(related) || related === mountRef.current) {
                setIsControlFocusedWithin(false);
              }
            }}
            className="relative flex-1 min-h-0 flex flex-col w-full h-full overflow-hidden"
          >
            {/* Hidden shared file input for desktop dock + expanded/mobile More drawer */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".glb,.gltf,.obj,.stl,model/gltf-binary,model/gltf+json,application/octet-stream"
              onChange={onFileInputChange}
              className="hidden"
            />

            {/* Top Inspection Bay Header (NORMAL & TEATRO) */}
            {!isExpanded && (
              <div className="z-20 bg-[#0e1b24]/92 backdrop-blur-md border-b border-[#99EEFF]/25 px-3 sm:px-5 py-2 sm:py-2.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 bg-[#F57E00] clip-tag-chamfer animate-pulse motion-reduce:animate-none shrink-0" />
                  <span className="font-heading font-bold text-white tracking-wider text-xs sm:text-sm truncate">
                    VISOR DE INSPECCIÓN // INSPECTION BAY
                  </span>
                  <span className="text-slate-600 hidden lg:inline">|</span>
                  <span className="text-[#99EEFF] font-mono-telemetry hidden lg:inline text-[11px] truncate">
                    SHOWCASE 3D // VALIDACIÓN PBR &amp; DRACO
                  </span>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap max-w-full min-w-0">
                  {/* Collapsible Telemetry Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClickSound();
                      setIsMorePanelOpen(false);
                      setIsTelemetryOpen((prev) => !prev);
                    }}
                    aria-expanded={isTelemetryOpen}
                    aria-label={
                      isTelemetryOpen
                        ? t.inspectionBay.telemetryToggleHide
                        : t.inspectionBay.telemetryToggleShow
                    }
                    title={
                      isTelemetryOpen
                        ? t.inspectionBay.telemetryToggleHide
                        : t.inspectionBay.telemetryToggleShow
                    }
                    className={`viewer-focus-ring min-h-[44px] sm:min-h-[36px] px-2.5 py-1.5 rounded border font-mono-telemetry text-[11px] font-bold flex items-center gap-1.5 transition-colors duration-150 shrink-0 cursor-pointer ${
                      isTelemetryOpen
                        ? 'bg-[#99EEFF] text-black border-[#99EEFF]'
                        : 'bg-[#162937] hover:bg-[#244156] text-white border-[#99EEFF]/40'
                    }`}
                  >
                    <Cpu className={`w-3.5 h-3.5 shrink-0 ${isTelemetryOpen ? 'text-black' : 'text-[#F57E00]'}`} />
                    <span>{perfStats.fps} FPS</span>
                    <StatusChip
                      size="sm"
                      tone={getStatusTone(auditEvaluation.globalVerdict)}
                      label={getStatusLabel(auditEvaluation.globalVerdict)}
                    />
                  </button>

                  {/* Client Brief Trigger */}
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClickSound();
                      setIsBriefModalOpen(true);
                    }}
                    className="viewer-focus-ring min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#244156] hover:bg-[#F57E00] hover:text-black border border-[#99EEFF]/45 text-[#99EEFF] font-mono-telemetry text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer"
                    title={t.hud.briefTooltip}
                  >
                    <Briefcase className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.inspectionBay.briefBtn}</span>
                  </button>

                  {/* Prev / Active Prop / Next Model Switcher */}
                  <div
                    role="group"
                    aria-label={t.inspectionBay.modelSwitcherLabel}
                    className="flex items-center bg-[#162937]/95 border border-[#99EEFF]/40 rounded overflow-hidden min-w-0 max-w-full shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => handleStepModel(-1)}
                      aria-label={t.inspectionBay.prevModelTooltip}
                      title={t.inspectionBay.prevModelTooltip}
                      className="viewer-focus-ring min-h-[44px] min-w-[40px] sm:min-h-[36px] sm:min-w-[34px] px-1.5 flex items-center justify-center text-[#99EEFF] hover:bg-[#244156] hover:text-white border-r border-[#99EEFF]/25 transition-colors duration-150 cursor-pointer shrink-0"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="px-2.5 py-1 flex items-center gap-1.5 min-w-0 max-w-[140px] sm:max-w-[210px]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F57E00] animate-pulse motion-reduce:animate-none shrink-0" />
                      <span className="font-heading font-bold text-white text-[11px] sm:text-xs truncate">
                        {activeModelTitle}
                      </span>
                      {isExplodeReadyBuiltin && (
                        <span className="hidden md:inline px-1 py-0.2 bg-[#F57E00]/20 border border-[#F57E00]/50 text-[#F57E00] text-[9px] font-mono-telemetry rounded font-bold shrink-0">
                          EXPLODE
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepModel(1)}
                      aria-label={t.inspectionBay.nextModelTooltip}
                      title={t.inspectionBay.nextModelTooltip}
                      className="viewer-focus-ring min-h-[44px] min-w-[40px] sm:min-h-[36px] sm:min-w-[34px] px-1.5 flex items-center justify-center text-[#99EEFF] hover:bg-[#244156] hover:text-white border-l border-[#99EEFF]/25 transition-colors duration-150 cursor-pointer shrink-0"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* < 640px Quick Horizontal Scrollable Model Selector (NORMAL only) */}
            {!isExpanded && (
              <div
                aria-label={
                  language === 'es' ? 'Selector rápido de modelos 3D' : 'Quick 3D model selector'
                }
                className="sm:hidden z-20 w-full bg-[#0b1720]/95 border-b border-[#99EEFF]/20 px-3 py-1.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x shrink-0"
              >
                {inspectableModels.map((meta) => {
                  const isSelected = !uploadedModelName && activeModelId === meta.id;
                  return (
                    <button
                      key={meta.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClickSound();
                        handleModelSelect(meta.id);
                      }}
                      className={`viewer-focus-ring min-h-[44px] px-3 py-2 rounded text-[11px] font-mono-telemetry font-bold whitespace-nowrap shrink-0 border transition-colors duration-150 cursor-pointer ${
                        isSelected
                          ? 'bg-[#F57E00] text-black border-[#F57E00] shadow-[0_0_10px_rgba(245,126,0,0.45)]'
                          : 'bg-[#162937] text-slate-200 border-[#99EEFF]/30 active:border-[#99EEFF]'
                      }`}
                    >
                      {meta.title}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Main 3D Canvas Viewport */}
            <div
              ref={mountRef}
              tabIndex={0}
              aria-label={
                language === 'es'
                  ? 'Visor 3D interactivo. Doble toque o doble clic para expandir.'
                  : 'Interactive 3D viewport. Double-tap or double-click to expand.'
              }
              onFocus={(e) => {
                if (e.currentTarget.matches(':focus-visible')) {
                  setIsCanvasFocused(true);
                }
              }}
              onBlur={(e) => {
                const nextFocused = e.relatedTarget as Node | null;
                if (nextFocused && e.currentTarget.contains(nextFocused)) {
                  return;
                }
                setIsCanvasFocused(false);
              }}
              onPointerDown={(e) => {
                const targetEl = e.target as HTMLElement | null;
                if (targetEl && targetEl.closest('[data-canvas-ui="true"]')) {
                  return;
                }
                if (isExpanded) {
                  wakeExpandedControls();
                  focusCanvas();
                  return;
                }
                if (e.pointerType === 'touch' || isCoarsePointer) {
                  return;
                }
                focusCanvas();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleLoadFile(file);
              }}
              className={`relative flex-1 w-full h-full select-none outline-none ${
                isExpanded || isTheaterMode
                  ? 'min-h-0'
                  : 'min-h-[48vh] min-h-[48dvh] sm:min-h-[260px] lg:min-h-[460px]'
              } ${isTouchLocked ? 'touch-none overscroll-none' : 'touch-pan-y'} ${
                isCanvasFocused && !isExpanded ? 'ring-2 ring-inset ring-[#99EEFF]/45' : ''
              } ${isMeasureMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
            >
              {/* Projected HTML Measurement Labels (Updated via DOM refs, zero setState per frame) */}
              <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
                {visibleMeasurements.map((m) => (
                  <div
                    key={m.id}
                    ref={(el) => {
                      if (el) {
                        measureLabelRefs.current.set(m.id, el);
                      } else {
                        measureLabelRefs.current.delete(m.id);
                      }
                    }}
                    style={{ display: 'none', left: 0, top: 0 }}
                    className="absolute items-center gap-1.5 px-2 py-0.5 rounded bg-[#0e1b24]/92 border border-[#99EEFF]/80 text-[#99EEFF] font-mono-telemetry text-[11px] font-bold shadow-[0_0_12px_rgba(14,27,36,0.9)] whitespace-nowrap"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F57E00] shrink-0" />
                    <span>{formatDistanceMeters(m.distanceMeters)}</span>
                  </div>
                ))}
                {pendingMeasurePoint && (
                  <div
                    ref={pendingLabelRef}
                    style={{ display: 'none', left: 0, top: 0 }}
                    className="absolute items-center gap-1 px-2 py-0.5 rounded bg-[#F57E00] text-black font-mono-telemetry text-[10px] font-bold shadow-lg whitespace-nowrap"
                  >
                    <span>P1</span>
                  </div>
                )}
              </div>

              {/* Dismissible Touch Hint Pill (Touch-only, NORMAL & TEATRO, before orbit lock) */}
              {!isExpanded &&
                isCoarsePointer &&
                (hasRequestedModel || Boolean(uploadedModelName)) &&
                !pendingHeavyConfirm &&
                !isTouchHintDismissed &&
                !isCanvasFocused &&
                !isMeasureMode &&
                !isContextRecovering &&
                !lowDowngradeNoticeVisible &&
                !uploadError && (
                  <div
                    data-canvas-ui="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    role="note"
                    className="viewer-motion absolute top-3 left-1/2 -translate-x-1/2 z-20 w-max max-w-[calc(100%-1.5rem)] pointer-events-auto"
                  >
                    <div className="flex items-center gap-1.5 pl-3 pr-1 py-0.5 rounded-full bg-[#0e1b24]/90 backdrop-blur-md border border-[#99EEFF]/35 text-[10px] sm:text-[11px] leading-tight font-mono-telemetry text-slate-200 shadow-lg">
                      <span>{t.inspectionBay.touchOrbitHint}</span>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClickSound();
                          handleDismissTouchHint();
                        }}
                        aria-label={t.inspectionBay.touchOrbitHintDismiss}
                        title={t.inspectionBay.touchOrbitHintDismiss}
                        className="viewer-focus-ring min-h-[44px] min-w-[44px] -my-1 rounded-full hover:bg-[#244156] text-slate-300 hover:text-white flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

              {/* Touch Focus Lock / Scroll Unlock Pill (NORMAL & TEATRO only) */}
              {!isExpanded &&
                isCoarsePointer &&
                (hasRequestedModel || Boolean(uploadedModelName)) &&
                !pendingHeavyConfirm && (
                  <div
                    data-canvas-ui="true"
                    className="absolute bottom-3 left-3 right-16 sm:right-auto z-20 flex justify-start pointer-events-none"
                  >
                    {isCanvasFocused ? (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          soundEngine.playClickSound();
                          blurCanvas();
                        }}
                        className="viewer-focus-ring pointer-events-auto min-h-[44px] px-3.5 py-2 rounded-full bg-[#0e1b24]/92 backdrop-blur-md border border-[#99EEFF]/60 text-[#99EEFF] font-mono-telemetry text-[11px] font-bold shadow-lg flex items-center gap-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5 text-[#F57E00]" />
                        <span>
                          {language === 'es' ? 'DESBLOQUEAR SCROLL' : 'UNLOCK SCROLL'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => {
                          soundEngine.playClickSound();
                          focusCanvas();
                        }}
                        className="viewer-focus-ring pointer-events-auto min-h-[44px] px-3.5 py-2 rounded-full bg-[#0e1b24]/85 backdrop-blur-md border border-[#99EEFF]/35 text-slate-200 font-mono-telemetry text-[11px] font-bold shadow-lg flex items-center gap-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5 text-[#99EEFF]" />
                        <span>
                          {language === 'es' ? 'ACTIVAR ÓRBITA 3D' : 'LOCK 3D ORBIT'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

              {/* Bottom-Right Mode Controls in NORMAL / TEATRO: [TEATRO (desktop-only)] + [EXPANDIR] */}
              {!isExpanded && (
                <div
                  data-canvas-ui="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute bottom-3 right-3 z-20 flex items-center gap-2 pointer-events-auto"
                >
                  {onToggleTheaterMode && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClickSound();
                        onToggleTheaterMode();
                      }}
                      aria-pressed={isTheaterMode}
                      aria-label={
                        isTheaterMode
                          ? t.inspectionBay.theaterExitTooltip
                          : t.inspectionBay.theaterEnterTooltip
                      }
                      title={
                        isTheaterMode
                          ? t.inspectionBay.theaterExitTooltip
                          : t.inspectionBay.theaterEnterTooltip
                      }
                      className={`viewer-focus-ring hidden lg:inline-flex min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg border font-mono-telemetry text-[11px] font-bold items-center justify-center gap-1.5 shadow-xl backdrop-blur-md transition-colors duration-150 cursor-pointer ${
                        isTheaterMode
                          ? 'bg-[#F57E00] text-black border-[#F57E00] hover:bg-[#ff9424]'
                          : 'bg-[#0e1b24]/92 text-[#99EEFF] border-[#99EEFF]/45 hover:bg-[#162937] hover:border-[#99EEFF]'
                      }`}
                    >
                      <RectangleHorizontal className="w-4 h-4 shrink-0" />
                      <span>
                        {isTheaterMode
                          ? t.inspectionBay.theaterExitBtn
                          : t.inspectionBay.theaterBtn}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClickSound();
                      toggleExpand();
                    }}
                    aria-pressed={false}
                    aria-label={t.inspectionBay.expandTooltip}
                    title={t.inspectionBay.expandTooltip}
                    className="viewer-focus-ring min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg border font-mono-telemetry text-[11px] font-bold flex items-center justify-center gap-1.5 shadow-xl backdrop-blur-md transition-colors duration-150 cursor-pointer bg-[#0e1b24]/92 text-[#99EEFF] border-[#99EEFF]/45 hover:bg-[#162937] hover:border-[#99EEFF]"
                  >
                    <Maximize2 className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">{t.inspectionBay.expandBtn}</span>
                  </button>
                </div>
              )}

              {/* YouTube-Style Auto-Hide Expanded HUD (Top Strip + Compact Bottom Toolbar) */}
              {isExpanded && (
                <ExpandedHudChrome
                  visible={showExpandedChrome}
                  activeModelTitle={activeModelTitle}
                  fps={perfStats.fps}
                  isTelemetryOpen={isTelemetryOpen}
                  onToggleTelemetry={() => {
                    soundEngine.playClickSound();
                    setIsExpandedQualityOpen(false);
                    setIsMorePanelOpen(false);
                    setIsTelemetryOpen((prev) => !prev);
                  }}
                  isMuted={isMuted}
                  onToggleMute={onToggleMute}
                  qualityMode={qualityMode}
                  qualityTier={qualityTier}
                  isQualityOpen={isExpandedQualityOpen}
                  onToggleQualityMenu={() => {
                    soundEngine.playClickSound();
                    setIsMorePanelOpen(false);
                    setIsExpandedQualityOpen((prev) => !prev);
                  }}
                  onSelectAutoQuality={() => {
                    soundEngine.playClickSound();
                    enableAutoMode();
                    setIsExpandedQualityOpen(false);
                  }}
                  onSelectManualQuality={(opt) => {
                    soundEngine.playClickSound();
                    selectManualTier(opt);
                    setIsExpandedQualityOpen(false);
                  }}
                  onOpenBrief={() => {
                    soundEngine.playClickSound();
                    setIsBriefModalOpen(true);
                  }}
                  onStepModel={handleStepModel}
                  isWireframe={isWireframe}
                  onToggleWireframe={handleToggleWireframe}
                  activeExplodedCount={activeExplodedCount}
                  isExplodedView={isExplodedView}
                  onToggleExplodedView={() => {
                    if (activeExplodedCount < 2) {
                      setIsMorePanelOpen(true);
                      return;
                    }
                    handleToggleExplodedView();
                  }}
                  explodeFactor={explodeFactor}
                  onExplodeFactorChange={handleExplodeSliderChange}
                  autoExplode={autoExplode}
                  onToggleAutoExplode={handleToggleAutoExplode}
                  showGuideLines={showGuideLines}
                  onToggleGuideLines={() => setShowGuideLines(!showGuideLines)}
                  activeModelId={activeModelId}
                  isDecomposedStructure={isDecomposedStructure}
                  onToggleDecomposedStructure={() => {
                    if (activeModelId === 'FUSION_CORE') {
                      handleToggleApartmentDecomposed(!isDecomposedStructure);
                    } else {
                      handleTogglePhoneDecomposed(!isDecomposedStructure);
                    }
                  }}
                  isMeasureMode={isMeasureMode}
                  onToggleMeasureMode={() => {
                    soundEngine.playClickSound();
                    const next = !isMeasureMode;
                    isMeasureModeRef.current = next;
                    setIsMeasureMode(next);
                    if (!next) {
                      pendingPointRef.current = null;
                      setPendingMeasurePoint(null);
                    }
                  }}
                  isMoreOpen={isMorePanelOpen}
                  onToggleMore={() => {
                    soundEngine.playClickSound();
                    setIsTelemetryOpen(false);
                    setIsExpandedQualityOpen(false);
                    setIsMorePanelOpen((prev) => !prev);
                  }}
                  hasMoreBadge={autoRotate || visibleMeasurements.length > 0}
                  onCollapse={() => {
                    soundEngine.playClickSound();
                    toggleExpand();
                  }}
                  onPointerInsideChange={setIsPointerInsideControls}
                  showRotateHint={
                    isExpanded &&
                    isPortraitViewport &&
                    (isCoarsePointer || isCompactViewport) &&
                    !isRotateHintDismissed &&
                    !isMeasureMode &&
                    !isTelemetryOpen &&
                    !isMorePanelOpen &&
                    !isExpandedQualityOpen &&
                    !isBriefModalOpen &&
                    !activeReport &&
                    !pendingHeavyConfirm
                  }
                  onDismissRotateHint={handleDismissRotateHint}
                />
              )}

              {/* Active Measure Tool Tactical Hint */}
              {isMeasureMode && (
                <div
                  data-canvas-ui="true"
                  className={`absolute left-3 right-3 sm:left-4 sm:right-auto sm:max-w-md z-20 px-3 py-1.5 rounded bg-[#0e1b24]/92 backdrop-blur-md border border-[#F57E00]/60 text-[11px] font-mono-telemetry text-slate-200 flex items-center justify-between gap-2 shadow-lg pointer-events-auto ${
                    isContextRecovering || lowDowngradeNoticeVisible
                      ? isExpanded
                        ? 'top-[max(7.25rem,calc(env(safe-area-inset-top)+7rem))]'
                        : 'top-14'
                      : isExpanded
                        ? 'top-[max(4rem,calc(env(safe-area-inset-top)+3.75rem))]'
                        : 'top-3'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Ruler className="w-3.5 h-3.5 text-[#F57E00] shrink-0" />
                    <span className="truncate">
                      {pendingMeasurePoint
                        ? t.inspectionBay.measureHintP2
                        : t.inspectionBay.measureHintP1}
                    </span>
                  </div>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      soundEngine.playClickSound();
                      if (pendingPointRef.current) {
                        pendingPointRef.current = null;
                        setPendingMeasurePoint(null);
                      } else {
                        isMeasureModeRef.current = false;
                        setIsMeasureMode(false);
                      }
                    }}
                    className="viewer-focus-ring min-h-[36px] sm:min-h-0 px-2 py-1 rounded bg-[#244156] text-[#99EEFF] border border-[#99EEFF]/40 text-[10px] font-bold shrink-0 transition-colors duration-150 cursor-pointer"
                  >
                    {pendingMeasurePoint
                      ? language === 'es'
                        ? 'Cancelar P1'
                        : 'Cancel P1'
                      : language === 'es'
                        ? 'Salir'
                        : 'Exit'}
                  </button>
                </div>
              )}

              {/* Drag & Drop Overlay */}
              {isDragging && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#162937]/90 backdrop-blur-md border-2 border-dashed border-[#F57E00] pointer-events-none p-4 text-center">
                  <Upload className="w-12 h-12 text-[#F57E00] animate-bounce motion-reduce:animate-none mb-3" />
                  <p className="text-base font-heading font-bold text-white">
                    SOLTAR ASSET 3D PARA INSPECCIÓN
                  </p>
                  <p className="text-xs text-[#99EEFF] font-mono-telemetry mt-1">
                    Decodificación DRACO v1.5.6 vía Google CDN · PBR RoomEnvironment
                  </p>
                </div>
              )}

              {/* Discrete Top Pill: WebGL Context Recovery / Auto-LOW Profile Stability Notice */}
              {(isContextRecovering || lowDowngradeNoticeVisible) && (
                <div
                  data-canvas-ui="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute left-1/2 -translate-x-1/2 z-30 w-max max-w-[calc(100%-1.5rem)] pointer-events-auto ${
                    isExpanded
                      ? 'top-[max(4rem,calc(env(safe-area-inset-top)+3.75rem))]'
                      : 'top-3'
                  }`}
                >
                  {isContextRecovering ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="viewer-motion flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-full bg-[#0e1b24]/92 backdrop-blur-md border border-[#F57E00]/65 text-slate-100 text-[11px] font-mono-telemetry shadow-lg"
                    >
                      <Activity className="w-3.5 h-3.5 text-[#F57E00] animate-pulse motion-reduce:animate-none shrink-0" />
                      <span className="font-bold text-[#F57E00]">
                        {t.inspectionBay.contextRecovering}
                      </span>
                      {isContextSlowRecovery && (
                        <button
                          type="button"
                          onClick={() => window.location.reload()}
                          className="viewer-focus-ring min-h-[36px] px-2.5 py-1 rounded-full bg-[#F57E00] hover:bg-[#ff9424] text-black font-heading font-bold text-[10px] transition-colors duration-150 cursor-pointer shrink-0"
                        >
                          {t.inspectionBay.contextRestartBtn}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div
                      role="status"
                      aria-live="polite"
                      className="viewer-motion flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0e1b24]/92 backdrop-blur-md border border-[#99EEFF]/50 text-slate-100 text-[11px] font-mono-telemetry shadow-lg"
                    >
                      <AlertCircle className="w-3.5 h-3.5 text-[#F57E00] shrink-0" />
                      <div className="min-w-0 leading-tight">
                        <span className="font-bold text-[#99EEFF]">
                          {t.inspectionBay.contextLowDowngradeTitle}
                        </span>
                        <span className="hidden sm:inline text-slate-300">
                          {' '}
                          · {t.inspectionBay.contextLowDowngradeDesc}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClickSound();
                          dismissLowDowngradeNotice();
                        }}
                        aria-label={t.inspectionBay.dismissNoticeLabel}
                        title={t.inspectionBay.dismissNoticeLabel}
                        className="viewer-focus-ring min-h-[36px] min-w-[36px] -mr-1 rounded-full hover:bg-[#244156] text-slate-300 hover:text-white flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Hard WebGL Initialization Failure Fallback */}
              {webglError && (
                <div
                  data-canvas-ui="true"
                  className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#162937]/95 p-6 text-center"
                >
                  <div className="p-5 bg-[#244156]/90 border border-[#F57E00]/60 rounded-xl max-w-md space-y-3 shadow-2xl">
                    <div className="flex items-center justify-center gap-2 text-[#F57E00]">
                      <Activity className="w-5 h-5 animate-pulse motion-reduce:animate-none" />
                      <span className="font-heading font-bold text-sm tracking-wide">
                        {language === 'es'
                          ? 'AVISO: CONTEXTO GRÁFICO WEBGL'
                          : 'NOTICE: WEBGL GRAPHICS CONTEXT'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 font-mono-telemetry leading-relaxed">
                      {language === 'es'
                        ? 'No se pudo inicializar el acelerador gráfico WebGL en este dispositivo.'
                        : 'Could not initialize WebGL hardware graphics on this device.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => window.location.reload()}
                      className="viewer-focus-ring min-h-[44px] px-4 py-2 bg-[#F57E00] hover:bg-[#ff8f1c] text-black font-heading font-bold text-xs rounded transition-all duration-150 shadow-lg cursor-pointer"
                    >
                      {language === 'es' ? 'REINICIAR VISOR 3D' : 'RESTART 3D VIEWER'}
                    </button>
                  </div>
                </div>
              )}

              {/* Pre-Load On-Demand Card (0 .glb bytes downloaded until user requests) */}
              {!hasRequestedModel &&
                !isLoadingModel &&
                !pendingHeavyConfirm &&
                !uploadedModelName &&
                !webglError && (
                  <div
                    data-canvas-ui="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute inset-0 z-20 flex items-center justify-center p-4 pointer-events-none"
                  >
                    <div className="pointer-events-auto w-full max-w-sm p-5 bg-[#0e1b24]/95 backdrop-blur-md border border-[#99EEFF]/45 clip-chamfer-45 shadow-[0_0_35px_rgba(9,18,24,0.85)] space-y-3 text-center">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#244156] border border-[#99EEFF]/30 text-[10px] font-mono-telemetry text-[#99EEFF] font-bold">
                        <Box className="w-3.5 h-3.5 text-[#F57E00]" />
                        <span>{t.inspectionBay.preloadZeroBytes}</span>
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-heading font-bold text-white text-base">
                          {activeModelTitle}
                        </h3>
                        <p className="text-[11px] font-mono-telemetry text-slate-300">
                          {BLENDER_MODELS_REGISTRY[activeModelId]?.fileName} ·{' '}
                          <span className="text-[#F57E00] font-bold">
                            {formatFileSizeMb(
                              BLENDER_MODELS_REGISTRY[activeModelId]?.fileSizeBytes ?? null
                            )}
                          </span>
                        </p>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed font-sans">
                        {t.inspectionBay.preloadHint}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClickSound();
                          void requestBuiltinModelLoad(activeModelId, isWireframe);
                        }}
                        className="viewer-focus-ring w-full min-h-[44px] px-4 py-2.5 bg-[#99EEFF] hover:bg-white text-black font-heading font-bold text-xs rounded flex items-center justify-center gap-2 transition-colors duration-150 shadow-[0_0_18px_rgba(153,238,255,0.45)] cursor-pointer"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span>{t.inspectionBay.preloadLoadBtn}</span>
                      </button>
                    </div>
                  </div>
                )}

              {/* > 3 MB Mobile Confirmation Card before fetch() */}
              {pendingHeavyConfirm && (
                <div
                  data-canvas-ui="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-modal="true"
                  aria-label={pendingHeavyConfirm.title}
                  className="absolute inset-0 z-30 flex items-center justify-center bg-[#091218]/75 backdrop-blur-sm p-4 pointer-events-auto"
                >
                  <div className="w-full max-w-sm p-5 bg-[#0e1b24]/98 border-2 border-[#F57E00]/75 clip-chamfer-45 shadow-[0_0_40px_rgba(0,0,0,0.9)] space-y-3.5 text-center">
                    <div className="flex items-center justify-center gap-2 text-[#F57E00] font-mono-telemetry text-xs font-bold">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{pendingHeavyConfirm.title}</span>
                    </div>
                    <p className="text-sm font-heading font-bold text-white leading-snug">
                      {t.inspectionBay.heavyConfirmPrefix}{' '}
                      <span className="text-[#F57E00]">
                        {formatFileSizeMb(pendingHeavyConfirm.sizeBytes)}
                      </span>
                      . {t.inspectionBay.heavyConfirmSuffix}
                    </p>
                    <p className="text-[11px] font-mono-telemetry text-slate-300 leading-relaxed">
                      {pendingHeavyConfirm.fileName} · {t.inspectionBay.heavyConfirmQuestion}
                    </p>
                    <div className="flex items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={handleCancelHeavyModel}
                        className="viewer-focus-ring flex-1 min-h-[44px] px-3 py-2 rounded bg-[#244156] hover:bg-[#2d516b] text-slate-200 border border-[#99EEFF]/35 font-mono-telemetry text-xs font-bold cursor-pointer transition-colors duration-150"
                      >
                        {t.inspectionBay.heavyCancelBtn}
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmHeavyModel}
                        className="viewer-focus-ring flex-1 min-h-[44px] px-3 py-2 rounded bg-[#F57E00] hover:bg-[#ff9424] text-black font-heading font-bold text-xs cursor-pointer transition-colors duration-150 shadow-lg"
                      >
                        {t.inspectionBay.heavyLoadBtn}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Loading Overlay */}
              {isLoadingModel && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#162937]/85 backdrop-blur-sm pointer-events-none p-4 text-center">
                  <Activity className="w-10 h-10 text-[#F57E00] animate-spin motion-reduce:animate-none mb-3" />
                  <p className="text-sm font-heading font-bold text-white tracking-wide">
                    DECODIFICANDO Y NORMALIZANDO ASSET 3D...
                  </p>
                  <p className="text-xs text-[#99EEFF] font-mono-telemetry mt-1">
                    Invocando DRACOLoader oficial Google CDN &amp; RoomEnvironment
                  </p>
                </div>
              )}

              {/* Upload Error Alert */}
              {uploadError && (
                <div
                  data-canvas-ui="true"
                  className={`absolute left-3 right-3 sm:left-4 sm:right-auto z-30 sm:max-w-sm bg-red-950/90 border border-red-500/50 p-3 rounded-lg text-xs text-red-200 flex items-start gap-2 shadow-2xl pointer-events-auto ${
                    isExpanded
                      ? 'top-[max(4rem,calc(env(safe-area-inset-top)+3.75rem))]'
                      : 'top-3'
                  }`}
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <span className="font-bold block">
                      {language === 'es' ? 'Error de Carga' : 'Upload Error'}
                    </span>
                    <span className="text-[11px] leading-tight break-words">{uploadError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadError(null)}
                    aria-label={language === 'es' ? 'Cerrar aviso' : 'Close notice'}
                    className="viewer-focus-ring min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center text-red-400 hover:text-white transition-colors duration-150 cursor-pointer"
                  >
                    <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* < 640px Bottom Tactical Icon Bar (NORMAL only) */}
            {!isExpanded && (
              <div
                aria-label={language === 'es' ? 'Herramientas del visor 3D' : '3D Viewer Tools'}
                className="flex sm:hidden z-20 bg-[#0e1b24]/95 border-t border-[#99EEFF]/25 px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] items-center justify-around gap-1 text-[9px] font-mono-telemetry font-bold"
              >
                <button
                  type="button"
                  onClick={handleToggleWireframe}
                  aria-pressed={isWireframe}
                  className={`viewer-focus-ring min-h-[44px] min-w-[44px] flex-1 max-w-[68px] px-1 py-1.5 rounded border flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer ${
                    isWireframe
                      ? 'bg-[#F57E00] text-black border-[#F57E00]'
                      : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30'
                  }`}
                >
                  <Layers className="w-4 h-4 shrink-0" />
                  <span className="truncate max-w-full">WIRE</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClickSound();
                    const next = !autoRotate;
                    setAutoRotate(next);
                    autoRotateRef.current = next;
                  }}
                  aria-pressed={autoRotate}
                  className={`viewer-focus-ring min-h-[44px] min-w-[44px] flex-1 max-w-[68px] px-1 py-1.5 rounded border flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer ${
                    autoRotate
                      ? 'bg-[#99EEFF] text-black border-[#99EEFF]'
                      : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30'
                  }`}
                >
                  <RotateCw
                    className={`w-4 h-4 shrink-0 ${autoRotate ? 'animate-spin motion-reduce:animate-none' : ''}`}
                    style={autoRotate ? { animationDuration: '4s' } : undefined}
                  />
                  <span className="truncate max-w-full">360°</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetCamera}
                  className="viewer-focus-ring min-h-[44px] min-w-[44px] flex-1 max-w-[68px] px-1 py-1.5 rounded border bg-[#244156] text-slate-200 border-[#99EEFF]/30 flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-[#99EEFF] shrink-0" />
                  <span className="truncate max-w-full">
                    {language === 'es' ? 'CENTRAR' : 'RESET'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClickSound();
                    const next = !isMeasureMode;
                    isMeasureModeRef.current = next;
                    setIsMeasureMode(next);
                    if (!next) {
                      pendingPointRef.current = null;
                      setPendingMeasurePoint(null);
                    }
                  }}
                  aria-pressed={isMeasureMode}
                  className={`viewer-focus-ring min-h-[44px] min-w-[44px] flex-1 max-w-[68px] px-1 py-1.5 rounded border flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer ${
                    isMeasureMode
                      ? 'bg-[#F57E00] text-black border-[#F57E00]'
                      : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30'
                  }`}
                >
                  <Ruler className="w-4 h-4 shrink-0" />
                  <span className="truncate max-w-full">{t.inspectionBay.measureTool}</span>
                </button>

                {pendingMeasurePoint ? (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClickSound();
                      pendingPointRef.current = null;
                      setPendingMeasurePoint(null);
                    }}
                    className="viewer-focus-ring min-h-[44px] min-w-[44px] flex-1 max-w-[68px] px-1 py-1.5 rounded border bg-red-950/80 text-red-200 border-red-400/60 flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer"
                  >
                    <X className="w-4 h-4 text-red-300 shrink-0" />
                    <span className="truncate max-w-full">
                      {language === 'es' ? 'P1' : 'CNCL'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (activeExplodedCount < 2) {
                        setIsMorePanelOpen(true);
                        return;
                      }
                      handleToggleExplodedView();
                    }}
                    aria-disabled={activeExplodedCount < 2}
                    aria-pressed={isExplodedView}
                    className={`viewer-focus-ring min-h-[44px] min-w-[44px] flex-1 max-w-[68px] px-1 py-1.5 rounded border flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer ${
                      activeExplodedCount < 2
                        ? 'bg-[#244156]/45 text-slate-500 border-slate-600/40'
                        : isExplodedView
                          ? 'bg-[#F57E00] text-black border-[#F57E00]'
                          : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30'
                    }`}
                  >
                    <Split className="w-4 h-4 shrink-0" />
                    <span className="truncate max-w-full">
                      {language === 'es' ? 'DESPIECE' : 'EXPLD'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClickSound();
                    setIsTelemetryOpen(false);
                    setIsMorePanelOpen(true);
                  }}
                  aria-expanded={isMorePanelOpen}
                  className={`viewer-focus-ring relative min-h-[44px] min-w-[44px] flex-1 max-w-[68px] px-1 py-1.5 rounded border flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer ${
                    isMorePanelOpen
                      ? 'bg-[#99EEFF] text-black border-[#99EEFF]'
                      : 'bg-[#162937] text-[#99EEFF] border-[#99EEFF]/45'
                  }`}
                >
                  <Sliders className="w-4 h-4 shrink-0" />
                  <span className="truncate max-w-full">
                    {language === 'es' ? 'MÁS' : 'MORE'}
                  </span>
                  {(isExplodedView || visibleMeasurements.length > 0) && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#F57E00]" />
                  )}
                </button>
              </div>
            )}

            {/* >= 640px Bottom Inspection Bay Tactical Dock (NORMAL & TEATRO only) */}
            {!isExpanded && (
              <div className="hidden sm:flex z-20 bg-[#0e1b24]/95 border-t border-[#99EEFF]/25 px-4 sm:px-6 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={handleToggleWireframe}
                    aria-pressed={isWireframe}
                    className={`viewer-focus-ring min-h-[44px] px-3 py-2 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all duration-150 cursor-pointer ${
                      isWireframe
                        ? 'bg-[#F57E00] text-black border-[#F57E00] shadow-[0_0_15px_rgba(245,126,0,0.5)]'
                        : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30 hover:border-[#99EEFF]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>WIREFRAME [{isWireframe ? 'ON' : 'OFF'}]</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClickSound();
                      const next = !autoRotate;
                      setAutoRotate(next);
                      autoRotateRef.current = next;
                    }}
                    aria-pressed={autoRotate}
                    className={`viewer-focus-ring min-h-[44px] px-3 py-2 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all duration-150 cursor-pointer ${
                      autoRotate
                        ? 'bg-[#99EEFF] text-black border-[#99EEFF] shadow-[0_0_12px_rgba(153,238,255,0.5)]'
                        : 'bg-[#244156] text-slate-300 border-[#99EEFF]/30 hover:border-[#99EEFF] hover:text-white'
                    }`}
                    title={
                      language === 'es'
                        ? 'Activar o pausar animación de rotación en 360 grados'
                        : 'Toggle 360° turntable asset rotation animation'
                    }
                  >
                    <RotateCw
                      className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin motion-reduce:animate-none' : ''}`}
                      style={autoRotate ? { animationDuration: '4s' } : undefined}
                    />
                    <span>
                      {language === 'es' ? 'ROTACIÓN 360°' : '360° ROTATION'} [
                      {autoRotate ? 'ON' : 'OFF'}]
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetCamera}
                    className="viewer-focus-ring min-h-[44px] px-3 py-2 rounded bg-[#244156] hover:bg-[#2e526d] text-slate-200 border border-[#99EEFF]/30 flex items-center gap-1.5 font-mono-telemetry transition-colors duration-150 cursor-pointer"
                    title={language === 'es' ? 'Centrar perspectiva' : 'Reset perspective'}
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#99EEFF]" />
                    <span>{language === 'es' ? 'CENTRAR' : 'RESET'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClickSound();
                      const next = !isMeasureMode;
                      isMeasureModeRef.current = next;
                      setIsMeasureMode(next);
                      if (!next) {
                        pendingPointRef.current = null;
                        setPendingMeasurePoint(null);
                      }
                    }}
                    aria-pressed={isMeasureMode}
                    className={`viewer-focus-ring min-h-[44px] px-3 py-2 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all duration-150 cursor-pointer ${
                      isMeasureMode
                        ? 'bg-[#F57E00] text-black border-[#F57E00] shadow-[0_0_15px_rgba(245,126,0,0.5)]'
                        : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30 hover:border-[#99EEFF]'
                    }`}
                    title={
                      language === 'es'
                        ? 'Medir distancias reales sobre el modelo 3D (Esc cancela)'
                        : 'Measure real distances on the 3D model (Esc cancels)'
                    }
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>
                      {t.inspectionBay.measureTool} [{isMeasureMode ? 'ON' : 'OFF'}]
                    </span>
                  </button>

                  {pendingMeasurePoint && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClickSound();
                        pendingPointRef.current = null;
                        setPendingMeasurePoint(null);
                      }}
                      className="viewer-focus-ring min-h-[44px] px-3 py-2 rounded bg-amber-950/80 hover:bg-amber-900/80 text-amber-200 border border-[#F57E00]/60 flex items-center gap-1.5 font-mono-telemetry font-bold transition-colors duration-150 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5 text-[#F57E00]" />
                      <span>{language === 'es' ? 'CANCELAR P1 [ESC]' : 'CANCEL P1 [ESC]'}</span>
                    </button>
                  )}

                  {(visibleMeasurements.length > 0 || pendingMeasurePoint) && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playClickSound();
                        pendingPointRef.current = null;
                        setPendingMeasurePoint(null);
                        clearMeasurements(activeModelKey);
                      }}
                      className="viewer-focus-ring min-h-[44px] px-3 py-2 rounded bg-red-950/70 hover:bg-red-900/80 text-red-200 border border-red-400/50 flex items-center gap-1.5 font-mono-telemetry font-bold transition-colors duration-150 cursor-pointer"
                      title={
                        language === 'es'
                          ? 'Borrar todas las mediciones del modelo actual'
                          : 'Clear all measurements for current model'
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-400" />
                      <span>
                        {t.inspectionBay.measureClear}
                        {visibleMeasurements.length > 0 ? ` [${visibleMeasurements.length}]` : ''}
                      </span>
                    </button>
                  )}

                  <div className="min-h-[44px] flex items-center gap-2 text-slate-300 font-mono-telemetry text-[11px] bg-[#244156]/60 px-2.5 py-1.5 rounded border border-[#99EEFF]/20">
                    <Sun className="w-3.5 h-3.5 text-[#F57E00]" />
                    <span>EXP:</span>
                    <input
                      type="range"
                      min="0.6"
                      max="2.2"
                      step="0.1"
                      value={exposure}
                      aria-label={t.inspectionBay.exposure}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setExposure(val);
                        if (sceneRefs.current.renderer) {
                          sceneRefs.current.renderer.toneMappingExposure = val;
                        }
                      }}
                      className="viewer-focus-ring w-16 touch-none accent-[#F57E00]"
                    />
                  </div>

                  <span
                    className="inline-flex"
                    title={
                      activeExplodedCount < 2
                        ? 'Modelo de una sola malla; sin piezas separables'
                        : language === 'es'
                          ? 'Alternar vista explosionada de componentes'
                          : 'Toggle exploded view'
                    }
                  >
                    <button
                      type="button"
                      onClick={handleToggleExplodedView}
                      disabled={activeExplodedCount < 2}
                      aria-pressed={isExplodedView}
                      className={`viewer-focus-ring min-h-[44px] px-3 py-2 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all duration-150 ${
                        activeExplodedCount < 2
                          ? 'bg-[#244156]/40 text-slate-500 border-slate-600/40 cursor-not-allowed opacity-60'
                          : isExplodedView
                            ? 'bg-[#F57E00] text-black border-[#F57E00] shadow-[0_0_15px_rgba(245,126,0,0.6)] cursor-pointer'
                            : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30 hover:border-[#99EEFF] cursor-pointer'
                      }`}
                    >
                      <Split className="w-3.5 h-3.5" />
                      <span>
                        {language === 'es' ? 'VISTA EXPLOSIONADA' : 'EXPLODED VIEW'}
                        {activeExplodedCount > 0 ? ` [${activeExplodedCount}]` : ''}
                      </span>
                    </button>
                  </span>

                  {isExplodedView && (
                    <div className="min-h-[44px] flex items-center gap-2 bg-[#162937]/95 px-3 py-1.5 rounded border border-[#F57E00]/40 flex-wrap">
                      <span className="font-mono-telemetry text-[11px] text-[#F57E00] font-bold min-w-[34px]">
                        {Math.round(explodeFactor * 100)}%
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.01"
                        value={explodeFactor}
                        aria-label={t.inspectionBay.explosionDistance}
                        onChange={(e) => handleExplodeSliderChange(parseFloat(e.target.value))}
                        className="viewer-focus-ring w-20 sm:w-28 touch-none accent-[#F57E00] cursor-pointer"
                        title={
                          language === 'es'
                            ? 'Ajustar distancia de despiece'
                            : 'Adjust explosion distance'
                        }
                      />

                      <button
                        type="button"
                        onClick={handleToggleAutoExplode}
                        className={`viewer-focus-ring min-h-[36px] px-2.5 py-1 rounded text-[10px] font-mono-telemetry border flex items-center gap-1 transition-all duration-150 cursor-pointer ${
                          autoExplode
                            ? 'bg-[#99EEFF] text-black font-bold border-[#99EEFF]'
                            : 'bg-[#244156] text-slate-300 border-[#99EEFF]/20 hover:border-[#99EEFF]'
                        }`}
                        title={
                          language === 'es' ? 'Ciclo continuo de ensamblaje' : 'Auto cycle assembly'
                        }
                      >
                        {autoExplode ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        <span>AUTO</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowGuideLines(!showGuideLines)}
                        className={`viewer-focus-ring min-h-[36px] px-2.5 py-1 rounded text-[10px] font-mono-telemetry border transition-all duration-150 cursor-pointer ${
                          showGuideLines
                            ? 'bg-[#244156] text-[#99EEFF] font-bold border-[#99EEFF]/50'
                            : 'bg-[#244156]/50 text-slate-400 border-transparent'
                        }`}
                        title={
                          language === 'es' ? 'Líneas vectoriales de anclaje CAD' : 'CAD guide lines'
                        }
                      >
                        CAD
                      </button>

                      {(activeModelId === 'FUSION_CORE' || activeModelId === 'TERMINAL') && (
                        <button
                          type="button"
                          onClick={() => {
                            if (activeModelId === 'FUSION_CORE') {
                              handleToggleApartmentDecomposed(!isDecomposedStructure);
                            } else {
                              handleTogglePhoneDecomposed(!isDecomposedStructure);
                            }
                          }}
                          className={`viewer-focus-ring min-h-[36px] px-2.5 py-1 rounded text-[10px] font-mono-telemetry border flex items-center gap-1 transition-all duration-150 cursor-pointer ${
                            isDecomposedStructure
                              ? 'bg-gradient-to-r from-[#F57E00] to-[#e66c00] text-black font-bold border-[#F57E00]'
                              : 'bg-[#244156] text-slate-300 border-[#99EEFF]/30 hover:border-[#99EEFF]'
                          }`}
                          title={
                            language === 'es'
                              ? 'Alternar entre GLB original y despiece multicapa'
                              : 'Toggle multi-layer decomposed structure'
                          }
                        >
                          <Boxes className="w-3 h-3" />
                          <span>
                            {isDecomposedStructure
                              ? language === 'es'
                                ? 'MODO CAPAS'
                                : 'LAYERS MODE'
                              : language === 'es'
                                ? 'GLB ORIGINAL'
                                : 'ORIGINAL GLB'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="viewer-focus-ring min-h-[44px] flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-[#244156] to-[#1b3447] hover:from-[#1b3447] hover:to-[#2e5675] text-[#99EEFF] border border-[#99EEFF]/50 rounded cursor-pointer transition-all duration-150 font-mono-telemetry font-bold"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#F57E00]" />
                    <span>{language === 'es' ? 'SUBIR .GLB / .OBJ' : 'UPLOAD .GLB / .OBJ'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Unified Collapsible Telemetry Drawer (lateral on desktop, bottom sheet on mobile) */}
            <TelemetryDrawer
              isExpanded={isExpanded}
              isOpen={isTelemetryOpen}
              onClose={() => setIsTelemetryOpen(false)}
              perfStats={perfStats}
              onPointerInsideChange={setIsPointerInsideControls}
            >
              {telemetryBodyContent}
            </TelemetryDrawer>

            {/* Responsive More Tools Drawer */}
            <MoreToolsDrawer
              isExpanded={isExpanded}
              isOpen={isMorePanelOpen}
              onClose={() => setIsMorePanelOpen(false)}
              onPointerInsideChange={setIsPointerInsideControls}
              autoRotate={autoRotate}
              onToggleAutoRotate={() => {
                soundEngine.playClickSound();
                const next = !autoRotate;
                setAutoRotate(next);
                autoRotateRef.current = next;
              }}
              onResetCamera={handleResetCamera}
              exposure={exposure}
              onExposureChange={(val) => {
                setExposure(val);
                if (sceneRefs.current.renderer) {
                  sceneRefs.current.renderer.toneMappingExposure = val;
                }
              }}
              activeExplodedCount={activeExplodedCount}
              isExplodedView={isExplodedView}
              onToggleExplodedView={handleToggleExplodedView}
              explodeFactor={explodeFactor}
              onExplodeFactorChange={handleExplodeSliderChange}
              autoExplode={autoExplode}
              onToggleAutoExplode={handleToggleAutoExplode}
              showGuideLines={showGuideLines}
              onToggleGuideLines={() => setShowGuideLines(!showGuideLines)}
              activeModelId={activeModelId}
              isDecomposedStructure={isDecomposedStructure}
              onToggleDecomposedStructure={() => {
                if (activeModelId === 'FUSION_CORE') {
                  handleToggleApartmentDecomposed(!isDecomposedStructure);
                } else {
                  handleTogglePhoneDecomposed(!isDecomposedStructure);
                }
              }}
              isMeasureMode={isMeasureMode}
              visibleMeasurementsCount={visibleMeasurements.length}
              hasPendingMeasurePoint={Boolean(pendingMeasurePoint)}
              onCancelPendingMeasure={() => {
                soundEngine.playClickSound();
                pendingPointRef.current = null;
                setPendingMeasurePoint(null);
              }}
              onClearMeasurements={() => {
                soundEngine.playClickSound();
                pendingPointRef.current = null;
                setPendingMeasurePoint(null);
                clearMeasurements(activeModelKey);
              }}
              onOpenBrief={() => {
                soundEngine.playClickSound();
                setIsBriefModalOpen(true);
              }}
              onUploadClick={() => fileInputRef.current?.click()}
            />

            {isBriefModalOpen && (
              <Suspense fallback={null}>
                <ClientBriefModal
                  isOpen={isBriefModalOpen}
                  selectedBriefId={selectedBriefId}
                  onSelectBrief={setSelectedBriefId}
                  onClose={() => setIsBriefModalOpen(false)}
                  catalogModels={briefCatalogChoices}
                  activeModelId={activeModelId}
                  uploadedModelName={uploadedModelName}
                  isLoadingModel={isLoadingModel}
                  liveMetrics={{
                    fileSizeBytes: stats.fileSizeBytes,
                    triangles: stats.triangles,
                    drawCalls: stats.drawCalls,
                    maxTextureResolution: stats.maxTextureResolution,
                    gltfErrors: gltfErrorsMetric
                  }}
                  gltfValidationStatus={validationState.status}
                  canRunGltfValidate={Boolean(latestAssetBufferRef.current?.buffer)}
                  onSelectCatalogModel={handleModelSelect}
                  onTriggerGltfValidate={handleManualValidate}
                  onOpenInAuditReport={handleOpenBriefInReport}
                  shareUrl={buildShareUrl(selectedBriefId)}
                />
              </Suspense>
            )}
            {activeReport && (
              <Suspense fallback={null}>
                <AuditReportModal report={activeReport} onClose={() => setActiveReport(null)} />
              </Suspense>
            )}
          </div>
        );
      }}
    </ExpandableViewer>
  );
};

export default IguanaInspectionBay;

