/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Fictional Client Brief Scenarios & Artist Optimization Diagnostics
 *
 * IMPORTANT: All 4 scenarios in this module are strictly FICTIONAL training/demo briefs
 * created to showcase technical 3D optimization trade-offs. They do NOT represent real clients.
 */

import {
  AUDIT_PROFILES,
  AuditBudgetProfile,
  AuditProfileId,
  BYTES_PER_MB
} from './audit/profiles';
import {
  AssetAuditMetrics,
  AuditCriterionStatus,
  AuditEvaluation,
  evaluate
} from './audit/evaluate';

export type ClientBriefId =
  | 'mobile_arcade_atm'
  | 'archviz_web_walkthrough'
  | 'ar_product_twin'
  | 'lightweight_ad_banner';

export type BriefModelKey =
  | 'TERMINAL'
  | 'DRONE'
  | 'ARCHVIZ'
  | 'FUSION_CORE'
  | 'MICROWAVE'
  | 'GARITA'
  | 'ATM'
  | 'ROBOT'
  | 'FOUNTAIN';

export interface ClientBriefScenario {
  id: ClientBriefId;
  /** Explicit guard ensuring briefs are always flagged as fictional demo scenarios */
  isFictional: true;
  fictionalTagEs: string;
  fictionalTagEn: string;
  titleEs: string;
  titleEn: string;
  sectorEs: string;
  sectorEn: string;
  contextEs: string;
  contextEn: string;
  usageNoteEs: string;
  usageNoteEn: string;
  /** Mapped Khronos baseline profile ID when sharing URL state (?profile=) */
  referenceProfileId: AuditProfileId;
  /** Budget limits evaluated by evaluate() (may customize limits beyond baseline presets) */
  budgetProfile: AuditBudgetProfile<ClientBriefId>;
  /** Suggested catalog models to test against this brief */
  suggestedModelIds: readonly BriefModelKey[];
}

export type BriefCriterionKey =
  | 'fileSizeBytes'
  | 'triangles'
  | 'drawCalls'
  | 'maxTextureResolution'
  | 'gltfErrors';

export interface BriefDiagnosticItem {
  criterion: BriefCriterionKey;
  status: AuditCriterionStatus;
  measuredLabelEs: string;
  measuredLabelEn: string;
  limitLabelEs: string;
  limitLabelEn: string;
  causeEs: string;
  causeEn: string;
  artistFixEs: string;
  artistFixEn: string;
}

export type BriefVerdict = 'compliant' | 'non_compliant' | 'pending';

export interface BriefEvaluationSummary {
  briefId: ClientBriefId;
  verdict: BriefVerdict;
  hasWarnings: boolean;
  evaluation: AuditEvaluation<ClientBriefId>;
  diagnostics: BriefDiagnosticItem[];
  unmeasuredCriteria: BriefCriterionKey[];
}

