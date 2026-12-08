import type { Timestamp } from 'firebase/firestore';

export type NavSection =
  | 'dashboard'
  | 'forklift'
  | 'genset'
  | 'building'
  | 'apar'
  | 'cleaning'
  | 'queue'
  | 'recap'
  | 'passwords';

export type UserRole =
  | 'satpam'
  | 'operator_forklift'
  | 'kerani'
  | 'ob'
  | 'admin'
  | 'kepala_gudang';

export type UnitType = 'forklift' | 'genset';

export type InspectionCategory =
  | 'forklift'
  | 'genset'
  | 'building'
  | 'apar'
  | 'cleaning';

export type CheckStatus = 'layak' | 'perhatian' | 'rusak';
export type MasterStatus = 'belum' | CheckStatus;
export type QueueStatus = 'menunggu' | 'proses' | 'selesai';
export type ActivityType = 'bongkar' | 'muat';
export type AparMediaType = 'Powder' | 'CO2' | 'Foam' | 'Liquid';

export interface UnitDoc {
  id: string;
  code: string;
  name: string;
  type: UnitType;
  order: number;
  lastStatus: MasterStatus;
  lastCheckedDate?: string;
  lastReporter?: string;
  updatedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AparUnitDoc {
  id: string;
  number: number;
  code: string;
  location: string;
  mediaType: AparMediaType;
  capacityKg: number;
  expiryDate?: string;
  lastStatus: MasterStatus;
  lastCheckedDate?: string;
  lastReporter?: string;
  lastNotes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InspectionDoc {
  id: string;
  category: InspectionCategory;
  targetId: string;
  targetName: string;
  date: string;
  overallStatus: CheckStatus;
  hourMeter?: string;
  checklistSummary: string[];
  notes?: string;
  reporterName: string;
  createdAt?: Timestamp;
}

export interface FuelLogDoc {
  id: string;
  unitId: string;
  unitName: string;
  unitType: 'forklift' | 'genset';
  date: string;
  liters: number;
  hourMeter?: string;
  operatingHours?: number;
  notes?: string;
  reporterName: string;
  createdAt?: Timestamp;
}

export interface FuelStockDoc {
  currentLiters: number;
  capacityLiters: number;
  minThresholdLiters: number;
  lastNote?: string;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export interface LoadingQueueDoc {
  id: string;
  queueNumber: string;
  date: string;
  activityType: ActivityType;
  plateNumber: string;
  driverName: string;
  customerName?: string;
  deliveryOrderNo?: string;
  doorLocation?: string;
  arrivalTime?: string;
  departureTime?: string;
  securityOfficer?: string;
  status: QueueStatus;
  hasPhoto: boolean;
  notes?: string;
  reporterName: string;
  updatedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EmailLogDoc {
  id: string;
  reportDate: string;
  recipientDomain?: string;
  sentBy: string;
  status: 'sent' | 'failed';
  inspectionCount: number;
  fuelLiters: number;
  queueCount: number;
  sentAt?: Timestamp;
}

export interface AreaDefinition {
  id: string;
  name: string;
  group: string;
  checklistKey:
    | 'building'
    | 'cleaning_gudang'
    | 'cleaning_office'
    | 'cleaning_toilet'
    | 'cleaning_parkiran'
    | 'cleaning_tangki_solar';
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
