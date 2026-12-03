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

import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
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
  FileText,
  Briefcase
} from 'lucide-react';
import type { GltfIssueSeverity, GltfValidationReport } from 'gltf-validator';
import { soundEngine } from '../services/sound-effects';
import { useLanguage } from '../context/LanguageContext';
import {
  useInspectionData,
  MeasurementRecord,
  GltfValidationSummary
} from '../context/InspectionDataContext';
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
import { AuditReportModal, AuditReportData } from './AuditReportModal';
import { ClientBriefModal, CatalogModelChoice } from './ClientBriefModal';

export type BuiltinModelId =
  | 'TERMINAL'
  | 'DRONE'
  | 'ARCHVIZ'
  | 'FUSION_CORE'
  | 'MICROWAVE'
  | 'GARITA'
  | 'ATM'
  | 'ROBOT'
  | 'FOUNTAIN';

export const isBuiltinModelId = (value: string | null | undefined): value is BuiltinModelId => {
  return (
    value === 'TERMINAL' ||
    value === 'DRONE' ||
    value === 'ARCHVIZ' ||
    value === 'FUSION_CORE' ||
    value === 'MICROWAVE' ||
    value === 'GARITA' ||
    value === 'ATM' ||
    value === 'ROBOT' ||
    value === 'FOUNTAIN'
  );
};

export const NON_INSPECTABLE_MODELS: BuiltinModelId[] = [];

/**
 * ============================================================================
 * GUÍA DE INGENIERÍA 3D // ASSETS MANUALES DE BLENDER (.GLB) CON COMPRESIÓN DRACO
 * ============================================================================
 * 
 * 1. ALOJAMIENTO NATIVO (SAME-ORIGIN):
 *    Los modelos 3D se colocan en /public/assets/models/ dentro del proyecto.
 *    Al servirse desde el mismo dominio/origen que la aplicación web, el navegador
 *    nunca dispara bloqueos de seguridad CORS (Access-Control-Allow-Origin).
 * 
 * 2. COMPRESIÓN GEOMÉTRICA DRACO v1.5.6:
 *    Permite reducir el tamaño de las mallas 3D entre un 70% y 90% preservando
 *    la fidelidad de vértices, normales y coordenadas UV.
 *    El decodificador WebAssembly se carga desde el CDN oficial de Google:
 *    https://www.gstatic.com/draco/versioned/decoders/1.5.6/
 * 
 * 3. RESOLUCIÓN DINÁMICA DE RUTA CON VITE:
 *    Usamos import.meta.env.BASE_URL para que las rutas funcionen tanto en
 *    desarrollo local (localhost:3000/Iguananet/) como en producción (GitHub Pages).
 */

export interface BlenderModelMeta {
  id: BuiltinModelId;
  title: string;
  category: string;
  fileName: string;
  relativePath: string;
  targetScale: number;
  description: string;
}

