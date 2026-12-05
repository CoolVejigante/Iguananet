import React, { createContext, useContext, useState, useCallback, useEffect, ReactNode } from 'react';
import { AuditProfileId } from '../audit/profiles';
import { AssetAuditMetrics, AuditEvaluation } from '../audit/evaluate';
import { CLIENT_BRIEFS, ClientBriefId, isClientBriefId } from '../briefs';

export interface MeasurementPoint3D {
  x: number;
  y: number;
  z: number;
}

export interface MeasurementRecord {
  id: string;
  modelKey: string;
  modelName: string;
  distanceMeters: number;
  sceneDistance: number;
  normalizationFactor: number;
  pointA: MeasurementPoint3D;
  pointB: MeasurementPoint3D;
  createdAt: string;
}

export interface GltfValidationSummary {
  status: 'idle' | 'validating' | 'ready' | 'not_applicable' | 'error';
  validatorVersion: string | null;
  numErrors: number | null;
  numWarnings: number | null;
  numInfos: number | null;
  numHints: number | null;
  errorMessage?: string | null;
}

export interface AuditSnapshot {
  modelKey: string;
  modelName: string;
  profileId: AuditProfileId;
  metrics: AssetAuditMetrics;
  evaluation: AuditEvaluation;
  gltfValidation: GltfValidationSummary | null;
  updatedAt: string;
}

interface InspectionDataContextType {
  measurements: MeasurementRecord[];
  addMeasurement: (record: MeasurementRecord) => void;
  removeMeasurement: (id: string) => void;
  clearMeasurements: (modelKey?: string) => void;
  auditSnapshot: AuditSnapshot | null;
  setAuditSnapshot: (snapshot: AuditSnapshot | null) => void;
  isBriefModalOpen: boolean;
  setIsBriefModalOpen: (open: boolean) => void;
  selectedBriefId: ClientBriefId;
  setSelectedBriefId: (id: ClientBriefId) => void;
}

const InspectionDataContext = createContext<InspectionDataContextType | undefined>(undefined);

export const InspectionDataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);
  const [auditSnapshot, setAuditSnapshot] = useState<AuditSnapshot | null>(null);
  const [selectedBriefId, setSelectedBriefId] = useState<ClientBriefId>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('brief');
      if (isClientBriefId(param)) return param;
    }
    return CLIENT_BRIEFS[0].id;
  });
  const [isBriefModalOpen, setIsBriefModalOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('brief');
      return isClientBriefId(param);
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (isBriefModalOpen) {
      if (url.searchParams.get('brief') !== selectedBriefId) {
        url.searchParams.set('brief', selectedBriefId);
        window.history.replaceState(window.history.state, '', url.toString());
      }
    } else if (url.searchParams.has('brief')) {
      url.searchParams.delete('brief');
      window.history.replaceState(window.history.state, '', url.toString());
    }
  }, [isBriefModalOpen, selectedBriefId]);

  const addMeasurement = useCallback((record: MeasurementRecord) => {
    setMeasurements((prev) => [...prev, record]);
  }, []);

  const removeMeasurement = useCallback((id: string) => {
    setMeasurements((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearMeasurements = useCallback((modelKey?: string) => {
    if (!modelKey) {
      setMeasurements([]);
      return;
    }
    setMeasurements((prev) => prev.filter((item) => item.modelKey !== modelKey));
  }, []);

  return (
    <InspectionDataContext.Provider
      value={{
        measurements,
        addMeasurement,
        removeMeasurement,
        clearMeasurements,
        auditSnapshot,
        setAuditSnapshot,
        isBriefModalOpen,
        setIsBriefModalOpen,
        selectedBriefId,
        setSelectedBriefId
      }}
    >
      {children}
    </InspectionDataContext.Provider>
  );
};

export const useInspectionData = (): InspectionDataContextType => {
  const context = useContext(InspectionDataContext);
  if (!context) {
    throw new Error('useInspectionData must be used within an InspectionDataProvider');
  }
  return context;
};