export const CLIENT_BRIEFS: readonly ClientBriefScenario[] = [
  {
    id: 'mobile_arcade_atm',
    isFictional: true,
    fictionalTagEs: 'ESCENARIO FICTICIO 01 · SIMULACIÓN DE DEMO',
    fictionalTagEn: 'FICTIONAL SCENARIO 01 · DEMO SIMULATION',
    titleEs: 'ATM Urbano para Juego Móvil',
    titleEn: 'Urban ATM for Mobile Game',
    sectorEs: 'Estudio Móvil Simulado · Prop Interactivo en Calle (60 FPS)',
    sectorEn: 'Simulated Mobile Studio · Interactive Street Prop (60 FPS)',
    contextEs:
      'Escenario ficticio: Un equipo indie de acción urbana necesita integrar una terminal ATM interactiva en niveles cargados sobre teléfonos Android/iOS de gama media, descargada al vuelo sin penalizar la tasa de cuadros.',
    contextEn:
      'Fictional scenario: An indie urban-action team needs an interactive ATM terminal inside city levels running at 60 FPS on mid-range mobile devices, streamed on demand without frame-time spikes.',
    usageNoteEs:
      'Presupuesto personalizado estricto (1.5 MB, 25k tris, objetivo <4 / máx. 15 draw calls, texturas ≤1024 px). Pensado para evitar cuellos de botella por múltiples UDIMs o materiales separados en GPU móvil.',
    usageNoteEn:
      'Strict custom mobile budget (1.5 MB, 25k tris, target <4 / max 15 draw calls, textures ≤1024 px). Designed to avoid GPU stalls from separate UDIM sets or fragmented materials on mobile.',
    referenceProfileId: 'web_planner',
    budgetProfile: {
      id: 'mobile_arcade_atm',
      labelEs: 'Brief Móvil Custom (ATM Urbano)',
      labelEn: 'Custom Mobile Brief (Urban ATM)',
      descriptionEs: 'Límite simulado juego móvil · 1.5 MB / 25k tris / 1024 px',
      descriptionEn: 'Simulated mobile game budget · 1.5 MB / 25k tris / 1024 px',
      maxFileBytes: 1.5 * BYTES_PER_MB,
      maxTriangles: 25_000,
      targetDrawCalls: 4,
      maxDrawCalls: 15,
      maxTextureResolution: 1024
    },
    suggestedModelIds: ['ATM', 'TERMINAL']
  },
  {
    id: 'archviz_web_walkthrough',
    isFictional: true,
    fictionalTagEs: 'ESCENARIO FICTICIO 02 · SIMULACIÓN DE DEMO',
    fictionalTagEn: 'FICTIONAL SCENARIO 02 · DEMO SIMULATION',
    titleEs: 'Prop de ArchViz para Recorrido Web',
    titleEn: 'ArchViz Prop for Web Walkthrough',
    sectorEs: 'Despacho Arquitectónico Simulado · Tour Multi-Objeto WebGL',
    sectorEn: 'Simulated Architecture Firm · Multi-Asset WebGL Tour',
    contextEs:
      'Escenario ficticio: Una plataforma inmobiliaria interactiva mostrará un pabellón modular o pieza de patrimonio junto a decenas de luminarias y muebles simultáneos dentro de una misma escena WebGL.',
    contextEn:
      'Fictional scenario: An interactive architectural platform will showcase a modular pavilion or heritage piece alongside dozens of simultaneous interior props inside one shared WebGL walkthrough.',
    usageNoteEs:
      'Alineado al perfil Khronos Web Planner (1 MB, 40k tris, objetivo <5 / máx. 50 draw calls, 1024 px). Cada activo debe dejar margen suficiente de VRAM y ancho de banda para el resto del recorrido.',
    usageNoteEn:
      'Aligned with Khronos Web Planner guidelines (1 MB, 40k tris, target <5 / max 50 draw calls, 1024 px). Each asset must reserve VRAM and bandwidth headroom for neighboring scene objects.',
    referenceProfileId: 'web_planner',
    budgetProfile: {
      ...AUDIT_PROFILES.web_planner,
      id: 'archviz_web_walkthrough',
      labelEs: 'Brief ArchViz Web (Perfil Web Planner)',
      labelEn: 'ArchViz Web Brief (Web Planner Profile)'
    },
    suggestedModelIds: ['FUSION_CORE', 'GARITA', 'FOUNTAIN', 'ARCHVIZ']
  },
  {
    id: 'ar_product_twin',
    isFictional: true,
    fictionalTagEs: 'ESCENARIO FICTICIO 03 · SIMULACIÓN DE DEMO',
    fictionalTagEn: 'FICTIONAL SCENARIO 03 · DEMO SIMULATION',
    titleEs: 'Gemelo Digital de Producto para AR',
    titleEn: 'Product Digital Twin for AR',
    sectorEs: 'Catálogo WebAR Simulado · Inspección Solitaria a Escala Real',
    sectorEn: 'Simulated WebAR Catalog · 1:1 Solo Product Inspection',
    contextEs:
      'Escenario ficticio: Una tienda de electrónica industrial quiere colocar un electrodoméstico o dispositivo portátil a escala 1:1 sobre la mesa del usuario mediante AR móvil sin requerir descarga de app nativa.',
    contextEn:
      'Fictional scenario: An industrial hardware storefront wants shoppers to place an appliance or handheld device in 1:1 mobile AR right from the browser with zero native app install.',
    usageNoteEs:
      'Alineado al perfil Khronos Web / AR Producto Único (3 MB, 150k tris, máx. 500 draw calls, 2048 px). Tolera mayor nitidez de textura PBR cercana siempre que el GLB pese menos de 3 MB y pase gltf-validator.',
    usageNoteEn:
      'Aligned with Khronos Web / AR Single Product guidelines (3 MB, 150k tris, max 500 draw calls, 2048 px). Allows sharper close-up PBR maps provided file size stays under 3 MB with 0 glTF errors.',
    referenceProfileId: 'web_ar_single',
    budgetProfile: {
      ...AUDIT_PROFILES.web_ar_single,
      id: 'ar_product_twin',
      labelEs: 'Brief Gemelo Digital AR (Producto Único)',
      labelEn: 'AR Digital Twin Brief (Single Product)'
    },
    suggestedModelIds: ['TERMINAL', 'MICROWAVE']
  },
  {
    id: 'lightweight_ad_banner',
    isFictional: true,
    fictionalTagEs: 'ESCENARIO FICTICIO 04 · SIMULACIÓN DE DEMO',
    fictionalTagEn: 'FICTIONAL SCENARIO 04 · DEMO SIMULATION',
    titleEs: 'Mascota o Droide para Banner 3D Web',
    titleEn: 'Mascot or Droid for 3D Web Banner',
    sectorEs: 'Campaña Display Simulada · Carga Instantánea en Redes Móviles',
    sectorEn: 'Simulated Display Campaign · Instant Load on Mobile Data',
    contextEs:
      'Escenario ficticio: Un portal editorial insertará un módulo 3D interactivo de personaje o escultura dentro de un banner ligero con presupuesto estricto de transferencia inicial inferior a medio megabyte.',
    contextEn:
      'Fictional scenario: An editorial portal will embed an interactive 3D character or sculpture module inside a lightweight banner slot enforcing a strict sub-half-megabyte payload budget.',
    usageNoteEs:
      'Alineado al perfil Khronos Banner Ligero (0.5 MB, 30k tris, objetivo <5 / máx. 100 draw calls, 512 px). Exige optimización agresiva de peso, mallas low-poly con baked normals y mapas 512 px.',
    usageNoteEn:
      'Aligned with Khronos Lightweight Banner guidelines (0.5 MB, 30k tris, target <5 / max 100 draw calls, 512 px). Demands aggressive compression, baked low-poly geometry, and 512 px textures.',
    referenceProfileId: 'banner',
    budgetProfile: {
      ...AUDIT_PROFILES.banner,
      id: 'lightweight_ad_banner',
      labelEs: 'Brief Banner 3D Ultraligero (0.5 MB)',
      labelEn: 'Lightweight 3D Banner Brief (0.5 MB)'
    },
    suggestedModelIds: ['ROBOT', 'DRONE']
  }
];