export const BLENDER_MODELS_REGISTRY: Record<BuiltinModelId, BlenderModelMeta> = {
  TERMINAL: {
    id: 'TERMINAL',
    title: 'Teléfono Inteligente',
    category: 'Dispositivo Móvil & Hardware Retrofuturista',
    fileName: 'newsovphone.glb',
    relativePath: 'assets/models/newsovphone.glb',
    targetScale: 3.2,
    description: 'Smartphone modular retrofuturista modelado a mano en Blender con acabado negro titanio, pantalla táctil y botones laterales.'
  },
  DRONE: {
    id: 'DRONE',
    title: 'Iguana',
    category: 'Mascota Cibernética & Escultura 3D',
    fileName: 'iguana.glb',
    relativePath: 'assets/models/iguana.glb',
    targetScale: 3.3,
    description: 'Escultura emblemática de la Iguana modelada a mano en Blender con cresta bioluminiscente y topología anatómica en tiempo real.'
  },
  ARCHVIZ: {
    id: 'ARCHVIZ',
    title: 'Plato Arqueológico',
    category: 'Patrimonio Cultural & Arqueología',
    fileName: 'plato_arqueologico.glb',
    relativePath: 'assets/models/plato_arqueologico.glb',
    targetScale: 3.0,
    description: 'Reconstrucción arqueológica de plato ceremonial con iconografía ancestral, pátina porosa y compresión DRACO aplicada en Blender.'
  },
  FUSION_CORE: {
    id: 'FUSION_CORE',
    title: 'Apartamento Retrofuturista',
    category: 'ArchViz Modular Concept',
    fileName: 'modapar.glb',
    relativePath: 'assets/models/modapar.glb',
    targetScale: 3.2,
    description: 'Concepto de apartamento modular con arquitectura retrofuturista, grandes ventanales y compresión DRACO v1.5.6.'
  },
  MICROWAVE: {
    id: 'MICROWAVE',
    title: 'Microondas Futurista',
    category: 'Electrodoméstico Sci-Fi & Props',
    fileName: 'ftrmicrowave.glb',
    relativePath: 'assets/models/ftrmicrowave.glb',
    targetScale: 3.2,
    description: 'Unidad de microondas retrofuturista con interfaz digital táctil, cámara interna reforzada y acabado industrial.'
  },
  GARITA: {
    id: 'GARITA',
    title: 'Garita Histórica Sci-Fi',
    category: 'Patrimonio Cultural & ArchViz Prop',
    fileName: 'garita.glb',
    relativePath: 'assets/models/garita.glb',
    targetScale: 3.2,
    description: 'Garita emblemática de inspiración colonial puertorriqueña reconstruida con mampostería texturizada PBR y acabado clearcoat.'
  },
  ATM: {
    id: 'ATM',
    title: 'Terminal ATM / Ticket Machine',
    category: 'Hard Surface & Prop Urbano',
    fileName: 'newatm.glb',
    relativePath: 'assets/models/newatm.glb',
    targetScale: 3.2,
    description: 'Terminal interactiva multiservicio y cajero automático retrofuturista con ranuras holográficas, pantalla curva y 3 sets UDIM.'
  },
  ROBOT: {
    id: 'ROBOT',
    title: 'Robot Mecatrónico Y2K',
    category: 'Personaje & Droide Cibernético',
    fileName: 'y2krobo.glb',
    relativePath: 'assets/models/y2krobo.glb',
    targetScale: 3.5,
    description: 'Droide bípedo estilizado estética Y2K modelado en 6 módulos desacoplables (brazos, manos, cabeza, cuello, torso, piernas) con juntas bioluminiscentes.'
  },
  FOUNTAIN: {
    id: 'FOUNTAIN',
    title: 'Fuente de Centro Comercial Muerto',
    category: 'ArchViz & Escenografía Liminal',
    fileName: 'mallfountain.glb',
    relativePath: 'assets/models/mallfountain.glb',
    targetScale: 3.2,
    description: 'Fuente arquitectónica modular de centro comercial retro con brocal de piedra turquesa, pileta escalonada coral y columnas centrales PBR.'
  }
};

/**
 * PASO 1: FUNCIÓN DE RESOLUCIÓN DE RUTA DINÁMICA
 * Resuelve cualquier ruta relativa en el servidor asegurando compatibilidad
 * con subcarpetas en GitHub Pages o dominios raíz en Vercel/Netlify.
 */
