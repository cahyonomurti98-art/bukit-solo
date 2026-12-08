import type {
  AparMediaType,
  AreaDefinition,
  InspectionCategory,
  NavSection,
  UnitType,
  UserRole,
} from './types';

export const APP_NAME = 'Operasional BMA Solo';
export const DEFAULT_HEAD_WAREHOUSE_EMAIL = 'yeremia.wirawan@bukitmega.com';

export const DOOR_LOCATIONS = [
  'Pintu 1',
  'Pintu 2',
  'Pintu 3',
  'Pintu 4',
  'Pintu 5',
  'Pintu 6',
  'Pintu 7',
  'Pintu 8',
  'Pintu 9',
] as const;

export const DEFAULT_UNITS: Array<{
  id: string;
  code: string;
  name: string;
  type: UnitType;
  order: number;
}> = [
  { id: 'forklift-1', code: 'FL-01', name: 'Forklift 01', type: 'forklift', order: 1 },
  { id: 'forklift-2', code: 'FL-02', name: 'Forklift 02', type: 'forklift', order: 2 },
  { id: 'forklift-3', code: 'FL-03', name: 'Forklift 03', type: 'forklift', order: 3 },
  { id: 'forklift-4', code: 'FL-04', name: 'Forklift 04', type: 'forklift', order: 4 },
  { id: 'genset-1', code: 'GS-01', name: 'Genset Utama 01', type: 'genset', order: 5 },
];

export const BUILDING_AREAS: AreaDefinition[] = [
  { id: 'gudang', name: 'Gudang', group: 'Gudang', checklistKey: 'building' },
  { id: 'kantor-depan', name: 'Kantor Depan', group: 'Kantor', checklistKey: 'building' },
  { id: 'kantor-belakang', name: 'Kantor Belakang', group: 'Kantor', checklistKey: 'building' },
];

export const CLEANING_AREAS: AreaDefinition[] = [
  { id: 'clean-gudang-pintu-1', name: 'Gudang - Pintu 1', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-2', name: 'Gudang - Pintu 2', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-3', name: 'Gudang - Pintu 3', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-4', name: 'Gudang - Pintu 4', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-5', name: 'Gudang - Pintu 5', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-6', name: 'Gudang - Pintu 6', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-7', name: 'Gudang - Pintu 7', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-8', name: 'Gudang - Pintu 8', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-gudang-pintu-9', name: 'Gudang - Pintu 9', group: 'Gudang', checklistKey: 'cleaning_gudang' },
  { id: 'clean-kantor-depan', name: 'Kantor Depan', group: 'Kantor', checklistKey: 'cleaning_office' },
  { id: 'clean-kantor-belakang', name: 'Kantor Belakang', group: 'Kantor', checklistKey: 'cleaning_office' },
  { id: 'clean-toilet-depan', name: 'Toilet Depan', group: 'Toilet', checklistKey: 'cleaning_toilet' },
  { id: 'clean-toilet-kantor-depan', name: 'Toilet Kantor Depan', group: 'Toilet', checklistKey: 'cleaning_toilet' },
  { id: 'clean-toilet-kantor-belakang', name: 'Toilet Kantor Belakang', group: 'Toilet', checklistKey: 'cleaning_toilet' },
  { id: 'clean-parkiran-depan', name: 'Parkiran Depan', group: 'Area Luar', checklistKey: 'cleaning_parkiran' },
  { id: 'clean-parkiran-belakang', name: 'Parkiran Belakang', group: 'Area Luar', checklistKey: 'cleaning_parkiran' },
  { id: 'clean-tangki-solar', name: 'Tangki Solar', group: 'Area Luar', checklistKey: 'cleaning_tangki_solar' },
];

export const CHECKLIST_TEMPLATES: Record<string, string[]> = {
  forklift: [
    'Rem utama & rem tangan',
    'Hidrolik, tiang (mast) & garpu',
    'Kondisi ban & baut roda',
    'Oli mesin, oli hidrolik & air radiator',
    'Lampu kerja, sein & klakson',
    'Aki / baterai & kelistrikan',
    'Kebocoran fluida & selang',
    'Kebersihan kabin & sabuk pengaman',
  ],
  genset: [
    'Level & kondisi oli mesin',
    'Air radiator & sistem pendingin',
    'Tegangan aki & terminal',
    'Panel kontrol & indikator meter',
    'Uji pemanasan (running test) & suara mesin',
    'Selang bahan bakar & kebocoran',
    'Kebersihan ruang genset & ventilasi',
  ],
  building: [
    'Atap & bebas kebocoran',
    'Lantai rata & bebas retak berbahaya',
    'Pintu / rolling door & pengunci',
    'Pencahayaan / lampu area',
    'Ventilasi & sirkulasi udara',
    'Drainase & saluran air',
    'Panel listrik & kerapian kabel',
    'Rambu K3 & jalur evakuasi tidak terhalang',
  ],
  apar: [
    'Jarum tekanan (pressure gauge) di area hijau',
    'Segel & pin pengaman utuh',
    'Selang & nozzle tidak retak/tersumbat',
    'Tabung bebas karat / penyok',
    'Akses APAR bebas halangan & rambu terlihat',
    'Masa berlaku / tanggal refill masih aktif',
  ],
  cleaning_gudang: [
    'Lantai bersih, disapu & bebas debu',
    'Bebas sampah plastik / kardus berserakan',
    'Pallet & jalur forklift tertata rapi',
    'Bebas genangan air / tumpahan',
    'Sudut ruangan & jaring laba-laba bersih',
  ],
  cleaning_office: [
    'Lantai ruang kerja bersih, disapu & dipel',
    'Meja kerja, kursi & peralatan kantor bebas debu',
    'Kaca, pintu & jendela bersih',
    'Tempat sampah dikosongkan & area rapi',
    'Area pantry / dispenser bersih & tidak berbau',
  ],
  cleaning_toilet: [
    'Kloset & urinoir bersih serta tidak mampet',
    'Lantai bersih, kering / tidak licin',
    'Wastafel, cermin & kran berfungsi baik',
    'Ketersediaan air bersih & sabun cuci tangan',
    'Tempat sampah dikosongkan & tidak berbau',
  ],
  cleaning_parkiran: [
    'Area lantai / paving bersih dari sampah & daun',
    'Kerapian barisan parkir kendaraan',
    'Saluran air / selokan bebas sumbatan',
    'Atap kanopi & penerangan rapi',
  ],
  cleaning_tangki_solar: [
    'Lantai sekitar tangki bersih & bebas ceceran/tumpahan solar',
    'Permukaan tangki bebas debu, karat berlebih & rembesan',
    'Bak penampung (bundwall) & saluran bebas sampah/genangan',
    'Selang, nozzle & pompa solar tertata rapi dan tidak bocor',
    'Area bebas sampah & bahan mudah terbakar',
    'Rambu larangan merokok & akses APAR sekitar terlihat jelas',
  ],
};

