/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Layer 1: The DOM Matrix (2D/UX Scrollytelling Container)
 * - Section 1: Inspection Bay (Interactive 3D WebGL Canvas)
 * - Section 2: Catálogo de Producción (Obras Previas & Props Retro-Industriales)
 * - Section 3: Identity Hub & Manifesto (Elevator Pitch, Previous Artworks, Retro-illuminated Social Links)
 * - Section 4: Trajectory Matrix & Roadmap (Iguana3D Vision & Futuristic Gantt Timeline)
 *
 * Full bilingual support (ES / EN) via useLanguage().
 */

import React, { Suspense, useEffect, useState } from 'react';
import {
  Layers,
  Box,
  Eye,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Filter,
  Sparkles,
  Calendar,
  Clock,
  Rocket,
  Compass,
  Cpu,
  Terminal,
  Activity,
  Award,
  Globe,
  Share2,
  Bookmark,
  Send,
  Mail
} from 'lucide-react';
import { soundEngine } from '../services/sound-effects';
import { useLanguage } from '../context/LanguageContext';
import { BuiltinModelId, isBuiltinModelId, resolveModelUrl } from '../models/registry';
import logoFull from '../assets/images/iguananetconcept-removebg-preview.png';
import modaparfinalImg from '../assets/images/modaparfinal.png';
import iguanaModelImg from '../assets/images/iguana_model_3d.png';
import platoArqueologicoImg from '../assets/images/plato_arqueologico.png';
import telefonoInteligenteImg from '../assets/images/telefono_inteligente.png';
import robotImg from '../assets/images/robot_render.png';
import atmTicketMachineImg from '../assets/images/atm_ticket_machine_render.png';

const IguanaInspectionBay = React.lazy(() => import('./IguanaInspectionBay'));

export type FilterCategoryId =
  | 'ALL'
  | 'EXPLOSION_ONLY'
  | 'NON_EXPLOSIBLE'
  | 'ARQUITECTURA'
  | 'ENSERES'
  | 'PERSONAJES'
  | 'HISTORICO';

export type PropCategoryTag = 'ARQUITECTURA' | 'ENSERES' | 'PERSONAJES' | 'HISTORICO';

interface ArtworkProject {
  id: string;
  title: string;
  category: string;
  modelTarget: BuiltinModelId;
  image?: string;
  modelPath?: string;
  isInspectable: boolean;
  specs: {
    triangles: string;
    vertices: string;
    textures: string;
    pbrType: string;
    compression: string;
  };
  description: string;
  tags: string[];
  filterCategories: PropCategoryTag[];
  isExplosible: boolean;
}

interface GLBCardThumbnailProps {
  modelPath: string;
  title: string;
  isInspectable?: boolean;
  onInspect?: () => void;
}

/**
 * Zero-WebGL Holographic Blueprint Card.
 * Renders an isometric cyber wireframe projection in pure CSS/SVG to guarantee 0 GPU context consumption.
 */
