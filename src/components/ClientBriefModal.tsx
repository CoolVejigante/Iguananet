/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Client Brief Mode Modal (Fictional Scenarios Evaluator & Shareable Verdict Card)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Briefcase,
  Check,
  CheckCircle2,
  Clipboard,
  FileCheck2,
  FileText,
  Info,
  Link2,
  Wrench,
  X,
  AlertTriangle
} from 'lucide-react';
import { BYTES_PER_MB } from '../audit/profiles';
import {
  AssetAuditMetrics,
  AuditCriterionStatus
} from '../audit/evaluate';
import {
  BriefModelKey,
  CLIENT_BRIEFS,
  CLIENT_BRIEFS_BY_ID,
  ClientBriefId,
  evaluateClientBrief
} from '../briefs';
import { useLanguage } from '../context/LanguageContext';
import { StatusChip, StatusChipTone } from './StatusChip';

export interface CatalogModelChoice {
  id: BriefModelKey;
  title: string;
  fileName: string;
  category: string;
}

interface ClientBriefModalProps {
  isOpen: boolean;
  selectedBriefId: ClientBriefId;
  onSelectBrief: (id: ClientBriefId) => void;
  onClose: () => void;
  catalogModels: readonly CatalogModelChoice[];
  activeModelId: BriefModelKey;
  uploadedModelName: string | null;
  isLoadingModel: boolean;
  liveMetrics: AssetAuditMetrics;
  gltfValidationStatus: 'idle' | 'validating' | 'ready' | 'not_applicable' | 'error';
  canRunGltfValidate: boolean;
  onSelectCatalogModel: (modelId: BriefModelKey) => void;
  onTriggerGltfValidate: () => void;
  onOpenInAuditReport: (briefId: ClientBriefId) => void;
  shareUrl: string;
}

const UNMEASURED = '—';