export const CATEGORY_LABELS: Record<InspectionCategory, string> = {
  forklift: 'Cek Forklift',
  genset: 'Cek Genset',
  building: 'Kelayakan Bangunan',
  apar: 'Cek APAR',
  cleaning: 'Kebersihan',
};

export function generateDefaultAparUnits(): Array<{
  id: string;
  number: number;
  code: string;
  location: string;
  mediaType: AparMediaType;
  capacityKg: number;
  expiryDate: string;
}> {
  const zones = [
    { label: 'Gudang A', count: 2 },
    { label: 'Gudang B', count: 2 },
    { label: 'Gudang C', count: 2 },
    { label: 'Gudang D', count: 2 },
    { label: 'Gudang E', count: 2 },
    { label: 'Gudang F', count: 2 },
    { label: 'Gudang G', count: 1 },
    { label: 'Gudang H', count: 1 },
    { label: 'Office', count: 2 },
    { label: 'Ruang Genset & Panel', count: 2 },
  ];

  const list: Array<{
    id: string;
    number: number;
    code: string;
    location: string;
    mediaType: AparMediaType;
    capacityKg: number;
    expiryDate: string;
  }> = [];

  let num = 1;
  for (const zone of zones) {
    for (let i = 1; i <= zone.count; i++) {
      const padded = String(num).padStart(2, '0');
      const isElectrical = zone.label.includes('Office') || zone.label.includes('Genset');
      list.push({
        id: `apar-${padded}`,
        number: num,
        code: `APAR-${padded}`,
        location: `${zone.label} - Titik ${i}`,
        mediaType: isElectrical && i % 2 === 0 ? 'CO2' : 'Powder',
        capacityKg: isElectrical && i % 2 === 0 ? 5 : 6,
        expiryDate: '',
      });
      num += 1;
    }
  }
  return list;
}

export const APAR_TOTAL_COUNT = 18;

const ALL_SECTIONS: NavSection[] = [
  'dashboard',
  'forklift',
  'genset',
  'building',
  'apar',
  'cleaning',
  'queue',
  'recap',
];

export interface RoleDefinition {
  id: UserRole;
  label: string;
  accessSummary: string;
  allowedSections: NavSection[];
  defaultSection: NavSection;
  isFullAccess: boolean;
}

export const ROLE_OPTIONS: RoleDefinition[] = [
  {
    id: 'satpam',
    label: 'Satpam',
    accessSummary: 'Cek APAR & Antrian Bongkar Muat',
    allowedSections: ['apar', 'queue'],
    defaultSection: 'apar',
    isFullAccess: false,
  },
  {
    id: 'operator_forklift',
    label: 'Operator Forklift',
    accessSummary: 'Cek Forklift & Cek Genset',
    allowedSections: ['forklift', 'genset'],
    defaultSection: 'forklift',
    isFullAccess: false,
  },
  {
    id: 'kerani',
    label: 'Kerani',
    accessSummary: 'Bangunan & Antrian Bongkar Muat',
    allowedSections: ['building', 'queue'],
    defaultSection: 'building',
    isFullAccess: false,
  },
  {
    id: 'ob',
    label: 'OB',
    accessSummary: 'Kebersihan',
    allowedSections: ['cleaning'],
    defaultSection: 'cleaning',
    isFullAccess: false,
  },
  {
    id: 'admin',
    label: 'Admin',
    accessSummary: 'Semua akses menu & laporan',
    allowedSections: ALL_SECTIONS,
    defaultSection: 'dashboard',
    isFullAccess: true,
  },
  {
    id: 'kepala_gudang',
    label: 'Kepala Gudang',
    accessSummary: 'Semua akses menu, laporan & password akun',
    allowedSections: [...ALL_SECTIONS, 'passwords'],
    defaultSection: 'dashboard',
    isFullAccess: true,
  },
];

export const ROLE_CONFIG: Record<UserRole, RoleDefinition> = ROLE_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<UserRole, RoleDefinition>
);

export function isValidUserRole(val: string | null | undefined): val is UserRole {
  return Boolean(val && val in ROLE_CONFIG);
}

export function roleRequiresPassword(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'kepala_gudang';
}