const GLBCardThumbnail: React.FC<GLBCardThumbnailProps> = ({
  modelPath,
  title,
  isInspectable = true,
  onInspect
}) => {
  const fileName = modelPath.split('/').pop() || modelPath;

  return (
    <div
      className="relative w-full h-48 sm:h-52 overflow-hidden rounded-md border border-[#99EEFF]/25 transition-all bg-gradient-to-b from-[#0b1720] to-[#162937] flex flex-col items-center justify-center p-3 sm:p-4 pt-8 pb-7 select-none group/thumb shadow-inner"
    >
      {/* CAD Blueprint grid background */}
        <div
          className="absolute inset-0 opacity-20 [@media(hover:hover)]:group-hover/thumb:opacity-35 transition-opacity"
          style={{
            backgroundImage: `
              linear-gradient(to right, rgba(153, 238, 255, 0.2) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(153, 238, 255, 0.2) 1px, transparent 1px)
            `,
            backgroundSize: '18px 18px'
          }}
        />

      {/* Holographic Scanline sweep */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#99EEFF]/10 to-transparent opacity-0 [@media(hover:hover)]:group-hover/thumb:opacity-100 transition-opacity pointer-events-none animate-pulse" />

      {/* Corner HUD reticles */}
      <div className="absolute top-2 left-2 w-2.5 h-2.5 border-t-2 border-l-2 border-[#99EEFF]" />
      <div className="absolute top-2 right-2 w-2.5 h-2.5 border-t-2 border-r-2 border-[#99EEFF]" />
      <div className="absolute bottom-2 left-2 w-2.5 h-2.5 border-b-2 border-l-2 border-[#99EEFF]" />
      <div className="absolute bottom-2 right-2 w-2.5 h-2.5 border-b-2 border-r-2 border-[#99EEFF]" />

      {/* Holographic Wireframe 3D Isometric Mesh Icon */}
      <div className="relative z-10 flex flex-col items-center justify-center space-y-1.5 sm:space-y-2 max-w-full min-w-0">
        <div className="relative p-2 sm:p-3 rounded-xl bg-[#244156]/60 border border-[#99EEFF]/35 [@media(hover:hover)]:group-hover/thumb:border-[#99EEFF] [@media(hover:hover)]:group-hover/thumb:shadow-[0_0_20px_rgba(153,238,255,0.45)] transition-all">
          <svg className="w-9 h-9 sm:w-12 sm:h-12 text-[#99EEFF]" viewBox="0 0 48 48" fill="none">
            {/* Isometric 3D Wireframe Cube Projection */}
            <polygon points="24,4 44,14 44,34 24,44 4,34 4,14" strokeWidth="1.5" stroke="currentColor" fill="rgba(153,238,255,0.08)" />
            <line x1="24" y1="4" x2="24" y2="24" strokeWidth="1.5" stroke="currentColor" />
            <line x1="4" y1="14" x2="24" y2="24" strokeWidth="1.5" stroke="currentColor" />
            <line x1="44" y1="14" x2="24" y2="24" strokeWidth="1.5" stroke="currentColor" />
            <line x1="24" y1="24" x2="24" y2="44" strokeWidth="1.5" stroke="currentColor" />
            {/* Center core pulse */}
            <circle cx="24" cy="24" r="3" fill="#F57E00" />
            <line x1="14" y1="19" x2="34" y2="29" strokeWidth="1" strokeDasharray="2,2" stroke="#F57E00" />
          </svg>
        </div>

        <div className="text-center space-y-0.5 max-w-full min-w-0 px-1">
          <div className="text-[11px] font-heading font-bold text-white [@media(hover:hover)]:group-hover/thumb:text-[#99EEFF] transition-colors [overflow-wrap:break-word] hyphens-none leading-tight">
            {title}
          </div>
          <div className="text-[9px] font-mono-telemetry text-slate-300 tracking-wider sm:tracking-widest uppercase truncate max-w-full">
            {fileName} • 3D PBR ASSET
          </div>
        </div>
      </div>

      {/* Top right badge */}
      <div className="absolute top-2 right-3 max-w-[calc(100%-1.5rem)] px-1.5 sm:px-2 py-0.5 text-[8px] sm:text-[9px] font-mono-telemetry bg-[#0e1b24]/90 border border-[#99EEFF]/40 text-[#99EEFF] rounded flex items-center gap-1 shadow pointer-events-none">
        <Sparkles className="w-2.5 h-2.5 text-[#F57E00] shrink-0" />
        <span className="truncate">GLB NATIVO</span>
      </div>

      {/* Bottom telemetry overlay */}
      <div className="absolute bottom-2 inset-x-3 flex items-center justify-between text-[8px] font-mono-telemetry text-slate-400 pointer-events-none">
        <span className="flex items-center gap-1 text-[#99EEFF] min-w-0 truncate">
          <span className="w-1.5 h-1.5 rounded-full bg-[#99EEFF] shrink-0" />
          <span className="truncate">MODELO 3D DISPONIBLE</span>
        </span>
      </div>
    </div>
  );
};

interface IguanaPortfolioMatrixProps {
  isTheaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  isViewerExpanded?: boolean;
  onViewerExpandedChange?: (expanded: boolean) => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
}

export const IguanaPortfolioMatrix: React.FC<IguanaPortfolioMatrixProps> = ({
  isTheaterMode = false,
  onToggleTheaterMode,
  isViewerExpanded = false,
  onViewerExpandedChange,
  isMuted = false,
  onToggleMute
}) => {
  const { t, language } = useLanguage();
  const [selectedInspectModel, setSelectedInspectModel] = useState<BuiltinModelId>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('model');
      if (isBuiltinModelId(param)) return param;
    }
    return 'TERMINAL';
  });
  const [inspectRequestSeq, setInspectRequestSeq] = useState<number>(0);
  const [isCatalogExpanded, setIsCatalogExpanded] = useState<boolean>(true);
  const [selectedFilter, setSelectedFilter] = useState<FilterCategoryId>('ALL');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('model') !== selectedInspectModel) {
      url.searchParams.set('model', selectedInspectModel);
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, [selectedInspectModel]);

  const artworks: ArtworkProject[] = [
    {
      id: 'art-1',
      title: t.catalog.artworks.art1.title,
      category: t.catalog.artworks.art1.category,
      modelTarget: 'TERMINAL',
      image: telefonoInteligenteImg,
      isInspectable: true,
      specs: {
        triangles: '1,712 Tris',
        vertices: '2,128 Verts',
        textures: t.catalog.artworks.art1.textures,
        pbrType: t.catalog.artworks.art1.lighting,
        compression: 'DRACO v1.5.6 (Google CDN)'
      },
      description: t.catalog.artworks.art1.description,
      tags: ['Hardware', 'Smartphone', 'Retrofuturismo', 'Props', 'Industrial'],
      filterCategories: ['ENSERES'],
      isExplosible: true
    },
    {
      id: 'art-2',
      title: t.catalog.artworks.art2.title,
      category: t.catalog.artworks.art2.category,
      modelTarget: 'DRONE',
      image: iguanaModelImg,
      isInspectable: true,
      specs: {
        triangles: '67,924 Tris',
        vertices: '36,991 Verts',
        textures: t.catalog.artworks.art2.textures,
        pbrType: t.catalog.artworks.art2.lighting,
        compression: 'DRACO v1.5.6 (Google CDN)'
      },
      description: t.catalog.artworks.art2.description,
      tags: ['Iguana', 'Game-Ready', 'Sci-Fi', 'Props', 'Rigged'],
      filterCategories: ['PERSONAJES'],
      isExplosible: false
    },
    {
      id: 'art-3',
      title: t.catalog.artworks.art3.title,
      category: t.catalog.artworks.art3.category,
      modelTarget: 'ARCHVIZ',
      image: platoArqueologicoImg,
      isInspectable: true,
      specs: {
        triangles: '256 Tris',
        vertices: '192 Verts',
        textures: t.catalog.artworks.art3.textures,
        pbrType: t.catalog.artworks.art3.lighting,
        compression: 'DRACO v1.5.6 (Google CDN)'
      },
      description: t.catalog.artworks.art3.description,
      tags: ['Arqueología', 'Prop', 'Texturas-PBR', 'DRACO', 'Historia'],
      filterCategories: ['HISTORICO'],
      isExplosible: false
    },
    {
      id: 'art-4',
      title: t.catalog.artworks.art4.title,
      category: t.catalog.artworks.art4.category,
      modelTarget: 'FUSION_CORE',
      image: modaparfinalImg,
      isInspectable: true,
      specs: {
        triangles: '5,556 Tris',
        vertices: '7,342 Verts',
        textures: t.catalog.artworks.art4.textures,
        pbrType: t.catalog.artworks.art4.lighting,
        compression: 'DRACO v1.5.6 (Google CDN)'
      },
      description: t.catalog.artworks.art4.description,
      tags: ['ArchViz', 'Retrofuturismo', 'Apartamento', 'Modular', 'Ambientes'],
      filterCategories: ['ARQUITECTURA'],
      isExplosible: false
    },
    {
      id: 'art-5',
      title: t.catalog.artworks.art5.title,
      category: t.catalog.artworks.art5.category,
      modelTarget: 'MICROWAVE',
      image: resolveModelUrl('assets/aistudio/Screenshot__1135__6b452a48.png'),
      modelPath: 'assets/models/ftrmicrowave.glb',
      isInspectable: true,
      specs: {
        triangles: '8,960 Tris',
        vertices: '8,192 Verts',
        textures: t.catalog.artworks.art5.textures,
        pbrType: t.catalog.artworks.art5.lighting,
        compression: 'DRACO v1.5.6 (glTF-Transform)'
      },
      description: t.catalog.artworks.art5.description,
      tags: ['Sci-Fi', 'Electrodoméstico', 'Props', 'DRACO', 'PBR'],
      filterCategories: ['ENSERES'],
      isExplosible: false
    },
    {
      id: 'art-6',
      title: t.catalog.artworks.art6.title,
      category: t.catalog.artworks.art6.category,
      modelTarget: 'GARITA',
      image: resolveModelUrl('assets/aistudio/Screenshot__1138__af1faa42.png'),
      modelPath: 'assets/models/garita.glb',
      isInspectable: true,
      specs: {
        triangles: '4,976 Tris',
        vertices: '3,743 Verts',
        textures: t.catalog.artworks.art6.textures,
        pbrType: t.catalog.artworks.art6.lighting,
        compression: 'DRACO v1.5.6 (Blender I/O)'
      },
      description: t.catalog.artworks.art6.description,
      tags: ['Patrimonio', 'Garita', 'ArchViz', 'Clearcoat', 'Puerto Rico'],
      filterCategories: ['ARQUITECTURA', 'HISTORICO'],
      isExplosible: false
    },
    {
      id: 'art-7',
      title: t.catalog.artworks.art7.title,
      category: t.catalog.artworks.art7.category,
      modelTarget: 'ATM',
      image: atmTicketMachineImg,
      modelPath: 'assets/models/newatm.glb',
      isInspectable: true,
      specs: {
        triangles: '4,821 Tris',
        vertices: '4,991 Verts',
        textures: t.catalog.artworks.art7.textures,
        pbrType: t.catalog.artworks.art7.lighting,
        compression: 'DRACO v1.5.6 (3x UDIM)'
      },
      description: t.catalog.artworks.art7.description,
      tags: ['Hard Surface', 'ATM', 'Ticket Machine', 'UDIM', 'Inspeccionable'],
      filterCategories: ['ENSERES'],
      isExplosible: false
    },
    {
      id: 'art-8',
      title: t.catalog.artworks.art8.title,
      category: t.catalog.artworks.art8.category,
      modelTarget: 'ROBOT',
      image: robotImg,
      modelPath: 'assets/models/y2krobo.glb',
      isInspectable: true,
      specs: {
        triangles: '24,712 Tris',
        vertices: '44,710 Verts',
        textures: t.catalog.artworks.art8.textures,
        pbrType: t.catalog.artworks.art8.lighting,
        compression: 'Standard glTF 2.0 (6 Módulos)'
      },
      description: t.catalog.artworks.art8.description,
      tags: ['Personaje', 'Robot', 'Y2K', 'Droide', 'Explosión Modular'],
      filterCategories: ['PERSONAJES'],
      isExplosible: true
    },
    {
      id: 'art-9',
      title: t.catalog.artworks.art9.title,
      category: t.catalog.artworks.art9.category,
      modelTarget: 'FOUNTAIN',
      image: resolveModelUrl('assets/aistudio/Screenshot__1137__b1b55d1f.png'),
      modelPath: 'assets/models/mallfountain.glb',
      isInspectable: true,
      specs: {
        triangles: '844 Tris',
        vertices: '1,087 Verts',
        textures: t.catalog.artworks.art9.textures,
        pbrType: t.catalog.artworks.art9.lighting,
        compression: 'DRACO v1.5.6 (Blender I/O)'
      },
      description: t.catalog.artworks.art9.description,
      tags: ['ArchViz', 'Dead Mall', 'Fuente', 'Liminal', 'DRACO'],
      filterCategories: ['ARQUITECTURA'],
      isExplosible: false
    }
  ];

  const filterOptions: {
    id: FilterCategoryId;
    labelEs: string;
    labelEn: string;
    subEs: string;
    subEn: string;
    count: number;
  }[] = [
    {
      id: 'ALL',
      labelEs: 'Todos los Props',
      labelEn: 'All Props',
      subEs: 'Colección completa de 9 modelos 3D interactivos',
      subEn: 'Complete collection of 9 interactive 3D models',
      count: artworks.length
    },
    {
      id: 'EXPLOSION_ONLY',
      labelEs: '💥 Props de Explosión',
      labelEn: '💥 Exploded Props',
      subEs: 'Modelos con despiece interactivo 3D',
      subEn: 'Models with 3D interactive disassembly',
      count: artworks.filter((a) => a.isExplosible).length
    },
    {
      id: 'NON_EXPLOSIBLE',
      labelEs: '🛡️ No-Explosibles',
      labelEn: '🛡️ Non-Explosible',
      subEs: 'Props monolíticos & estructuras fijas',
      subEn: 'Monolithic props & solid structures',
      count: artworks.filter((a) => !a.isExplosible).length
    },
    {
      id: 'ARQUITECTURA',
      labelEs: '🏛️ Arquitectura',
      labelEn: '🏛️ Architecture',
      subEs: 'Apartamento Modular, Garita Histórica y Fuente Mall Muerto',
      subEn: 'Modular Apartment, Historic Sentry Box & Dead Mall Fountain',
      count: artworks.filter((a) => a.filterCategories.includes('ARQUITECTURA')).length
    },
    {
      id: 'ENSERES',
      labelEs: '📟 Props de Enseres',
      labelEn: '📟 Appliances & Terminal',
      subEs: 'Teléfono Inteligente, Microondas Futurista y Terminal ATM',
      subEn: 'Smartphone, Futuristic Microwave & ATM Terminal',
      count: artworks.filter((a) => a.filterCategories.includes('ENSERES')).length
    },
    {
      id: 'PERSONAJES',
      labelEs: '🤖 Personajes',
      labelEn: '🤖 Characters',
      subEs: 'Robot Mecatrónico y la Iguana',
      subEn: 'Mechatronic Robot and Iguana',
      count: artworks.filter((a) => a.filterCategories.includes('PERSONAJES')).length
    },
    {
      id: 'HISTORICO',
      labelEs: '🏺 Props Históricos y Culturales',
      labelEn: '🏺 Historical & Cultural',
      subEs: 'Plato Ceremonial Arqueológico y Garita Histórica',
      subEn: 'Ceremonial Archaeological Dish & Historic Sentry Box',
      count: artworks.filter((a) => a.filterCategories.includes('HISTORICO')).length
    }
  ];

  const filteredArtworks = artworks.filter((art) => {
    if (selectedFilter === 'ALL') return true;
    if (selectedFilter === 'EXPLOSION_ONLY') return art.isExplosible;
    if (selectedFilter === 'NON_EXPLOSIBLE') return !art.isExplosible;
    return art.filterCategories.includes(selectedFilter as PropCategoryTag);
  });

  const handleInspectArtwork = (target: BuiltinModelId) => {
    soundEngine.playClickSound();
    setSelectedInspectModel(target);
    setInspectRequestSeq((prev) => prev + 1);
    const bayEl = document.getElementById('inspection-bay');
    if (bayEl) {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      bayEl.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  };

  return (
    <div
      className={`relative ${isViewerExpanded ? 'z-50' : 'z-10'} w-full min-h-dvh-fallback text-slate-100 flex flex-col overflow-x-hidden pb-[max(6rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]`}
    >
      {/* SECTION 1: Inspection Bay (NORMAL: max-w-6xl contained; TEATRO: full-width on desktop; EXPANDIDO: fixed/native fullscreen) */}
      <section
        className={`viewer-motion w-full pt-16 sm:pt-20 pb-4 ${
          isTheaterMode ? 'px-3 sm:px-6 lg:px-0' : 'max-w-6xl mx-auto px-3 sm:px-6'
        }`}
      >
        <Suspense
          fallback={
            <div className="w-full min-h-[60dvh] bg-[#162937]/90 border-y border-[#99EEFF]/30 flex flex-col items-center justify-center gap-2 p-6 font-mono-telemetry text-xs text-[#99EEFF]">
              <span>
                {language === 'es'
                  ? 'Inicializando módulo del Visor 3D...'
                  : 'Initializing 3D Viewer module...'}
              </span>
            </div>
          }
        >
          <IguanaInspectionBay
            initialModel={selectedInspectModel}
            inspectRequestSeq={inspectRequestSeq}
            onModelChange={setSelectedInspectModel}
            onExpandedChange={onViewerExpandedChange}
            isMuted={isMuted}
            onToggleMute={onToggleMute}
            isTheaterMode={isTheaterMode}
            onToggleTheaterMode={onToggleTheaterMode}
          />
        </Suspense>
      </section>

      {/* SECTION 2: Catálogo de Producción (Obras Previas & Props) */}
      <section id="catalogo-produccion" className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-6 pb-12 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#99EEFF]/20">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono-telemetry text-[#F57E00] uppercase tracking-widest block">
                {t.catalog.badge}
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#244156] border border-[#99EEFF]/30 text-[#99EEFF] font-mono-telemetry font-bold">
                {artworks.length} {language === 'es' ? 'PROPS' : 'PROPS'}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-heading font-bold text-white mt-1">
              {t.catalog.title}
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-mono-telemetry text-slate-400 hidden md:inline">
              {t.catalog.subtitle}
            </span>

            {/* Expand / Collapse Button */}
            <button
              onClick={() => {
                soundEngine.playClickSound();
                setIsCatalogExpanded((prev) => !prev);
              }}
              className="min-h-[44px] px-3.5 py-2 bg-[#244156] hover:bg-[#1f384c] border border-[#99EEFF]/40 hover:border-[#99EEFF] text-[#99EEFF] hover:text-white rounded text-xs font-mono-telemetry font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer select-none"
              title={isCatalogExpanded ? (language === 'es' ? 'Ocultar catálogo' : 'Collapse catalog') : (language === 'es' ? 'Mostrar catálogo' : 'Expand catalog')}
            >
              <span>
                {isCatalogExpanded
                  ? (language === 'es' ? 'COLAPSAR CATÁLOGO' : 'COLLAPSE CATALOG')
                  : (language === 'es' ? 'EXPANDIR CATÁLOGO' : 'EXPAND CATALOG')}
              </span>
              <span className="px-1.5 py-0.2 bg-[#0e1b24] text-[#F57E00] rounded text-[10px] border border-[#F57E00]/40 font-bold">
                {filteredArtworks.length}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-[#F57E00] transition-transform duration-300 ${
                  isCatalogExpanded ? 'rotate-180' : 'rotate-0'
                }`}
              />
            </button>
          </div>
        </div>

        {/* EXPANDED VIEW WITH CATEGORY FILTERS & GRID */}
        {isCatalogExpanded && (
          <div className="space-y-6">
            {/* Filter Navigation Bar */}
            <div className="p-3 sm:p-4 bg-[#0e1b24]/90 border border-[#99EEFF]/25 rounded-lg space-y-3 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-300 font-mono-telemetry">
                  <Filter className="w-3.5 h-3.5 text-[#F57E00] shrink-0" />
                  <span className="text-white font-bold uppercase text-[11px] tracking-wide">
                    {language === 'es'
                      ? 'FILTRAR POR CATEGORÍA & MECÁNICA 3D:'
                      : 'FILTER BY CATEGORY & 3D MECHANICS:'}
                  </span>
                </div>
                <span className="text-[11px] font-mono-telemetry text-slate-400">
                  {language === 'es' ? 'MOSTRANDO' : 'SHOWING'}{' '}
                  <strong className="text-[#99EEFF]">{filteredArtworks.length}</strong>{' '}
                  {language === 'es' ? 'DE' : 'OF'}{' '}
                  <strong className="text-slate-300">{artworks.length}</strong>{' '}
                  {language === 'es' ? 'PROPS' : 'PROPS'}
                </span>
              </div>

              {/* Category Filter Pills (horizontal scroll on mobile, wrap on >=sm) */}
              <div className="flex flex-nowrap sm:flex-wrap gap-2 overflow-x-auto sm:overflow-visible no-scrollbar touch-pan-x pb-1 sm:pb-0 -mx-1 px-1">
                {filterOptions.map((opt) => {
                  const isActive = selectedFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => {
                        soundEngine.playClickSound();
                        setSelectedFilter(opt.id);
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded text-xs font-mono-telemetry border transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-[#F57E00] text-black font-bold border-[#F57E00] shadow-[0_0_12px_rgba(245,126,0,0.4)]'
                          : 'bg-[#162937] text-slate-300 border-[#99EEFF]/30 hover:border-[#99EEFF] hover:text-white'
                      }`}
                    >
                      <span>{language === 'es' ? opt.labelEs : opt.labelEn}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          isActive ? 'bg-black/40 text-[#99EEFF]' : 'bg-[#244156] text-[#99EEFF]'
                        }`}
                      >
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Selected Filter Subtitle Helper */}
              {selectedFilter !== 'ALL' && (
                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-telemetry text-slate-400 border-t border-[#99EEFF]/15">
                  <span className="min-w-0">
                    {language === 'es' ? 'Categoría activa: ' : 'Active category: '}
                    <strong className="text-[#99EEFF]">
                      {language === 'es'
                        ? filterOptions.find((f) => f.id === selectedFilter)?.labelEs
                        : filterOptions.find((f) => f.id === selectedFilter)?.labelEn}
                    </strong>
                    {' — '}
                    {language === 'es'
                      ? filterOptions.find((f) => f.id === selectedFilter)?.subEs
                      : filterOptions.find((f) => f.id === selectedFilter)?.subEn}
                  </span>
                  <button
                    onClick={() => {
                      soundEngine.playClickSound();
                      setSelectedFilter('ALL');
                    }}
                    className="min-h-[44px] px-2.5 py-2 inline-flex items-center text-[#F57E00] hover:underline text-xs cursor-pointer shrink-0"
                  >
                    [{language === 'es' ? 'VER TODOS LOS PROPS' : 'VIEW ALL PROPS'}]
                  </button>
                </div>
              )}
            </div>

            {/* Models Grid (1 column on < 768px, 2 columns on >= 768px) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {filteredArtworks.map((art) => (
                <div
                  key={art.id}
                  className="min-w-0 p-4 sm:p-6 bg-[#162937]/90 border border-[#99EEFF]/25 [@media(hover:hover)]:hover:border-[#99EEFF] clip-chamfer-45 transition-all duration-300 space-y-4 shadow-xl group"
                >
                  <div className="flex flex-col gap-2 sm:flex-row md:max-lg:flex-col sm:items-start sm:justify-between">
                    <div className="min-w-0 w-full sm:w-auto sm:flex-1 md:max-lg:w-full">
                      <span className="text-[11px] font-mono-telemetry text-[#99EEFF] uppercase block break-words">
                        {art.category}
                      </span>
                      <h3 className="text-lg font-heading font-bold text-white [@media(hover:hover)]:group-hover:text-[#99EEFF] transition-colors [overflow-wrap:break-word] hyphens-none text-balance leading-tight">
                        {art.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap justify-start sm:justify-end md:max-lg:justify-start shrink-0 max-w-full">
                      {art.isExplosible && (
                        <span className="px-1.5 py-0.5 text-[9px] font-mono-telemetry bg-[#F57E00]/20 border border-[#F57E00] text-[#F57E00] rounded flex items-center gap-1 font-bold">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#F57E00] animate-ping" />
                          {language === 'es' ? 'EXPLOSIÓN' : 'EXPLODE'}
                        </span>
                      )}

                      <span className="px-2 py-0.5 text-[9px] font-mono-telemetry bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 rounded font-bold flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>{language === 'es' ? 'INSPECCIONABLE' : 'INSPECTABLE'}</span>
                      </span>

                      <span className="px-2 py-0.5 text-[10px] font-mono-telemetry bg-[#244156] border border-[#99EEFF]/30 text-[#F57E00] rounded font-bold">
                        {art.specs.triangles}
                      </span>
                    </div>
                  </div>

                  {art.image ? (
                    <div className="relative w-full h-48 sm:h-56 overflow-hidden rounded-md border border-[#99EEFF]/25 [@media(hover:hover)]:group-hover:border-[#99EEFF]/50 transition-all bg-[#0a1219] shadow-inner select-none">
                      <img
                        src={art.image}
                        alt={art.title}
                        className="w-full h-full object-cover object-center [@media(hover:hover)]:group-hover:scale-105 transition-transform duration-500"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#162937]/80 via-transparent to-transparent pointer-events-none" />

                      {/* HUD reticles on corners */}
                      <div className="absolute top-2 left-2 w-2 h-2 border-t border-l border-[#99EEFF]" />
                      <div className="absolute top-2 right-2 w-2 h-2 border-t border-r border-[#99EEFF]" />

                      {/* Corner Badge */}
                      <div className="absolute bottom-2 right-2.5 max-w-[calc(100%-1.25rem)] px-1.5 sm:px-2 py-0.5 text-[8px] sm:text-[9px] font-mono-telemetry bg-[#0e1b24]/90 border border-[#99EEFF]/50 text-[#99EEFF] rounded flex items-center gap-1 shadow-md pointer-events-none">
                        <Sparkles className="w-2.5 h-2.5 text-[#F57E00] shrink-0" />
                        <span className="truncate">{language === 'es' ? 'RENDER REAL' : 'REAL RENDER'}</span>
                      </div>
                    </div>
                  ) : art.modelPath ? (
                    <GLBCardThumbnail
                      modelPath={art.modelPath}
                      title={art.title}
                    />
                  ) : null}

                  <p className="text-xs text-slate-300 leading-relaxed font-sans min-w-0 [overflow-wrap:break-word]">
                    {art.description}
                  </p>

                  {/* Technical Specs Grid */}
                  <div className="p-3 bg-[#0e1b24]/80 border border-[#99EEFF]/15 rounded-lg grid grid-cols-1 min-[400px]:grid-cols-2 gap-2 text-[11px] font-mono-telemetry">
                    <div className="min-w-0 break-words">
                      <span className="text-slate-500 block text-[10px]">{language === 'es' ? 'Geometría / Tris' : 'Geometry / Tris'}</span>
                      <span className="text-[#F57E00] font-bold">{art.specs.triangles}</span>
                    </div>
                    <div className="min-w-0 break-words">
                      <span className="text-slate-500 block text-[10px]">{language === 'es' ? 'Topología / Vértices' : 'Topology / Vertices'}</span>
                      <span className="text-[#99EEFF] font-bold">{art.specs.vertices}</span>
                    </div>
                    <div className="min-w-0 break-words">
                      <span className="text-slate-500 block text-[10px]">{t.catalog.specsTextures}</span>
                      <span className="text-slate-200">{art.specs.textures}</span>
                    </div>
                    <div className="min-w-0 break-words">
                      <span className="text-slate-500 block text-[10px]">{t.catalog.specsLighting}</span>
                      <span className="text-slate-200">{art.specs.pbrType}</span>
                    </div>
                    <div className="col-span-1 min-[400px]:col-span-2 min-w-0 break-words">
                      <span className="text-slate-500 block text-[10px]">{t.catalog.specsCompression}</span>
                      <span className="text-emerald-400">{art.specs.compression}</span>
                    </div>
                    <div className="col-span-1 min-[400px]:col-span-2 min-w-0 pt-1 border-t border-[#99EEFF]/10 flex flex-col items-start sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1 text-[10px]">
                      <span className="text-slate-400">{language === 'es' ? 'Estado en Entorno 3D:' : '3D Environment Status:'}</span>
                      <span className="text-emerald-400 font-bold flex items-center gap-1 min-w-0 break-words">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        <span>{language === 'es' ? 'Disponible en Inspection Bay' : 'Available in Inspection Bay'}</span>
                      </span>
                    </div>
                  </div>

                  {/* Action button: Test in Inspection Bay */}
                  <div className="flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between sm:flex-wrap gap-3 pt-2">
                    <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
                      {art.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2 py-0.5 text-[10px] bg-[#244156] text-slate-300 rounded font-mono-telemetry"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>

                    <button
                      onClick={() => handleInspectArtwork(art.modelTarget)}
                      className="min-h-[44px] w-full justify-center sm:w-auto px-4 py-2 bg-[#99EEFF] hover:bg-white text-black font-heading font-bold text-xs rounded flex items-center gap-1.5 transition-all shadow-md [@media(hover:hover)]:group-hover:shadow-[0_0_15px_rgba(153,238,255,0.6)] shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-black" />
                      <span>{t.catalog.inspectBtn}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {filteredArtworks.length === 0 && (
              <div className="p-8 sm:p-12 text-center bg-[#0e1b24]/60 border border-[#99EEFF]/20 rounded-lg space-y-3">
                <Box className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-sm font-heading text-slate-300">
                  {language === 'es'
                    ? 'No se encontraron modelos con el filtro seleccionado.'
                    : 'No models found matching the selected filter.'}
                </p>
                <button
                  onClick={() => setSelectedFilter('ALL')}
                  className="min-h-[44px] px-4 py-2 bg-[#244156] text-[#99EEFF] text-xs font-mono-telemetry rounded border border-[#99EEFF]/30 hover:border-[#99EEFF] cursor-pointer"
                >
                  {language === 'es' ? 'Mostrar todos' : 'Show all'}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* SECTION 3: Nombre, Información, Manifiesto Profesional & Red de Conectividad */}
      <section id="identity-hub" className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-12 space-y-12 border-t border-[#99EEFF]/15">
        {/* Title, Logo & Location Tags */}
        <div className="flex flex-col space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="px-3 py-1 bg-[#F57E00]/20 border border-[#F57E00]/40 text-[#F57E00] text-xs font-mono-telemetry clip-tag-chamfer font-semibold">
              IGUANANET V2026.5
            </span>
            <span className="px-3 py-1 bg-[#162937] border border-[#99EEFF]/40 text-[#99EEFF] text-xs font-mono-telemetry clip-tag-chamfer font-semibold">
              IGUANA3D STUDIO
            </span>
            <span className="text-slate-400 font-mono-telemetry text-xs hidden sm:inline">
              {t.identityHub.location}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl sm:text-5xl lg:text-6xl font-heading font-black tracking-tight text-white">
                LUIS CASANOVA
              </h1>
              <p className="text-lg sm:text-xl font-heading text-[#99EEFF] font-semibold tracking-wide mt-1">
                {t.identityHub.role}
              </p>
            </div>
            {/* Logo */}
            <div className="flex items-center">
              <img
                src={logoFull}
                alt="IguanaNet Official Logo"
                loading="lazy"
                className="h-14 sm:h-20 w-auto max-w-full sm:max-w-[420px] object-contain filter drop-shadow-[0_0_18px_rgba(153,238,255,0.45)]"
              />
            </div>
          </div>
        </div>

        {/* Integrated Mandatory Elevator Pitch Box */}
        <div className="relative p-5 sm:p-8 bg-[#162937]/90 backdrop-blur-xl border-2 border-[#99EEFF]/40 clip-chamfer-45 shadow-[0_0_40px_rgba(36,65,86,0.6)]">
          <div className="flex flex-col lg:flex-row items-center justify-between gap-6">
            <div className="flex items-start gap-4 flex-1 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#244156] border border-[#99EEFF]/40 flex items-center justify-center shrink-0 mt-1">
                <Terminal className="w-5 h-5 text-[#F57E00]" />
              </div>

              <div className="space-y-4 min-w-0">
                <span className="text-xs font-mono-telemetry text-[#F57E00] tracking-widest uppercase">
                  {t.identityHub.manifestoBadge}
                </span>
                <blockquote className="text-base sm:text-lg text-slate-100 font-sans leading-relaxed border-l-2 border-[#F57E00] pl-4 italic">
                  {t.identityHub.manifestoText}
                </blockquote>
              </div>
            </div>

            {/* Iguana 3D Model Display Card */}
            <div className="w-full lg:w-72 xl:w-80 shrink-0 flex items-center justify-center p-3 bg-[#0e1b24]/80 border border-[#99EEFF]/30 rounded-lg clip-chamfer-45 overflow-hidden shadow-inner group">
              <img
                src={iguanaModelImg}
                alt="Iguana 3D Model"
                loading="lazy"
                className="w-full h-auto max-h-48 object-contain filter drop-shadow-[0_0_15px_rgba(153,238,255,0.4)] [@media(hover:hover)]:group-hover:scale-105 transition-transform duration-500"
              />
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: Trajectory Matrix & Roadmap - Iguana3D Vision */}
      <section id="trajectory-matrix" className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-16 space-y-12">
        {/* Section Header */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-[#F57E00] clip-tag-chamfer" />
            <span className="text-xs font-mono-telemetry text-[#F57E00] uppercase tracking-widest font-semibold">
              {t.roadmap.badge}
            </span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-heading font-black text-white">
            {t.roadmap.title}
          </h2>
        </div>

        {/* Mandatory Mission Statement Quote */}
        <div className="p-5 sm:p-8 bg-[#162937]/90 backdrop-blur-xl border-l-4 border-[#F57E00] border-y border-r border-[#99EEFF]/20 clip-chamfer-45 shadow-xl space-y-3">
          <span className="text-xs font-mono-telemetry text-[#99EEFF] tracking-wider uppercase block">
            {t.roadmap.missionBadge}
          </span>
          <blockquote className="text-base sm:text-xl font-heading text-white leading-relaxed font-semibold">
            {t.roadmap.missionQuote}
          </blockquote>
          <span className="text-xs font-mono-telemetry text-slate-400 block pt-1">
            {t.roadmap.missionAuthor}
          </span>
        </div>

        {/* Futuristic Gantt / Flowchart Timeline */}
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#99EEFF]/20 text-xs font-mono-telemetry text-slate-400">
            <span className="text-[#99EEFF]">{t.roadmap.timelineTitle}</span>
            <span>{t.roadmap.timelineVersion}</span>
          </div>

          <div className="space-y-6">
            {/* Phase 1 */}
            <div className="relative p-6 bg-[#162937]/80 border-2 border-emerald-500/50 clip-chamfer-45 shadow-[0_0_25px_rgba(16,185,129,0.2)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-heading font-bold flex items-center justify-center text-xs">
                    01
                  </span>
                  <div>
                    <span className="text-[10px] font-mono-telemetry text-emerald-400 tracking-wider">
                      {t.roadmap.phase1.tag}
                    </span>
                    <h3 className="text-lg font-heading font-bold text-white">
                      {t.roadmap.phase1.title}
                    </h3>
                  </div>
                </div>

                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full text-xs font-mono-telemetry font-bold">
                  {t.roadmap.phase1.status}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-sans">
                {t.roadmap.phase1.description}
              </p>

              {/* Gantt Milestone Bar */}
              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-[11px] font-mono-telemetry text-slate-400">
                  <span>{language === 'es' ? 'Hito: Visor WebGL + PBR RoomEnvironment' : 'Milestone: WebGL Viewer + PBR RoomEnvironment'}</span>
                  <span className="text-emerald-400 font-bold">{language === 'es' ? '100% CUMPLIDO' : '100% ACHIEVED'}</span>
                </div>
                <div className="w-full h-2.5 bg-[#0e1b24] rounded-full overflow-hidden border border-emerald-500/30">
                  <div className="h-full bg-gradient-to-r from-emerald-500 to-[#99EEFF] w-full" />
                </div>
              </div>
            </div>

            {/* Phase 2 */}
            <div className="relative p-6 bg-[#162937]/80 border-2 border-[#F57E00]/60 clip-chamfer-45 shadow-[0_0_25px_rgba(245,126,0,0.2)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded bg-[#F57E00]/20 border border-[#F57E00]/40 text-[#F57E00] font-heading font-bold flex items-center justify-center text-xs">
                    02
                  </span>
                  <div>
                    <span className="text-[10px] font-mono-telemetry text-[#F57E00] tracking-wider">
                      {t.roadmap.phase2.tag}
                    </span>
                    <h3 className="text-lg font-heading font-bold text-white">
                      {t.roadmap.phase2.title}
                    </h3>
                  </div>
                </div>

                <span className="px-3 py-1 bg-[#F57E00]/20 text-[#F57E00] border border-[#F57E00]/40 rounded-full text-xs font-mono-telemetry font-bold animate-pulse">
                  {t.roadmap.phase2.status}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-sans">
                {t.roadmap.phase2.description}
              </p>

              {/* Gantt Milestone Bar */}
              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-[11px] font-mono-telemetry text-slate-400">
                  <span>{language === 'es' ? 'Hito: Pipeline de Assets AAA + Alianzas Indie' : 'Milestone: AAA Asset Pipeline & Indie Alliances'}</span>
                  <span className="text-[#F57E00] font-bold">{language === 'es' ? '65% EN CURSO' : '65% IN PROGRESS'}</span>
                </div>
                <div className="w-full h-2.5 bg-[#0e1b24] rounded-full overflow-hidden border border-[#F57E00]/30">
                  <div className="h-full bg-gradient-to-r from-[#F57E00] to-[#99EEFF] w-[65%]" />
                </div>
              </div>
            </div>

            {/* Phase 3 */}
            <div className="relative p-6 bg-[#162937]/80 border-2 border-[#99EEFF]/40 clip-chamfer-45 shadow-[0_0_25px_rgba(153,238,255,0.15)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded bg-[#99EEFF]/20 border border-[#99EEFF]/40 text-[#99EEFF] font-heading font-bold flex items-center justify-center text-xs">
                    03
                  </span>
                  <div>
                    <span className="text-[10px] font-mono-telemetry text-[#99EEFF] tracking-wider">
                      {t.roadmap.phase3.tag}
                    </span>
                    <h3 className="text-lg font-heading font-bold text-white">
                      {t.roadmap.phase3.title}
                    </h3>
                  </div>
                </div>

                <span className="px-3 py-1 bg-[#244156] text-[#99EEFF] border border-[#99EEFF]/40 rounded-full text-xs font-mono-telemetry font-bold">
                  {t.roadmap.phase3.status}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-sans">
                {t.roadmap.phase3.description}
              </p>

              {/* Gantt Milestone Bar */}
              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-[11px] font-mono-telemetry text-slate-400">
                  <span>{language === 'es' ? 'Hito: Estudio de Desarrollo Visual Puerto Rico' : 'Milestone: Puerto Rico Visual Development Studio'}</span>
                  <span className="text-[#99EEFF] font-bold">{language === 'es' ? 'PLANIFICACIÓN ACTIVA' : 'ACTIVE PLANNING'}</span>
                </div>
                <div className="w-full h-2.5 bg-[#0e1b24] rounded-full overflow-hidden border border-[#99EEFF]/30">
                  <div className="h-full bg-gradient-to-r from-[#244156] to-[#99EEFF] w-[25%]" />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Contact & Collaboration Footer Box */}
        <div className="p-6 bg-gradient-to-r from-[#162937] via-[#244156] to-[#162937] border border-[#99EEFF]/40 clip-chamfer-45 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="font-heading font-bold text-white text-base">
              {language === 'es'
                ? '¿Listo para colaborar en mis o tus próximos proyectos?'
                : 'Ready to collaborate on upcoming projects?'}
            </h4>
            <p className="text-xs text-slate-300 font-sans">
              {language === 'es'
                ? 'Inspecciona los modelos en tiempo real en el Inspection Bay o conecta directamente para cotizaciones y dirección artística.'
                : 'Inspect models live in the Inspection Bay or connect directly for quotes and artistic direction.'}
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <a
              href="https://mail.google.com/mail/?view=cm&fs=1&to=luis.e.a.fontanez.casanova@gmail.com"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-4 py-2.5 bg-gradient-to-r from-[#EA4335] to-[#c5221f] hover:from-[#d93025] hover:to-[#b31412] text-white font-heading font-bold text-xs rounded transition-all shadow-[0_0_15px_rgba(234,67,53,0.4)] flex items-center gap-2"
              title="Redactar mensaje en Gmail a luis.e.a.fontanez.casanova@gmail.com"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{language === 'es' ? 'Redactar en Gmail' : 'Compose in Gmail'}</span>
            </a>
          </div>
        </div>

        {/* Retro-Illuminated Social & Credentials Links (Red de Conectividad) */}
        <div className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#99EEFF]/20">
            <span className="text-xs font-mono-telemetry text-[#99EEFF] uppercase tracking-wider">
              {t.identityHub.connectivityBadge}
            </span>
            <span className="text-xs font-mono-telemetry text-slate-400">
              {t.identityHub.connectivitySub}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* ArtStation */}
            <a
              href="https://www.artstation.com/theoldlegion"
              target="_blank"
              rel="noreferrer"
              className="group p-4 bg-[#162937]/80 hover:bg-[#1f384c] border border-[#99EEFF]/30 hover:border-[#99EEFF] clip-chamfer-45 transition-all duration-300 shadow-lg hover:shadow-[0_0_25px_rgba(153,238,255,0.35)] flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#0e1b24] border border-[#99EEFF]/40 rounded flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Globe className="w-5 h-5 text-[#99EEFF]" />
                </div>
                <div>
                  <h4 className="font-heading font-bold text-white text-sm group-hover:text-[#99EEFF] transition-colors">
                    ARTSTATION
                  </h4>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#99EEFF] group-hover:translate-x-0.5 transition-transform" />
            </a>

            {/* LinkedIn */}
            <a
              href="https://www.linkedin.com/in/luis-e-a-font%C3%A1nez-casanova-b1a9272a5/"
              target="_blank"
              rel="noreferrer"
              className="group p-4 bg-[#162937]/80 hover:bg-[#1f384c] border border-[#99EEFF]/30 hover:border-[#99EEFF] clip-chamfer-45 transition-all duration-300 shadow-lg hover:shadow-[0_0_25px_rgba(153,238,255,0.35)] flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#0e1b24] border border-[#99EEFF]/40 rounded flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Award className="w-5 h-5 text-[#99EEFF]" />
                </div>
                <div>
                  <h4 className="font-heading font-bold text-white text-sm group-hover:text-[#99EEFF] transition-colors">
                    LINKEDIN
                  </h4>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#99EEFF] group-hover:translate-x-0.5 transition-transform" />
            </a>

            {/* Instagram */}
            <a
              href="https://www.instagram.com/iguana3dart/?hl=es"
              target="_blank"
              rel="noreferrer"
              className="group p-4 bg-[#162937]/80 hover:bg-[#1f384c] border border-[#F57E00]/40 hover:border-[#F57E00] clip-chamfer-45 transition-all duration-300 shadow-lg hover:shadow-[0_0_25px_rgba(245,126,0,0.35)] flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#0e1b24] border border-[#F57E00]/40 rounded flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Sparkles className="w-5 h-5 text-[#F57E00]" />
                </div>
                <div>
                  <h4 className="font-heading font-bold text-white text-sm group-hover:text-[#F57E00] transition-colors">
                    INSTAGRAM
                  </h4>
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-[#F57E00] group-hover:translate-x-0.5 transition-transform" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};

export default IguanaPortfolioMatrix;