export const CLIENT_BRIEFS_BY_ID: Record<ClientBriefId, ClientBriefScenario> = {
  mobile_arcade_atm: CLIENT_BRIEFS[0],
  archviz_web_walkthrough: CLIENT_BRIEFS[1],
  ar_product_twin: CLIENT_BRIEFS[2],
  lightweight_ad_banner: CLIENT_BRIEFS[3]
};

export const isClientBriefId = (value: string | null | undefined): value is ClientBriefId => {
  return (
    value === 'mobile_arcade_atm' ||
    value === 'archviz_web_walkthrough' ||
    value === 'ar_product_twin' ||
    value === 'lightweight_ad_banner'
  );
};

const formatMb = (bytes: number): string => `${(bytes / BYTES_PER_MB).toFixed(2)} MB`;

export function evaluateClientBrief(
  brief: ClientBriefScenario,
  metrics: AssetAuditMetrics
): BriefEvaluationSummary {
  const evaluation = evaluate(brief.budgetProfile, metrics);
  const { criteria } = evaluation;
  const diagnostics: BriefDiagnosticItem[] = [];
  const unmeasuredCriteria: BriefCriterionKey[] = [];

  // 1. Peso de archivo
  if (criteria.fileSizeBytes.status === 'unknown') {
    unmeasuredCriteria.push('fileSizeBytes');
  } else if (criteria.fileSizeBytes.status === 'fail' && criteria.fileSizeBytes.value !== null) {
    const valMb = formatMb(criteria.fileSizeBytes.value);
    const limitMb = formatMb(criteria.fileSizeBytes.limit);
    diagnostics.push({
      criterion: 'fileSizeBytes',
      status: 'fail',
      measuredLabelEs: valMb,
      measuredLabelEn: valMb,
      limitLabelEs: `≤ ${limitMb}`,
      limitLabelEn: `≤ ${limitMb}`,
      causeEs: `El archivo pesa ${valMb} y supera el tope de ${limitMb} exigido por el escenario "${brief.titleEs}".`,
      causeEn: `File size is ${valMb}, exceeding the ${limitMb} ceiling required for "${brief.titleEn}".`,
      artistFixEs:
        'Aplicar compresión geométrica Draco (nivel 6–8) en Blender/gltf-transform, convertir texturas PNG/JPG a WebP o KTX2 (BasisU) y eliminar atributos de vértice o UVs no usados.',
      artistFixEn:
        'Apply Draco mesh compression (level 6–8) in Blender/gltf-transform, transcode PNG/JPG textures to WebP or KTX2 (BasisU), and strip unused UV channels or vertex attributes.'
    });
  }

  // 2. Triángulos
  if (criteria.triangles.status === 'unknown') {
    unmeasuredCriteria.push('triangles');
  } else if (criteria.triangles.status === 'fail' && criteria.triangles.value !== null) {
    const val = criteria.triangles.value.toLocaleString();
    const limit = criteria.triangles.limit.toLocaleString();
    diagnostics.push({
      criterion: 'triangles',
      status: 'fail',
      measuredLabelEs: `${val} tris`,
      measuredLabelEn: `${val} tris`,
      limitLabelEs: `≤ ${limit} tris`,
      limitLabelEn: `≤ ${limit} tris`,
      causeEs: `La malla renderiza ${val} triángulos, por encima del presupuesto máximo de ${limit}.`,
      causeEn: `Mesh renders ${val} triangles, exceeding the ${limit} triangle budget.`,
      artistFixEs:
        'Retopologizar o aplicar Decimate planar/collapse preservando silueta, y hornear (bake) biseles, tornillos y micro-relieves desde el modelo high-poly hacia el normal map.',
      artistFixEn:
        'Retopologize or apply silhouette-preserving decimation, and bake dense bevels, bolts, and micro-detail from high-poly onto a clean normal map.'
    });
  }

  // 3. Draw Calls
  if (criteria.drawCalls.status === 'unknown') {
    unmeasuredCriteria.push('drawCalls');
  } else if (
    (criteria.drawCalls.status === 'fail' || criteria.drawCalls.status === 'warn') &&
    criteria.drawCalls.value !== null
  ) {
    const val = criteria.drawCalls.value;
    const target = criteria.drawCalls.target ?? criteria.drawCalls.limit;
    const max = criteria.drawCalls.limit;
    const isFail = criteria.drawCalls.status === 'fail';
    diagnostics.push({
      criterion: 'drawCalls',
      status: criteria.drawCalls.status,
      measuredLabelEs: `${val} calls`,
      measuredLabelEn: `${val} calls`,
      limitLabelEs: `< ${target} (máx. ${max})`,
      limitLabelEn: `< ${target} (max ${max})`,
      causeEs: isFail
        ? `Genera ${val} draw calls, superando incluso el máximo tolerable de ${max} llamadas GPU.`
        : `Genera ${val} draw calls: cumple debajo del máximo (${max}), pero supera el objetivo óptimo (< ${target}).`,
      causeEn: isFail
        ? `Issues ${val} draw calls, exceeding the hard upper limit of ${max} GPU calls.`
        : `Issues ${val} draw calls: within the hard max (${max}), but above the optimal target (< ${target}).`,
      artistFixEs:
        'Unir piezas estáticas que comparten material (Join / Mesh Merge), consolidar UDIMs o múltiples slots PBR en un único atlas de textura y evitar transparencias fragmentadas innecesarias.',
      artistFixEn:
        'Merge static sub-meshes sharing shaders, consolidate UDIM tiles or fragmented PBR slots into a unified texture atlas, and minimize separate transparent materials.'
    });
  }

  // 4. Resolución máxima de texturas
  if (criteria.maxTextureResolution.status === 'unknown') {
    unmeasuredCriteria.push('maxTextureResolution');
  } else if (
    criteria.maxTextureResolution.status === 'fail' &&
    criteria.maxTextureResolution.value !== null
  ) {
    const valPx = `${criteria.maxTextureResolution.value} px`;
    const limitPx = `${criteria.maxTextureResolution.limit} px`;
    diagnostics.push({
      criterion: 'maxTextureResolution',
      status: 'fail',
      measuredLabelEs: valPx,
      measuredLabelEn: valPx,
      limitLabelEs: `≤ ${limitPx}`,
      limitLabelEn: `≤ ${limitPx}`,
      causeEs: `La textura más grande alcanza ${valPx}, excediendo el máximo permitido de ${limitPx}.`,
      causeEn: `Largest texture reaches ${valPx}, exceeding the ${limitPx} maximum limit.`,
      artistFixEs: `Reescalar mapas BaseColor/Normal/ORM a un máximo de ${limitPx}, empaquetar Occlusion/Roughness/Metalness (ORM) en canales RGB compartidos y reutilizar UV shells simétricas.`,
      artistFixEn: `Downscale BaseColor/Normal/ORM maps to at most ${limitPx}, channel-pack Occlusion/Roughness/Metalness (ORM) into RGB, and share UV space on mirrored geometry.`
    });
  }

  // 5. Validador glTF
  if (criteria.gltfErrors.status === 'unknown') {
    unmeasuredCriteria.push('gltfErrors');
  } else if (criteria.gltfErrors.status === 'fail' && criteria.gltfErrors.value !== null) {
    const errCount = criteria.gltfErrors.value;
    diagnostics.push({
      criterion: 'gltfErrors',
      status: 'fail',
      measuredLabelEs: `${errCount} errores`,
      measuredLabelEn: `${errCount} errors`,
      limitLabelEs: '0 errores',
      limitLabelEn: '0 errors',
      causeEs: `El validador oficial Khronos glTF detectó ${errCount} error(es) estructural(es) en el archivo binario.`,
      causeEn: `Official Khronos glTF validator reported ${errCount} structural error(s) in the asset.`,
      artistFixEs:
        'Corregir índices de accessors, rangos min/max, tangentes sin normalizar o referencias de nodos en Blender y volver a exportar verificando con gltf-validator.',
      artistFixEn:
        'Fix invalid accessor bounds, unnormalized tangents/weights, or broken node references in Blender and re-export until gltf-validator reports zero errors.'
    });
  }

  let verdict: BriefVerdict;
  if (evaluation.globalVerdict === 'fail') {
    verdict = 'non_compliant';
  } else if (evaluation.globalVerdict === 'unknown') {
    verdict = 'pending';
  } else {
    verdict = 'compliant';
  }

  return {
    briefId: brief.id,
    verdict,
    hasWarnings: evaluation.globalVerdict === 'warn',
    evaluation,
    diagnostics,
    unmeasuredCriteria
  };
}