export const ClientBriefModal: React.FC<ClientBriefModalProps> = ({
  isOpen,
  selectedBriefId,
  onSelectBrief,
  onClose,
  catalogModels,
  activeModelId,
  uploadedModelName,
  isLoadingModel,
  liveMetrics,
  gltfValidationStatus,
  canRunGltfValidate,
  onSelectCatalogModel,
  onTriggerGltfValidate,
  onOpenInAuditReport,
  shareUrl
}) => {
  const { t, language } = useLanguage();
  const [copiedCard, setCopiedCard] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const activeBrief = CLIENT_BRIEFS_BY_ID[selectedBriefId] ?? CLIENT_BRIEFS[0];

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const effectiveMetrics: AssetAuditMetrics = useMemo(
    () =>
      isLoadingModel
        ? {
            fileSizeBytes: null,
            triangles: null,
            drawCalls: null,
            maxTextureResolution: null,
            gltfErrors: null
          }
        : liveMetrics,
    [isLoadingModel, liveMetrics]
  );

  const evaluationSummary = useMemo(
    () => evaluateClientBrief(activeBrief, effectiveMetrics),
    [activeBrief, effectiveMetrics]
  );

  if (!isOpen) return null;

  const activeAssetLabel = uploadedModelName
    ? `${t.inspectionBay.briefUploadedAssetOption} ${uploadedModelName}`
    : catalogModels.find((m) => m.id === activeModelId)?.title ?? activeModelId;

  const getCriterionTone = (status: AuditCriterionStatus): StatusChipTone => {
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

  const getCriterionStatusLabel = (status: AuditCriterionStatus): string => {
    switch (status) {
      case 'pass':
        return t.inspectionBay.auditPass;
      case 'warn':
        return t.inspectionBay.auditWarn;
      case 'fail':
        return t.inspectionBay.auditFail;
      default:
        return UNMEASURED;
    }
  };

  const verdictBadge = (() => {
    if (evaluationSummary.verdict === 'compliant') {
      return {
        tone: (evaluationSummary.hasWarnings ? 'warn' : 'pass') as StatusChipTone,
        label: evaluationSummary.hasWarnings
          ? t.inspectionBay.briefVerdictWithWarnings
          : t.inspectionBay.briefVerdictCompliant
      };
    }
    if (evaluationSummary.verdict === 'non_compliant') {
      return {
        tone: 'fail' as StatusChipTone,
        label: t.inspectionBay.briefVerdictNonCompliant
      };
    }
    return {
      tone: 'neutral' as StatusChipTone,
      label: t.inspectionBay.briefVerdictPending
    };
  })();

  const { criteria } = evaluationSummary.evaluation;

  const rows = [
    {
      key: 'fileSizeBytes',
      label: t.inspectionBay.auditWeight,
      measured:
        criteria.fileSizeBytes.value !== null
          ? `${(criteria.fileSizeBytes.value / BYTES_PER_MB).toFixed(2)} MB`
          : UNMEASURED,
      budget: `≤ ${(criteria.fileSizeBytes.limit / BYTES_PER_MB).toFixed(2)} MB`,
      status: criteria.fileSizeBytes.status
    },
    {
      key: 'triangles',
      label: language === 'es' ? 'Triángulos' : 'Triangles',
      measured:
        criteria.triangles.value !== null
          ? criteria.triangles.value.toLocaleString()
          : UNMEASURED,
      budget: `≤ ${criteria.triangles.limit.toLocaleString()}`,
      status: criteria.triangles.status
    },
    {
      key: 'drawCalls',
      label: 'Draw Calls',
      measured:
        criteria.drawCalls.value !== null
          ? criteria.drawCalls.value.toLocaleString()
          : UNMEASURED,
      budget: `< ${criteria.drawCalls.target ?? criteria.drawCalls.limit} (max ${criteria.drawCalls.limit})`,
      status: criteria.drawCalls.status
    },
    {
      key: 'maxTextureResolution',
      label: t.inspectionBay.auditMaxTex,
      measured:
        criteria.maxTextureResolution.value !== null
          ? `${criteria.maxTextureResolution.value} px`
          : UNMEASURED,
      budget: `≤ ${criteria.maxTextureResolution.limit} px`,
      status: criteria.maxTextureResolution.status
    },
    {
      key: 'gltfErrors',
      label: t.inspectionBay.auditGltfValidator,
      measured:
        gltfValidationStatus === 'ready' && criteria.gltfErrors.value !== null
          ? `${criteria.gltfErrors.value} ${t.inspectionBay.validatorErrors}`
          : gltfValidationStatus === 'not_applicable'
            ? t.inspectionBay.validatorNotApplicable
            : UNMEASURED,
      budget: `0 ${t.inspectionBay.validatorErrors}`,
      status: criteria.gltfErrors.status
    }
  ];

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleCopyShareableCard = async () => {
    const title = language === 'es' ? activeBrief.titleEs : activeBrief.titleEn;
    const tag = language === 'es' ? activeBrief.fictionalTagEs : activeBrief.fictionalTagEn;
    const lines = [
      `[${tag}]`,
      `${title} — ${activeAssetLabel}`,
      `${t.inspectionBay.reportGlobalVerdict}: ${verdictBadge.label}`,
      ...rows.map((r) => `- ${r.label}: ${r.measured} (${r.budget}) [${getCriterionStatusLabel(r.status)}]`)
    ];

    if (evaluationSummary.diagnostics.length > 0) {
      lines.push('', `${t.inspectionBay.briefArtistFixTitle}:`);
      for (const diag of evaluationSummary.diagnostics) {
        lines.push(
          `• ${language === 'es' ? diag.causeEs : diag.causeEn} → ${
            language === 'es' ? diag.artistFixEs : diag.artistFixEn
          }`
        );
      }
    }

    lines.push('', `${t.inspectionBay.reportShareUrl}: ${shareUrl}`);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedCard(true);
      setTimeout(() => setCopiedCard(false), 2000);
    } catch {
      setCopiedCard(false);
    }
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-brief-modal-title"
      className="fixed inset-0 z-50 bg-[#091218]/88 backdrop-blur-md overflow-y-auto p-3 sm:p-6 flex justify-center items-start"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl bg-[#0e1b24] border border-[#99EEFF]/35 rounded-xl shadow-2xl overflow-hidden text-slate-100 my-2">
        {/* Top Modal Header */}
        <div className="bg-[#162937] border-b border-[#99EEFF]/25 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Briefcase className="w-4 h-4 text-[#F57E00] shrink-0" />
            <div className="min-w-0">
              <h2
                id="client-brief-modal-title"
                className="font-heading font-bold text-xs sm:text-sm text-white tracking-wider truncate"
              >
                {t.inspectionBay.briefModalTitle}
              </h2>
              <p className="text-[11px] font-mono-telemetry text-slate-300 truncate">
                {t.inspectionBay.briefModalSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 font-mono-telemetry text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t.inspectionBay.reportClose}</span>
          </button>
        </div>

        {/* Mandatory Fictional Scenario Disclaimer */}
        <div className="bg-[#1b2f3e] border-b border-[#F57E00]/35 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs text-amber-200">
          <Info className="w-4 h-4 text-[#F57E00] shrink-0" />
          <span className="leading-snug font-medium">
            {t.inspectionBay.briefFictionalNotice}
          </span>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: 4 Fictional Scenarios */}
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-heading font-bold text-[#99EEFF] tracking-wide">
              {t.inspectionBay.briefScenarioListLabel}
            </p>

            <div className="space-y-2">
              {CLIENT_BRIEFS.map((brief) => {
                const isSelected = brief.id === activeBrief.id;
                return (
                  <button
                    key={brief.id}
                    type="button"
                    onClick={() => onSelectBrief(brief.id)}
                    className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'bg-[#162937] border-[#F57E00] shadow-[0_0_16px_rgba(245,126,0,0.18)]'
                        : 'bg-[#12222d]/80 border-[#99EEFF]/20 hover:border-[#99EEFF]/50 hover:bg-[#162937]/80'
                    }`}
                  >
                    <div className="text-[10px] font-mono-telemetry text-[#F57E00] font-semibold">
                      {language === 'es' ? brief.fictionalTagEs : brief.fictionalTagEn}
                    </div>
                    <div className="font-heading font-bold text-xs sm:text-sm text-white">
                      {language === 'es' ? brief.titleEs : brief.titleEn}
                    </div>
                    <div className="text-[11px] font-mono-telemetry text-slate-300">
                      {language === 'es' ? brief.sectorEs : brief.sectorEn}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Brief Context & Usage Note */}
            <div className="rounded-lg bg-[#162937]/70 border border-[#99EEFF]/20 p-4 space-y-3 text-xs">
              <div className="space-y-1">
                <span className="text-[10px] font-mono-telemetry text-[#F57E00] font-semibold block">
                  {language === 'es' ? activeBrief.fictionalTagEs : activeBrief.fictionalTagEn}
                </span>
                <p className="text-slate-200 leading-relaxed">
                  {language === 'es' ? activeBrief.contextEs : activeBrief.contextEn}
                </p>
              </div>

              <div className="pt-2 border-t border-[#99EEFF]/15 space-y-1">
                <span className="text-[10px] font-mono-telemetry uppercase tracking-wider text-[#99EEFF] font-bold block">
                  {t.inspectionBay.briefUsageNoteLabel}
                </span>
                <p className="text-slate-300 leading-relaxed">
                  {language === 'es' ? activeBrief.usageNoteEs : activeBrief.usageNoteEn}
                </p>
              </div>

              <div className="pt-2 border-t border-[#99EEFF]/15 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono-telemetry text-slate-300">
                <span className="text-slate-400">{t.inspectionBay.briefBudgetLimitsLabel}:</span>
                <span className="text-white font-semibold">
                  {(activeBrief.budgetProfile.maxFileBytes / BYTES_PER_MB).toFixed(2)} MB
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-white font-semibold">
                  {activeBrief.budgetProfile.maxTriangles.toLocaleString()} tris
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-white font-semibold">
                  &lt;{activeBrief.budgetProfile.targetDrawCalls} ({activeBrief.budgetProfile.maxDrawCalls}) calls
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-white font-semibold">
                  {activeBrief.budgetProfile.maxTextureResolution} px
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: Asset Selector + Shareable Verdict Card */}
          <div className="lg:col-span-7 space-y-4">
            {/* Catalog Asset Picker */}
            <div className="rounded-lg bg-[#162937]/75 border border-[#99EEFF]/25 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="brief-asset-select"
                  className="text-xs font-heading font-bold text-[#99EEFF] tracking-wide"
                >
                  {t.inspectionBay.briefAssetSelectorLabel}
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {activeBrief.suggestedModelIds.map((sugId) => {
                    const meta = catalogModels.find((m) => m.id === sugId);
                    if (!meta) return null;
                    const isCurrent = !uploadedModelName && activeModelId === sugId;
                    return (
                      <button
                        key={sugId}
                        type="button"
                        onClick={() => onSelectCatalogModel(sugId)}
                        className={`px-2 py-1 rounded text-[10px] font-mono-telemetry font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#F57E00] text-black border-[#F57E00]'
                            : 'bg-[#0e1b24] text-[#99EEFF] border-[#99EEFF]/35 hover:border-[#F57E00]'
                        }`}
                      >
                        {t.inspectionBay.briefSuggestedAsset}: {meta.title}
                      </button>
                    );
                  })}
                </div>
              </div>

              <select
                id="brief-asset-select"
                value={uploadedModelName ? '__UPLOADED__' : activeModelId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '__UPLOADED__') {
                    onSelectCatalogModel(val as BriefModelKey);
                  }
                }}
                className="w-full bg-[#0e1b24] text-white border border-[#99EEFF]/40 rounded-lg px-3 py-2 text-xs font-mono-telemetry font-semibold focus:outline-none focus:border-[#F57E00] cursor-pointer"
              >
                {uploadedModelName && (
                  <option value="__UPLOADED__">
                    {t.inspectionBay.briefUploadedAssetOption} {uploadedModelName}
                  </option>
                )}
                {catalogModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.title} ({model.fileName}) · {model.category}
                  </option>
                ))}
              </select>
            </div>

            {/* Shareable Result Card */}
            <div className="rounded-xl bg-[#162937]/90 border border-[#99EEFF]/35 p-4 sm:p-5 space-y-4 shadow-xl">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#99EEFF]/20">
                <div className="space-y-1 min-w-0">
                  <div className="text-[10px] font-mono-telemetry text-slate-400">
                    {t.inspectionBay.briefShareCardTitle} ·{' '}
                    {language === 'es' ? activeBrief.fictionalTagEs : activeBrief.fictionalTagEn}
                  </div>
                  <h3 className="font-heading font-bold text-sm sm:text-base text-white">
                    {language === 'es' ? activeBrief.titleEs : activeBrief.titleEn}
                  </h3>
                  <div className="text-xs font-mono-telemetry text-[#99EEFF]">
                    {t.inspectionBay.reportAsset}: <span className="text-white font-bold">{activeAssetLabel}</span>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <StatusChip
                    size="sm"
                    tone={verdictBadge.tone}
                    label={verdictBadge.label}
                    className="text-xs px-3 py-1"
                  />
                  {canRunGltfValidate &&
                    gltfValidationStatus === 'idle' &&
                    !isLoadingModel && (
                      <button
                        type="button"
                        onClick={onTriggerGltfValidate}
                        className="px-2 py-1 rounded bg-[#244156] hover:bg-[#F57E00] hover:text-black border border-[#99EEFF]/45 text-[#99EEFF] font-mono-telemetry text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <FileCheck2 className="w-3 h-3" />
                        <span>{t.inspectionBay.briefRunGltfValidate}</span>
                      </button>
                    )}
                </div>
              </div>

              {/* Comparative Budget Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono-telemetry border-collapse">
                  <thead>
                    <tr className="border-b border-[#99EEFF]/20 text-left text-[10px] uppercase text-slate-400">
                      <th className="py-1.5 pr-2">{t.inspectionBay.reportCriterion}</th>
                      <th className="py-1.5 px-2 text-right">{t.inspectionBay.reportMeasured}</th>
                      <th className="py-1.5 px-2 text-right">{t.inspectionBay.reportBudget}</th>
                      <th className="py-1.5 pl-2 text-right">{t.inspectionBay.reportStatus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.key} className="border-b border-[#99EEFF]/10 last:border-b-0">
                        <td className="py-2 pr-2 text-slate-200 font-semibold">{row.label}</td>
                        <td className="py-2 px-2 text-right text-white font-bold">
                          {row.measured}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-300">{row.budget}</td>
                        <td className="py-2 pl-2 text-right">
                          <StatusChip
                            tone={getCriterionTone(row.status)}
                            label={getCriterionStatusLabel(row.status)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Causes & Artist Remediation Guidance */}
              <div className="pt-3 border-t border-[#99EEFF]/20 space-y-2.5">
                {evaluationSummary.diagnostics.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-heading font-bold text-[#F57E00]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t.inspectionBay.briefCausesTitle} · {t.inspectionBay.briefArtistFixTitle}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {evaluationSummary.diagnostics.map((diag) => (
                        <div
                          key={diag.criterion}
                          className="p-3 rounded-lg bg-[#0e1b24]/85 border border-[#99EEFF]/15 space-y-1.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-semibold text-white">
                              {language === 'es' ? diag.causeEs : diag.causeEn}
                            </span>
                            <StatusChip
                              tone={getCriterionTone(diag.status)}
                              label={getCriterionStatusLabel(diag.status)}
                            />
                          </div>
                          <div className="flex items-start gap-1.5 text-[11px] text-slate-300 leading-relaxed">
                            <Wrench className="w-3.5 h-3.5 text-[#99EEFF] shrink-0 mt-0.5" />
                            <span>
                              {language === 'es' ? diag.artistFixEs : diag.artistFixEn}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : evaluationSummary.verdict === 'compliant' ? (
                  <div className="p-3 rounded-lg bg-emerald-950/35 border border-emerald-500/35 flex items-center gap-2 text-xs text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{t.inspectionBay.briefNoIssuesMsg}</span>
                  </div>
                ) : null}

                {evaluationSummary.unmeasuredCriteria.length > 0 && (
                  <p className="text-[11px] font-mono-telemetry text-slate-300">
                    {t.inspectionBay.briefPendingMsg}
                  </p>
                )}
              </div>

              {/* Share & Audit Report Actions */}
              <div className="pt-3 border-t border-[#99EEFF]/20 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyShareUrl}
                    className="px-3 py-1.5 rounded bg-[#244156] hover:bg-[#2d516b] border border-[#99EEFF]/40 text-[#99EEFF] font-mono-telemetry text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedLink ? t.inspectionBay.reportCopiedLink : t.inspectionBay.reportCopyLink}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyShareableCard}
                    className="px-3 py-1.5 rounded bg-[#244156] hover:bg-[#2d516b] border border-[#99EEFF]/40 text-slate-200 font-mono-telemetry text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedCard ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Clipboard className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedCard
                        ? t.inspectionBay.briefCopiedSummary
                        : t.inspectionBay.briefCopySummary}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenInAuditReport(activeBrief.id)}
                  className="px-3.5 py-1.5 rounded bg-[#F57E00] hover:bg-[#ff9424] text-black font-mono-telemetry text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow cursor-pointer transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{t.inspectionBay.briefOpenInReport}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
