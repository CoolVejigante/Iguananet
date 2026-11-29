import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';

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

interface InspectionDataContextType {
  measurements: MeasurementRecord[];
  addMeasurement: (record: MeasurementRecord) => void;
  removeMeasurement: (id: string) => void;
  clearMeasurements: (modelKey?: string) => void;
}

const InspectionDataContext = createContext<InspectionDataContextType | undefined>(undefined);

export const InspectionDataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);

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
        clearMeasurements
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