export const resolveModelUrl = (relativePath: string): string => {
  const base = import.meta.env.BASE_URL || '/';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const cleanPath = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${cleanBase}${cleanPath}`;
};

interface IguanaInspectionBayProps {
  initialModel?: BuiltinModelId;
  onModelChange?: (modelId: BuiltinModelId) => void;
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
  onModelChange
}) => {
  const { t, language } = useLanguage();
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
  const loadSeqRef = useRef<number>(0);
  const validationSeqRef = useRef<number>(0);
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
    lastUiUpdate: number;
    fps: number;
    frameTimeMs: number;
  }>({ lastTime: 0, deltas: [], lastUiUpdate: 0, fps: 60, frameTimeMs: 16.7 });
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
    currentMeshGroup: THREE.Group | null;
    pmremGenerator: THREE.PMREMGenerator | null;
    guideLinesGroup: THREE.Group | null;
    measureGroup: THREE.Group | null;
  }>({
    scene: null,
    camera: null,
    renderer: null,
    controls: null,
    currentMeshGroup: null,
    pmremGenerator: null,
    guideLinesGroup: null,
    measureGroup: null
  });

  const uploadedModelRef = useRef<{
    object: THREE.Object3D | null;
    originalMaterialsMap: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  }>({
    object: null,
    originalMaterialsMap: new Map()
  });

  // PASO 3: LIMPIEZA PROFUNDA DE MEMORIA GPU (.dispose())
  // Libera geometrías, materiales y texturas al cambiar de modelo para evitar memory leaks
  const disposeGroup = (group: THREE.Group) => {
    while (group.children.length > 0) {
      const obj = group.children[0];
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (mesh.material) {
            if (Array.isArray(mesh.material)) {
              mesh.material.forEach((mat) => mat.dispose());
            } else {
              mesh.material.dispose();
            }
          }
        } else if ((child as THREE.Line).isLine) {
          const line = child as THREE.Line;
          if (line.geometry) line.geometry.dispose();
          if (line.material) {
            if (Array.isArray(line.material)) {
              line.material.forEach((mat) => mat.dispose());
            } else {
              line.material.dispose();
            }
          }
        }
      });
      group.remove(obj);
    }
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

      // 1. Limpieza profunda en la GPU del modelo anterior
      if (sceneRefs.current.currentMeshGroup) {
        sceneRefs.current.scene.remove(sceneRefs.current.currentMeshGroup);
        disposeGroup(sceneRefs.current.currentMeshGroup);
      }

      const wrapper = new THREE.Group();
      uploadedModelRef.current.originalMaterialsMap.clear();

      let totalVerts = 0;

      // 2. Travesía de la jerarquía de nodos de Blender
      object.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          const mesh = node as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;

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
            disposeGroup(sceneRefs.current.currentMeshGroup);
          }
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

        // Inicializar decodificador DRACO con WebAssembly oficial de Google CDN
        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');

        // Inicializar cargador GLTF conectado al decodificador DRACO
        const gltfLoader = new GLTFLoader();
        gltfLoader.setDRACOLoader(dracoLoader);
        gltfLoader.setCrossOrigin('anonymous');

        gltfLoader.parse(
          buffer,
          basePath,
          (gltf) => {
            dracoLoader.dispose();
            if (seq !== loadSeqRef.current) return;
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
            dracoLoader.dispose();
            triggerProceduralFallback(err);
          }
        );
      } catch (err) {
        triggerProceduralFallback(err);
      }
    },
    [processLoadedAsset, buildCompositeModel, setupExplodedComponents, language]
  );

  // ============================================================================
  // INICIALIZACIÓN DE THREE.JS CON ROOMENVIRONMENT & LIGHTING RIG
  // ============================================================================
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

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

    // 3. Renderizador con espacio de color SRGB y mapeo tonal ACESFilmic
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance'
      });
      setWebglError(false);
    } catch (err) {
      console.warn('WebGL context creation failed in IguanaInspectionBay:', err);
      setWebglError(true);
      return;
    }

    const onContextLost = (event: Event) => {
      event.preventDefault();
      console.warn('WebGL context lost in IguanaInspectionBay');
      setWebglError(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    sceneRefs.current.renderer = renderer;

    // 4. OrbitControls con amortiguación suave
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxDistance = 20;
    controls.minDistance = 1.2;
    sceneRefs.current.controls = controls;

    // 5. Entorno RoomEnvironment (previene modelos PBR negros sin luz HDRI externa)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    sceneRefs.current.pmremGenerator = pmremGenerator;
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;

    // 6. Plataforma de iluminación de estudio de inspección
    const keyLight = new THREE.DirectionalLight(0xffeedd, 2.0);
    keyLight.position.set(6, 8, 6);
    keyLight.castShadow = true;
    scene.add(keyLight);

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

    // Raycaster sobre canvas para herramienta MEDIR sin interferir con OrbitControls
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let measureDownPos: { x: number; y: number; pointerId: number } | null = null;

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (!isMeasureModeRef.current || e.button !== 0) {
        measureDownPos = null;
        return;
      }
      measureDownPos = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      if (!isMeasureModeRef.current || !measureDownPos || e.pointerId !== measureDownPos.pointerId) {
        return;
      }
      const distPx = Math.hypot(e.clientX - measureDownPos.x, e.clientY - measureDownPos.y);
      measureDownPos = null;

      // Clic sin arrastre (< 4 px); movimientos mayores corresponden a OrbitControls
      if (distPx >= 4) return;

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
    renderer.domElement.addEventListener('pointerup', onCanvasPointerUp);

    // Cargar inmediatamente el modelo inicial manual hecho en Blender
    loadBlenderGlbModel(activeModelId, isWireframe);

    // 7. Bucle de renderizado a 60 FPS con auto-rotación, auto-explosión y pausa fuera de pantalla
    let animId = 0;
    let isVisible = true;
    let isDisposed = false;
    const initPerfTime = performance.now();
    let lastExplodeUiUpdate = initPerfTime;
    perfMonitorRef.current.lastTime = initPerfTime;
    perfMonitorRef.current.lastUiUpdate = initPerfTime;
    perfMonitorRef.current.deltas = [];

    const stopLoop = () => {
      if (animId !== 0) {
        cancelAnimationFrame(animId);
        animId = 0;
      }
      perfMonitorRef.current.lastTime = 0;
    };

    const animate = () => {
      if (!isVisible || isDisposed) {
        animId = 0;
        return;
      }

      const now = performance.now();
      const perf = perfMonitorRef.current;
      if (perf.lastTime > 0) {
        const delta = now - perf.lastTime;
        if (delta > 0 && delta < 1000) {
          perf.deltas.push(delta);
          if (perf.deltas.length > 30) {
            perf.deltas.shift();
          }
          const avgDelta =
            perf.deltas.reduce((sum, d) => sum + d, 0) / perf.deltas.length;
          perf.frameTimeMs = avgDelta;
          perf.fps = Math.round(1000 / avgDelta);
        }
      }
      perf.lastTime = now;

      const shouldUpdateUi = now - perf.lastUiUpdate >= 500;

      if (sceneRefs.current.currentMeshGroup && autoRotateRef.current) {
        sceneRefs.current.currentMeshGroup.rotation.y += 0.005;
      }

      if (autoExplodeRef.current) {
        const time = now * 0.0014;
        const factor = (Math.sin(time) + 1) * 0.45;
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
      if (isVisible && !isDisposed) {
        animId = requestAnimationFrame(animate);
      }
    };

    const startLoop = () => {
      if (!isVisible || isDisposed || animId !== 0) return;
      perfMonitorRef.current.lastTime = performance.now();
      animId = requestAnimationFrame(animate);
    };

    startLoop();

    // Pausar renderizado cuando el visor sale de pantalla y reanudar al volver
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isVisible = entry.isIntersecting;
        if (isVisible) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    // Observer de redimensionamiento responsivo
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        if (cr.width > 0 && cr.height > 0) {
          camera.aspect = cr.width / cr.height;
          camera.updateProjectionMatrix();
          renderer.setSize(cr.width, cr.height);
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      isDisposed = true;
      stopLoop();
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onCanvasPointerDown);
      renderer.domElement.removeEventListener('pointerup', onCanvasPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);

      if (sceneRefs.current.measureGroup) {
        disposeGroup(sceneRefs.current.measureGroup);
      }
      measureRenderItemsRef.current = [];
      pendingRenderItemRef.current = null;

      if (sceneRefs.current.currentMeshGroup) {
        disposeGroup(sceneRefs.current.currentMeshGroup);
      }
      barGeo.dispose();
      capGeo.dispose();
      barMat.dispose();
      capMat.dispose();
      labelTex.dispose();
      labelMat.dispose();
      pmremGenerator.dispose();
      try {
        renderer.forceContextLoss();
        renderer.dispose();
      } catch (e) {
        console.warn('Renderer cleanup warning:', e);
      }
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [loadBlenderGlbModel, applyExplosion, syncMeasureProjections]);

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

  // Cancelar medición pendiente o salir de modo MEDIR con tecla Esc
  useEffect(() => {
    const handleMeasureEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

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
  }, []);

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
        disposeGroup(sceneRefs.current.currentMeshGroup);
      }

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
        disposeGroup(sceneRefs.current.currentMeshGroup);
      }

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

  // Sincronizar selección externa de modelo ÚNICAMENTE cuando la prop externa cambie de valor
  useEffect(() => {
    if (initialModel && initialModel !== prevInitialModelPropRef.current) {
      prevInitialModelPropRef.current = initialModel;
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
      loadBlenderGlbModel(initialModel, isWireframe);
    }
  }, [initialModel, isWireframe, loadBlenderGlbModel, language]);

  // Manejador de cambio manual de modelo mediante los botones [1], [2], [3], [4]
  const handleModelSelect = (id: BuiltinModelId) => {
    prevInitialModelPropRef.current = id;
    setActiveModelId(id);
    setUploadedModelName(null);
    setUploadError(null);
    setAutoRotate(false);
    autoRotateRef.current = false;
    loadBlenderGlbModel(id, isWireframe);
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
            if (nextWire) {
              // Modo Wireframe Tangerine
              mesh.material = new THREE.MeshStandardMaterial({
                color: 0xf57e00,
                emissive: 0xf57e00,
                emissiveIntensity: 0.6,
                wireframe: true
              });
            } else {
              // Restaurar material PBR original de Blender
              const orig = uploadedModelRef.current.originalMaterialsMap.get(mesh);
              if (orig) {
                mesh.material = orig;
              }
            }
          }
        }
      });
    } else if (sceneRefs.current.scene) {
      // Toggle en modelo procedural de fallback
      if (sceneRefs.current.currentMeshGroup) {
        sceneRefs.current.scene.remove(sceneRefs.current.currentMeshGroup);
        disposeGroup(sceneRefs.current.currentMeshGroup);
      }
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

  // Load Model with DRACOLoader Google CDN standard
  const handleLoadFile = useCallback(
    async (file: File) => {
      const seq = ++loadSeqRef.current;
      pendingPointRef.current = null;
      setPendingMeasurePoint(null);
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

          // Official Google CDN DRACO Decoder setup (Mandato SGX)
          const dracoLoader = new DRACOLoader();
          dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');

          const gltfLoader = new GLTFLoader();
          gltfLoader.setDRACOLoader(dracoLoader);
          gltfLoader.setCrossOrigin('anonymous');

          gltfLoader.parse(
            buffer,
            '',
            (gltf) => {
              dracoLoader.dispose();
              if (seq !== loadSeqRef.current) return;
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
              dracoLoader.dispose();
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
          const text = await file.text();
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
          const buffer = await file.arrayBuffer();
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
    [processLoadedAsset, runGltfValidation]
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
      window.history.replaceState(null, '', url.toString());
    }
  };

  // Asegurar que ?profile= exista en la URL si el usuario llegó con un parámetro o default
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('profile') !== auditProfileId) {
      url.searchParams.set('profile', auditProfileId);
      window.history.replaceState(null, '', url.toString());
    }
  }, [auditProfileId]);

  // Sincronizar ?model= en la URL para enlace compartible
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('model') !== activeModelId) {
      url.searchParams.set('model', activeModelId);
      window.history.replaceState(null, '', url.toString());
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

  return (
    <div id="inspection-bay" className="relative w-full h-full min-h-[580px] flex flex-col bg-[#162937] border-y border-[#99EEFF]/30 overflow-hidden">
      {/* Top Inspection Bay Header HUD */}
      <div className="z-20 bg-[#0e1b24]/90 backdrop-blur-md border-b border-[#99EEFF]/25 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-[#F57E00] clip-tag-chamfer animate-pulse" />
            <span className="font-heading font-bold text-white tracking-wider text-sm">
              VISOR DE INSPECCIÓN // INSPECTION BAY
            </span>
          </div>
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="text-[#99EEFF] font-mono-telemetry hidden md:inline text-[11px]">
            SHOWCASE 3D // VALIDACIÓN PBR & DRACO
          </span>
        </div>

        {/* Active Model Indicator HUD & Brief Mode Trigger */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClickSound();
              setIsBriefModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#244156] hover:bg-[#F57E00] hover:text-black border border-[#99EEFF]/45 text-[#99EEFF] font-mono-telemetry text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            title={t.hud.briefTooltip}
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>{t.inspectionBay.briefBtn}</span>
          </button>

          <span className="text-slate-400 font-mono-telemetry text-[11px] hidden sm:inline">
            {language === 'es' ? 'PROP EN VISOR:' : 'ACTIVE PROP:'}
          </span>
          <div className="px-3 py-1 bg-[#244156]/90 border border-[#99EEFF]/40 text-[#99EEFF] rounded flex items-center gap-2 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F57E00] animate-pulse" />
            <span className="font-heading font-bold text-white text-xs">
              {uploadedModelName || BLENDER_MODELS_REGISTRY[activeModelId]?.title || activeModelId}
            </span>
            {(activeModelId === 'TERMINAL' || activeModelId === 'ROBOT') &&
              !uploadedModelName && (
                <span className="px-1.5 py-0.2 bg-[#F57E00]/20 border border-[#F57E00]/50 text-[#F57E00] text-[9px] font-mono-telemetry rounded font-bold">
                  💥 EXPLODE READY
                </span>
              )}
          </div>
        </div>
      </div>

      {/* Main 3D Canvas Viewport */}
      <div
        ref={mountRef}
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
        className={`relative flex-1 w-full h-full min-h-[460px] select-none ${
          isMeasureMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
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

        {/* Active Measure Tool Tactical Hint */}
        {isMeasureMode && (
          <div className="pointer-events-none absolute top-4 right-4 z-20 px-3 py-1.5 rounded bg-[#0e1b24]/90 backdrop-blur-md border border-[#F57E00]/60 text-[11px] font-mono-telemetry text-slate-200 flex items-center gap-2 shadow-lg">
            <Ruler className="w-3.5 h-3.5 text-[#F57E00] shrink-0" />
            <span>
              {pendingMeasurePoint ? t.inspectionBay.measureHintP2 : t.inspectionBay.measureHintP1}
            </span>
          </div>
        )}
        {/* Drag & Drop Overlay */}
        {isDragging && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#162937]/90 backdrop-blur-md border-2 border-dashed border-[#F57E00] pointer-events-none">
            <Upload className="w-12 h-12 text-[#F57E00] animate-bounce mb-3" />
            <p className="text-base font-heading font-bold text-white">
              SOLTAR ASSET 3D PARA INSPECCIÓN
            </p>
            <p className="text-xs text-[#99EEFF] font-mono-telemetry mt-1">
              Decodificación DRACO v1.5.6 vía Google CDN · PBR RoomEnvironment
            </p>
          </div>
        )}

        {/* WebGL Context Loss / Error State */}
        {webglError && (
          <div className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#162937]/95 p-6 text-center">
            <div className="p-5 bg-[#244156]/90 border border-[#F57E00]/60 rounded-xl max-w-md space-y-3 shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-[#F57E00]">
                <Activity className="w-5 h-5 animate-pulse" />
                <span className="font-heading font-bold text-sm tracking-wide">
                  {language === 'es' ? 'AVISO: CONTEXTO GRÁFICO WEBGL' : 'NOTICE: WEBGL GRAPHICS CONTEXT'}
                </span>
              </div>
              <p className="text-xs text-slate-300 font-mono-telemetry leading-relaxed">
                {language === 'es'
                  ? 'El navegador liberó la memoria de la tarjeta gráfica temporalmente para proteger el rendimiento del sistema.'
                  : 'The browser temporarily released graphics memory to protect system performance.'}
              </p>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-[#F57E00] hover:bg-[#ff8f1c] text-black font-heading font-bold text-xs rounded transition-all shadow-lg cursor-pointer"
              >
                {language === 'es' ? 'REINICIAR VISOR 3D' : 'RESTART 3D VIEWER'}
              </button>
            </div>
          </div>
        )}

        {/* Loading Overlay */}
        {isLoadingModel && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#162937]/85 backdrop-blur-sm pointer-events-none">
            <Activity className="w-10 h-10 text-[#F57E00] animate-spin mb-3" />
            <p className="text-sm font-heading font-bold text-white tracking-wide">
              DECODIFICANDO Y NORMALIZANDO ASSET 3D...
            </p>
            <p className="text-xs text-[#99EEFF] font-mono-telemetry mt-1">
              Invocando DRACOLoader oficial Google CDN & RoomEnvironment
            </p>
          </div>
        )}

        {/* Floating Telemetry Box (Mandato Grimoire) */}
        <div className="absolute top-4 left-4 z-20 w-72 sm:w-80 max-h-[calc(100%-2rem)] overflow-y-auto bg-[#0e1b24]/92 backdrop-blur-md border border-[#99EEFF]/30 clip-chamfer-45 p-3.5 text-xs space-y-2.5 shadow-xl pointer-events-auto">
          <div className="flex items-center justify-between pb-2 border-b border-[#99EEFF]/20">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#F57E00]" />
              <span className="font-heading font-bold text-white text-[11px]">
                {language === 'es' ? 'TELEMETRÍA TÉCNICA' : 'TECHNICAL TELEMETRY'}
              </span>
            </div>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded font-mono-telemetry border whitespace-nowrap shrink-0 ${
                perfStats.fps >= 55
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : perfStats.fps >= 30
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-red-500/20 text-red-300 border-red-500/40'
              }`}
            >
              {perfStats.fps} FPS · {perfStats.frameTimeMs.toFixed(1)} ms
            </span>
          </div>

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
            <div className="flex justify-between items-center text-slate-300">
              <span className="text-slate-400">{t.inspectionBay.dracoStatus}:</span>
              <span
                className={`font-semibold text-[10px] ${
                  stats.dracoStatus.includes('DRACO v1.5.6')
                    ? 'text-emerald-400'
                    : 'text-slate-300'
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
                  {Math.round(explodeFactor * 100)}% ({activeExplodedCount} {language === 'es' ? 'piezas' : 'parts'})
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
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F57E00] hover:bg-[#ff9424] text-black font-mono-telemetry text-[10px] font-bold transition-colors shadow-sm cursor-pointer"
                  title={t.inspectionBay.reportTitle}
                >
                  <FileText className="w-3 h-3" />
                  <span>{t.inspectionBay.reportBtn}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 font-mono-telemetry text-[10px]">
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
                className="w-full bg-[#162937] text-[#99EEFF] border border-[#99EEFF]/40 rounded px-2 py-1 text-[10px] font-bold focus:outline-none focus:border-[#F57E00] cursor-pointer"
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
                    / &lt;{auditEvaluation.criteria.drawCalls.target} ({auditEvaluation.criteria.drawCalls.limit})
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
                  className="px-2 py-0.5 rounded bg-[#244156] hover:bg-[#F57E00] hover:text-black text-[#99EEFF] border border-[#99EEFF]/45 hover:border-[#F57E00] font-mono-telemetry text-[10px] font-bold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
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
                    className="inline-flex items-center gap-1 text-[10px] font-mono-telemetry text-[#99EEFF] hover:text-white cursor-pointer"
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
            <span>{language === 'es' ? 'RoomEnvironment activo (Cero PBR oscuro)' : 'RoomEnvironment active (No dark PBR)'}</span>
          </div>
        </div>

        {/* Upload Error Alert */}
        {uploadError && (
          <div className="absolute top-4 right-4 z-20 max-w-sm bg-red-950/80 border border-red-500/50 p-3 rounded-lg text-xs text-red-200 flex items-start gap-2 shadow-2xl">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <span className="font-bold block">{language === 'es' ? 'Error de Carga' : 'Upload Error'}</span>
              <span className="text-[11px] leading-tight">{uploadError}</span>
            </div>
            <button onClick={() => setUploadError(null)} className="text-red-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Bottom Inspection Bay Tactical Dock */}
      <div className="z-20 bg-[#0e1b24]/95 border-t border-[#99EEFF]/25 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          {/* Wireframe toggle with Tangerine styling */}
          <button
            onClick={handleToggleWireframe}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all ${
              isWireframe
                ? 'bg-[#F57E00] text-black border-[#F57E00] shadow-[0_0_15px_rgba(245,126,0,0.5)]'
                : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30 hover:border-[#99EEFF]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>WIREFRAME [{isWireframe ? 'ON' : 'OFF'}]</span>
          </button>

          {/* Rotación 360° Option Toggle */}
          <button
            onClick={() => {
              soundEngine.playClickSound();
              const next = !autoRotate;
              setAutoRotate(next);
              autoRotateRef.current = next;
            }}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all cursor-pointer ${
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
              className={`w-3.5 h-3.5 ${autoRotate ? 'animate-spin' : ''}`}
              style={autoRotate ? { animationDuration: '4s' } : undefined}
            />
            <span>
              {language === 'es' ? 'ROTACIÓN 360°' : '360° ROTATION'} [{autoRotate ? 'ON' : 'OFF'}]
            </span>
          </button>

          {/* Reset Camera */}
          <button
            onClick={handleResetCamera}
            className="px-3 py-1.5 rounded bg-[#244156] hover:bg-[#2e526d] text-slate-200 border border-[#99EEFF]/30 flex items-center gap-1.5 font-mono-telemetry transition-colors"
            title={language === 'es' ? 'Centrar perspectiva' : 'Reset perspective'}
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#99EEFF]" />
            <span>{language === 'es' ? 'CENTRAR' : 'RESET'}</span>
          </button>

          {/* MEDIR Toggle Button */}
          <button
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
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all cursor-pointer ${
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

          {/* Clear Measurements Button */}
          {(visibleMeasurements.length > 0 || pendingMeasurePoint) && (
            <button
              onClick={() => {
                soundEngine.playClickSound();
                pendingPointRef.current = null;
                setPendingMeasurePoint(null);
                clearMeasurements(activeModelKey);
              }}
              className="px-3 py-1.5 rounded bg-red-950/70 hover:bg-red-900/80 text-red-200 border border-red-400/50 flex items-center gap-1.5 font-mono-telemetry font-bold transition-colors cursor-pointer"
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

          {/* Exposure slider */}
          <div className="flex items-center gap-2 text-slate-300 font-mono-telemetry text-[11px] bg-[#244156]/60 px-2.5 py-1 rounded border border-[#99EEFF]/20">
            <Sun className="w-3.5 h-3.5 text-[#F57E00]" />
            <span>EXP:</span>
            <input
              type="range"
              min="0.6"
              max="2.2"
              step="0.1"
              value={exposure}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setExposure(val);
                if (sceneRefs.current.renderer) {
                  sceneRefs.current.renderer.toneMappingExposure = val;
                }
              }}
              className="w-16 accent-[#F57E00]"
            />
          </div>

          {/* Exploded View Toggle Button */}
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
              onClick={handleToggleExplodedView}
              disabled={activeExplodedCount < 2}
              className={`px-3 py-1.5 rounded flex items-center gap-1.5 font-mono-telemetry font-bold border transition-all ${
                activeExplodedCount < 2
                  ? 'bg-[#244156]/40 text-slate-500 border-slate-600/40 cursor-not-allowed opacity-60'
                  : isExplodedView
                    ? 'bg-[#F57E00] text-black border-[#F57E00] shadow-[0_0_15px_rgba(245,126,0,0.6)]'
                    : 'bg-[#244156] text-slate-200 border-[#99EEFF]/30 hover:border-[#99EEFF]'
              }`}
            >
              <Split className="w-3.5 h-3.5" />
              <span>
                {language === 'es' ? 'VISTA EXPLOSIONADA' : 'EXPLODED VIEW'}
                {activeExplodedCount > 0 ? ` [${activeExplodedCount}]` : ''}
              </span>
            </button>
          </span>

          {/* Sub-bar for Exploded View Slider and Controls */}
          {isExplodedView && (
            <div className="flex items-center gap-2 bg-[#162937]/95 px-3 py-1 rounded border border-[#F57E00]/40 flex-wrap animate-fadeIn">
              <span className="font-mono-telemetry text-[11px] text-[#F57E00] font-bold min-w-[34px]">
                {Math.round(explodeFactor * 100)}%
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={explodeFactor}
                onChange={(e) => handleExplodeSliderChange(parseFloat(e.target.value))}
                className="w-20 sm:w-28 accent-[#F57E00] cursor-pointer"
                title={language === 'es' ? 'Ajustar distancia de despiece' : 'Adjust explosion distance'}
              />

              {/* Auto cycle button */}
              <button
                onClick={handleToggleAutoExplode}
                className={`px-2 py-0.5 rounded text-[10px] font-mono-telemetry border flex items-center gap-1 transition-all ${
                  autoExplode
                    ? 'bg-[#99EEFF] text-black font-bold border-[#99EEFF]'
                    : 'bg-[#244156] text-slate-300 border-[#99EEFF]/20 hover:border-[#99EEFF]'
                }`}
                title={language === 'es' ? 'Ciclo continuo de ensamblaje' : 'Auto cycle assembly'}
              >
                {autoExplode ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>AUTO</span>
              </button>

              {/* CAD guide lines toggle */}
              <button
                onClick={() => setShowGuideLines(!showGuideLines)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono-telemetry border transition-all ${
                  showGuideLines
                    ? 'bg-[#244156] text-[#99EEFF] font-bold border-[#99EEFF]/50'
                    : 'bg-[#244156]/50 text-slate-400 border-transparent'
                }`}
                title={language === 'es' ? 'Líneas vectoriales de anclaje CAD' : 'CAD guide lines'}
              >
                CAD
              </button>

              {/* Layer mode switch for Apartment / Phone */}
              {(activeModelId === 'FUSION_CORE' || activeModelId === 'TERMINAL') && (
                <button
                  onClick={() => {
                    if (activeModelId === 'FUSION_CORE') {
                      handleToggleApartmentDecomposed(!isDecomposedStructure);
                    } else {
                      handleTogglePhoneDecomposed(!isDecomposedStructure);
                    }
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono-telemetry border flex items-center gap-1 transition-all ${
                    isDecomposedStructure
                      ? 'bg-gradient-to-r from-[#F57E00] to-[#e66c00] text-black font-bold border-[#F57E00]'
                      : 'bg-[#244156] text-slate-300 border-[#99EEFF]/30 hover:border-[#99EEFF]'
                  }`}
                  title={language === 'es' ? 'Alternar entre GLB original y despiece multicapa' : 'Toggle multi-layer decomposed structure'}
                >
                  <Boxes className="w-3 h-3" />
                  <span>
                    {isDecomposedStructure
                      ? (language === 'es' ? 'MODO CAPAS' : 'LAYERS MODE')
                      : (language === 'es' ? 'GLB ORIGINAL' : 'ORIGINAL GLB')}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right Action Buttons */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {/* Upload Custom Model Button */}
          <label className="flex items-center gap-2 px-3 py-1.5 bg-gradient-to-r from-[#244156] to-[#1b3447] hover:from-[#1b3447] hover:to-[#2e5675] text-[#99EEFF] border border-[#99EEFF]/50 rounded cursor-pointer transition-all font-mono-telemetry font-bold">
            <Upload className="w-3.5 h-3.5 text-[#F57E00]" />
            <span>{language === 'es' ? 'SUBIR .GLB / .OBJ' : 'UPLOAD .GLB / .OBJ'}</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".glb,.gltf,.obj,.stl"
              onChange={onFileInputChange}
              className="hidden"
            />
          </label>
        </div>
      </div>
      {isBriefModalOpen && (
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
      )}
      {activeReport && (
        <AuditReportModal report={activeReport} onClose={() => setActiveReport(null)} />
      )}
    </div>
  );
};

