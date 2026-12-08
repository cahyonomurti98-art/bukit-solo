import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { APAR_TOTAL_COUNT, DEFAULT_UNITS, generateDefaultAparUnits } from '../constants';
import type {
  ActivityType,
  AparMediaType,
  AparUnitDoc,
  CheckStatus,
  EmailLogDoc,
  FuelLogDoc,
  FuelStockDoc,
  InspectionCategory,
  InspectionDoc,
  LoadingQueueDoc,
  QueueStatus,
  UnitDoc,
} from '../types';
import { maskEmail } from '../utils/helpers';

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const am = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bm = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return bm - am;
  });
}

function sortByCreatedAsc<T extends { createdAt?: { toMillis?: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const am = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const bm = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return am - bm;
  });
}

export function useWarehouseData(selectedDate: string) {
  const [units, setUnits] = useState<UnitDoc[]>([]);
  const [aparUnits, setAparUnits] = useState<AparUnitDoc[]>([]);
  const [inspections, setInspections] = useState<InspectionDoc[]>([]);
  const [recentForkliftInspections, setRecentForkliftInspections] = useState<InspectionDoc[]>([]);
  const [fuelLogs, setFuelLogs] = useState<FuelLogDoc[]>([]);
  const [recentFuelLogs, setRecentFuelLogs] = useState<FuelLogDoc[]>([]);
  const [fuelStock, setFuelStock] = useState<FuelStockDoc | null>(null);
  const [loadingQueue, setLoadingQueue] = useState<LoadingQueueDoc[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLogDoc[]>([]);

  const [loadingMaster, setLoadingMaster] = useState(true);
  const [loadingDaily, setLoadingDaily] = useState(true);
  const [syncError, setSyncError] = useState<string | null>(null);

  const seedRanRef = useRef(false);

  // Inisialisasi master unit (5 alat + 18 APAR) satu kali secara idempoten jika belum ada di cloud
  useEffect(() => {
    if (seedRanRef.current) return;
    seedRanRef.current = true;

    async function ensureMasterCatalog() {
      try {
        const unitsSnap = await getDocs(
          query(collection(db, 'units'), where('order', '>=', 1), where('order', '<=', 20), limit(20))
        );
        const existingUnitIds = new Set(unitsSnap.docs.map((d) => d.id));
        const missingUnits = DEFAULT_UNITS.filter((u) => !existingUnitIds.has(u.id));

        const aparSnap = await getDocs(
          query(
            collection(db, 'apar_units'),
            where('number', '>=', 1),
            where('number', '<=', APAR_TOTAL_COUNT),
            limit(APAR_TOTAL_COUNT)
          )
        );
        const existingAparIds = new Set(aparSnap.docs.map((d) => d.id));
        const defaultApars = generateDefaultAparUnits();
        const missingApars = defaultApars.filter((a) => !existingAparIds.has(a.id));

        if (missingUnits.length > 0 || missingApars.length > 0) {
          const batch = writeBatch(db);
          for (const u of missingUnits) {
            batch.set(doc(db, 'units', u.id), {
              code: u.code,
              name: u.name,
              type: u.type,
              order: u.order,
              lastStatus: 'belum',
              lastCheckedDate: '',
              lastReporter: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          for (const a of missingApars) {
            batch.set(doc(db, 'apar_units', a.id), {
              number: a.number,
              code: a.code,
              location: a.location,
              mediaType: a.mediaType,
              capacityKg: a.capacityKg,
              expiryDate: a.expiryDate,
              lastStatus: 'belum',
              lastCheckedDate: '',
              lastReporter: '',
              lastNotes: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
      } catch (error) {
        setSyncError('Gagal menyiapkan data master awal di cloud.');
        console.error('ensureMasterCatalog error:', error);
      }
    }

    void ensureMasterCatalog();
  }, []);

  // Listener master: units, apar_units, recent fuel logs, email logs
  useEffect(() => {
    let unitsReady = false;
    let aparReady = false;
    const markReady = () => {
      if (unitsReady && aparReady) setLoadingMaster(false);
    };

    const unsubUnits = onSnapshot(
      query(
        collection(db, 'units'),
        where('order', '>=', 1),
        where('order', '<=', 20),
        orderBy('order', 'asc'),
        limit(12)
      ),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<UnitDoc, 'id'>) }))
          .filter((u) => u.type === 'forklift' || u.type === 'genset');
        setUnits(rows);
        unitsReady = true;
        markReady();
      },
      (err) => {
        setSyncError('Tidak dapat membaca data master unit.');
        setLoadingMaster(false);
        handleFirestoreError(err, OperationType.LIST, 'units');
      }
    );

    const unsubApar = onSnapshot(
      query(
        collection(db, 'apar_units'),
        where('number', '>=', 1),
        where('number', '<=', APAR_TOTAL_COUNT),
        orderBy('number', 'asc'),
        limit(APAR_TOTAL_COUNT)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AparUnitDoc, 'id'>) }));
        setAparUnits(rows);
        aparReady = true;
        markReady();
      },
      (err) => {
        setSyncError(`Tidak dapat membaca data ${APAR_TOTAL_COUNT} unit APAR.`);
        setLoadingMaster(false);
        handleFirestoreError(err, OperationType.LIST, 'apar_units');
      }
    );

    const unsubRecentFuel = onSnapshot(
      query(
        collection(db, 'fuel_logs'),
        where('date', '>=', '2020-01-01'),
        where('date', '<=', '2099-12-31'),
        orderBy('date', 'desc'),
        limit(200)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FuelLogDoc, 'id'>) }));
        setRecentFuelLogs(sortByCreatedDesc(rows));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'fuel_logs');
      }
    );

    const unsubForkliftInspections = onSnapshot(
      query(
        collection(db, 'inspections'),
        where('category', '==', 'forklift'),
        where('date', '>=', '2020-01-01'),
        where('date', '<=', '2099-12-31'),
        limit(200)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InspectionDoc, 'id'>) }));
        setRecentForkliftInspections(sortByCreatedDesc(rows));
      },
      (err) => {
        console.warn('recentForkliftInspections listener fallback:', err);
      }
    );

    const unsubEmailLogs = onSnapshot(
      query(
        collection(db, 'email_logs'),
        where('reportDate', '>=', '2020-01-01'),
        where('reportDate', '<=', '2099-12-31'),
        orderBy('reportDate', 'desc'),
        limit(20)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmailLogDoc, 'id'>) }));
        setEmailLogs(
          rows.sort((a, b) => {
            const am = a.sentAt?.toMillis ? a.sentAt.toMillis() : 0;
            const bm = b.sentAt?.toMillis ? b.sentAt.toMillis() : 0;
            return bm - am;
          })
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'email_logs');
      }
    );

    const unsubFuelStock = onSnapshot(
      doc(db, 'fuel_stock', 'main'),
      (snap) => {
        if (snap.exists()) {
          setFuelStock(snap.data() as FuelStockDoc);
        } else {
          setFuelStock(null);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, 'fuel_stock/main');
      }
    );

    return () => {
      unsubUnits();
      unsubApar();
      unsubRecentFuel();
      unsubForkliftInspections();
      unsubEmailLogs();
      unsubFuelStock();
    };
  }, []);

  // Listener harian berdasarkan tanggal aktif (selectedDate)
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)) return;
    setLoadingDaily(true);

    let insReady = false;
    let fuelReady = false;
    let queueReady = false;
    const markDaily = () => {
      if (insReady && fuelReady && queueReady) setLoadingDaily(false);
    };

    const unsubInspections = onSnapshot(
      query(collection(db, 'inspections'), where('date', '==', selectedDate), limit(300)),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<InspectionDoc, 'id'>) }))
          .filter((i) => (i.category as string) !== 'wrapp');
        setInspections(sortByCreatedDesc(rows));
        insReady = true;
        markDaily();
      },
      (err) => {
        setLoadingDaily(false);
        handleFirestoreError(err, OperationType.LIST, 'inspections');
      }
    );

    const unsubFuel = onSnapshot(
      query(collection(db, 'fuel_logs'), where('date', '==', selectedDate), limit(150)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FuelLogDoc, 'id'>) }));
        setFuelLogs(sortByCreatedDesc(rows));
        fuelReady = true;
        markDaily();
      },
      (err) => {
        setLoadingDaily(false);
        handleFirestoreError(err, OperationType.LIST, 'fuel_logs');
      }
    );

    const unsubQueue = onSnapshot(
      query(collection(db, 'loading_queue'), where('date', '==', selectedDate), limit(200)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoadingQueueDoc, 'id'>) }));
        setLoadingQueue(sortByCreatedAsc(rows));
        queueReady = true;
        markDaily();
      },
      (err) => {
        setLoadingDaily(false);
        handleFirestoreError(err, OperationType.LIST, 'loading_queue');
      }
    );

    return () => {
      unsubInspections();
      unsubFuel();
      unsubQueue();
    };
  }, [selectedDate]);

  // --- Mutations ---

  const renameForklift = useCallback(async (unitId: string, newName: string, reporterName: string) => {
    const cleanName = newName.trim().slice(0, 80);
    const cleanReporter = reporterName.trim().slice(0, 80);
    if (cleanName.length < 2) throw new Error('Nama forklift minimal 2 karakter.');
    if (cleanReporter.length < 2) throw new Error('Isi nama pelapor terlebih dahulu.');

    const path = `units/${unitId}`;
    try {
      await updateDoc(doc(db, 'units', unitId), {
        name: cleanName,
        updatedBy: cleanReporter,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }, []);

  const submitInspection = useCallback(
    async (params: {
      category: InspectionCategory;
      targetId: string;
      targetName: string;
      date: string;
      overallStatus: CheckStatus;
      hourMeter?: string;
      checklistSummary: string[];
      notes?: string;
      reporterName: string;
      updateMasterUnit?: boolean;
    }) => {
      const cleanReporter = params.reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi (minimal 2 huruf).');

      const summary = params.checklistSummary
        .map((s) => s.trim().slice(0, 120))
        .filter(Boolean)
        .slice(0, 20);
      if (summary.length === 0) throw new Error('Checklist tidak boleh kosong.');

      const batch = writeBatch(db);
      const inspRef = doc(collection(db, 'inspections'));
      batch.set(inspRef, {
        category: params.category,
        targetId: params.targetId.slice(0, 64),
        targetName: params.targetName.trim().slice(0, 100),
        date: params.date,
        overallStatus: params.overallStatus,
        hourMeter: (params.hourMeter || '').trim().slice(0, 40),
        checklistSummary: summary,
        notes: (params.notes || '').trim().slice(0, 500),
        reporterName: cleanReporter,
        createdAt: serverTimestamp(),
      });

      if (params.updateMasterUnit) {
        batch.update(doc(db, 'units', params.targetId), {
          lastStatus: params.overallStatus,
          lastCheckedDate: params.date,
          lastReporter: cleanReporter,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'inspections');
      }
    },
    []
  );

  const submitFuelLog = useCallback(
    async (params: {
      unitId: string;
      unitName: string;
      unitType: 'forklift' | 'genset';
      date: string;
      liters: number;
      hourMeter?: string;
      operatingHours?: number;
      notes?: string;
      reporterName: string;
    }) => {
      const cleanReporter = params.reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi.');
      if (!Number.isFinite(params.liters) || params.liters <= 0 || params.liters > 2000) {
        throw new Error('Jumlah liter solar harus lebih dari 0 dan maksimal 2000 L.');
      }
      const hasOpHours =
        typeof params.operatingHours === 'number' &&
        Number.isFinite(params.operatingHours) &&
        params.operatingHours > 0;
      if (hasOpHours && (params.operatingHours as number) > 500) {
        throw new Error('Jam jalan maksimal 500 jam per pencatatan.');
      }

      const roundedLiters = Math.round(params.liters * 10) / 10;
      const batch = writeBatch(db);
      const logRef = doc(collection(db, 'fuel_logs'));
      const logPayload: Record<string, unknown> = {
        unitId: params.unitId.slice(0, 64),
        unitName: params.unitName.trim().slice(0, 80),
        unitType: params.unitType,
        date: params.date,
        liters: roundedLiters,
        hourMeter: (params.hourMeter || '').trim().slice(0, 40),
        notes: (params.notes || '').trim().slice(0, 300),
        reporterName: cleanReporter,
        createdAt: serverTimestamp(),
      };
      if (hasOpHours) {
        logPayload.operatingHours = Math.round((params.operatingHours as number) * 10) / 10;
      }
      batch.set(logRef, logPayload);

      if (fuelStock) {
        const nextStock = Math.max(
          0,
          Math.round((fuelStock.currentLiters - roundedLiters) * 10) / 10
        );
        batch.update(doc(db, 'fuel_stock', 'main'), {
          currentLiters: nextStock,
          capacityLiters: fuelStock.capacityLiters,
          minThresholdLiters: fuelStock.minThresholdLiters,
          lastNote: `Isi ${params.unitName.trim().slice(0, 40)} (-${roundedLiters.toFixed(1)} L)`.slice(0, 200),
          updatedBy: cleanReporter,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'fuel_logs');
      }
    },
    [fuelStock]
  );

  const setFuelStockConfig = useCallback(
    async (params: {
      currentLiters: number;
      capacityLiters: number;
      minThresholdLiters: number;
      reporterName: string;
      note?: string;
    }) => {
      const cleanReporter = params.reporterName.trim().slice(0, 80) || 'Admin';
      const cur = Math.round(Number(params.currentLiters) * 10) / 10;
      const cap = Math.round(Number(params.capacityLiters) * 10) / 10;
      const min = Math.round(Number(params.minThresholdLiters) * 10) / 10;
      if (!Number.isFinite(cur) || cur < 0 || cur > 100000) {
        throw new Error('Sisa stok solar harus antara 0 - 100.000 liter.');
      }
      if (!Number.isFinite(cap) || cap < 100 || cap > 100000) {
        throw new Error('Kapasitas tangki harus antara 100 - 100.000 liter.');
      }
      if (!Number.isFinite(min) || min < 0 || min > 50000) {
        throw new Error('Batas peringatan harus antara 0 - 50.000 liter.');
      }
      try {
        await setDoc(doc(db, 'fuel_stock', 'main'), {
          currentLiters: cur,
          capacityLiters: cap,
          minThresholdLiters: min,
          lastNote: (params.note || 'Koreksi / pengaturan stok solar').trim().slice(0, 200),
          updatedBy: cleanReporter,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'fuel_stock/main');
      }
    },
    []
  );

  const addFuelStock = useCallback(
    async (params: { addedLiters: number; reporterName: string; note?: string }) => {
      const cleanReporter = params.reporterName.trim().slice(0, 80) || 'Admin';
      const added = Math.round(Number(params.addedLiters) * 10) / 10;
      if (!Number.isFinite(added) || added <= 0 || added > 100000) {
        throw new Error('Jumlah tambah stok harus lebih dari 0 liter.');
      }
      const baseCurrent = fuelStock ? fuelStock.currentLiters : 0;
      const baseCap = fuelStock ? fuelStock.capacityLiters : Math.max(5000, Math.ceil(added / 500) * 500);
      const baseMin = fuelStock ? fuelStock.minThresholdLiters : 500;
      const nextCurrent = Math.min(100000, Math.round((baseCurrent + added) * 10) / 10);
      const nextCap = Math.max(baseCap, nextCurrent);
      try {
        await setDoc(doc(db, 'fuel_stock', 'main'), {
          currentLiters: nextCurrent,
          capacityLiters: nextCap,
          minThresholdLiters: baseMin,
          lastNote: (params.note?.trim()
            ? `Tambah +${added.toFixed(1)} L (${params.note.trim()})`
            : `Tambah stok +${added.toFixed(1)} L`
          ).slice(0, 200),
          updatedBy: cleanReporter,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'fuel_stock/main');
      }
    },
    [fuelStock]
  );

  const submitAparCheck = useCallback(
    async (params: {
      apar: AparUnitDoc;
      date: string;
      overallStatus: CheckStatus;
      checklistSummary: string[];
      notes?: string;
      location: string;
      expiryDate: string;
      reporterName: string;
    }) => {
      const cleanReporter = params.reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi.');

      const cleanLocation = params.location.trim().slice(0, 100) || params.apar.location;
      const cleanExpiry = /^\d{4}-\d{2}-\d{2}$/.test(params.expiryDate) ? params.expiryDate : '';
      const cleanNotes = (params.notes || '').trim().slice(0, 300);

      const batch = writeBatch(db);
      const inspRef = doc(collection(db, 'inspections'));
      batch.set(inspRef, {
        category: 'apar',
        targetId: params.apar.id,
        targetName: `${params.apar.code} (${cleanLocation})`.slice(0, 100),
        date: params.date,
        overallStatus: params.overallStatus,
        hourMeter: '',
        checklistSummary: params.checklistSummary.map((s) => s.slice(0, 120)).slice(0, 20),
        notes: cleanNotes,
        reporterName: cleanReporter,
        createdAt: serverTimestamp(),
      });

      batch.update(doc(db, 'apar_units', params.apar.id), {
        lastStatus: params.overallStatus,
        lastCheckedDate: params.date,
        lastReporter: cleanReporter,
        lastNotes: cleanNotes,
        location: cleanLocation,
        expiryDate: cleanExpiry,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `apar_units/${params.apar.id}`);
      }
    },
    []
  );

  const updateAparMaster = useCallback(
    async (
      aparId: string,
      data: { location: string; mediaType: AparMediaType; capacityKg: number; expiryDate: string }
    ) => {
      const cleanLoc = data.location.trim().slice(0, 100);
      if (!cleanLoc) throw new Error('Lokasi APAR wajib diisi.');
      const cap = Number(data.capacityKg);
      if (!Number.isFinite(cap) || cap <= 0 || cap > 100) {
        throw new Error('Kapasitas APAR harus antara 1 - 100 kg.');
      }
      const cleanExp = /^\d{4}-\d{2}-\d{2}$/.test(data.expiryDate) ? data.expiryDate : '';

      try {
        await updateDoc(doc(db, 'apar_units', aparId), {
          location: cleanLoc,
          mediaType: data.mediaType,
          capacityKg: Math.round(cap * 10) / 10,
          expiryDate: cleanExp,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `apar_units/${aparId}`);
      }
    },
    []
  );

  const createQueueEntry = useCallback(
    async (params: {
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
      notes?: string;
      reporterName: string;
      photoDataUrl?: string;
      photoMimeType?: 'image/jpeg' | 'image/webp' | 'image/png';
    }) => {
      const cleanReporter = params.reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi.');

      const plate = params.plateNumber.trim().toUpperCase().slice(0, 24);
      const driver = params.driverName.trim().slice(0, 80);
      const customer =
        params.activityType === 'muat' ? (params.customerName || '').trim().slice(0, 100) : '';
      const doNo =
        params.activityType === 'bongkar' ? (params.deliveryOrderNo || '').trim().slice(0, 60) : '';
      const doorRe = /^Pintu [1-9]$/;
      const doorLocation = doorRe.test((params.doorLocation || '').trim())
        ? (params.doorLocation || '').trim()
        : '';
      const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
      const arrival = timeRe.test((params.arrivalTime || '').trim())
        ? (params.arrivalTime || '').trim()
        : '';
      const departure = timeRe.test((params.departureTime || '').trim())
        ? (params.departureTime || '').trim()
        : '';
      const security = (params.securityOfficer || '').trim().slice(0, 80);
      if (plate.length < 3) throw new Error('Nomor mobil minimal 3 karakter.');
      if (driver.length < 2) throw new Error('Nama sopir wajib diisi.');
      if (params.activityType === 'muat' && customer.length < 2) {
        throw new Error('Nama customer wajib diisi untuk antrian muat.');
      }

      const nextNum = loadingQueue.length + 1;
      const prefix = params.activityType === 'muat' ? 'M' : 'B';
      const queueNumber = `${prefix}-${String(nextNum).padStart(3, '0')}`;

      const queueRef = doc(collection(db, 'loading_queue'));
      const batch = writeBatch(db);
      const hasPhoto =
        params.activityType === 'bongkar' && Boolean(params.photoDataUrl && params.photoMimeType);

      batch.set(queueRef, {
        queueNumber,
        date: params.date,
        activityType: params.activityType,
        plateNumber: plate,
        driverName: driver,
        customerName: customer,
        deliveryOrderNo: doNo,
        doorLocation,
        arrivalTime: arrival,
        departureTime: departure,
        securityOfficer: security,
        status: 'menunggu',
        hasPhoto,
        notes: (params.notes || '').trim().slice(0, 300),
        reporterName: cleanReporter,
        updatedBy: cleanReporter,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (hasPhoto && params.photoDataUrl && params.photoMimeType) {
        batch.set(doc(db, 'delivery_photos', queueRef.id), {
          queueId: queueRef.id,
          imageData: params.photoDataUrl,
          mimeType: params.photoMimeType,
          createdAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        return queueNumber;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'loading_queue');
      }
    },
    [loadingQueue.length]
  );

  const updateQueueStatus = useCallback(
    async (
      queueId: string,
      nextStatus: QueueStatus,
      reporterName: string,
      notes?: string,
      autoDepartureTime?: string
    ) => {
      const cleanReporter = reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi.');

      const payload: Record<string, unknown> = {
        status: nextStatus,
        updatedBy: cleanReporter,
        updatedAt: serverTimestamp(),
      };
      if (typeof notes === 'string') {
        payload.notes = notes.trim().slice(0, 300);
      }
      if (
        nextStatus === 'selesai' &&
        autoDepartureTime &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(autoDepartureTime)
      ) {
        payload.departureTime = autoDepartureTime;
      }

      try {
        await updateDoc(doc(db, 'loading_queue', queueId), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `loading_queue/${queueId}`);
      }
    },
    []
  );

  const attachQueuePhoto = useCallback(
    async (
      queueId: string,
      photoDataUrl: string,
      photoMimeType: 'image/jpeg' | 'image/webp' | 'image/png',
      reporterName: string
    ) => {
      const cleanReporter = reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi.');

      const batch = writeBatch(db);
      batch.set(doc(db, 'delivery_photos', queueId), {
        queueId,
        imageData: photoDataUrl,
        mimeType: photoMimeType,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'loading_queue', queueId), {
        hasPhoto: true,
        updatedBy: cleanReporter,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `delivery_photos/${queueId}`);
      }
    },
    []
  );

  const loadDeliveryPhoto = useCallback(async (queueId: string): Promise<string | null> => {
    try {
      const snap = await getDoc(doc(db, 'delivery_photos', queueId));
      if (!snap.exists()) return null;
      const data = snap.data() as { imageData?: string };
      return typeof data.imageData === 'string' ? data.imageData : null;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `delivery_photos/${queueId}`);
    }
  }, []);

  const recordEmailLog = useCallback(
    async (params: {
      reportDate: string;
      recipient: string;
      sentBy: string;
      status: 'sent' | 'failed';
      inspectionCount: number;
      fuelLiters: number;
      queueCount: number;
    }) => {
      try {
        await addDoc(collection(db, 'email_logs'), {
          reportDate: params.reportDate,
          recipientDomain: maskEmail(params.recipient),
          sentBy: params.sentBy.trim().slice(0, 80),
          status: params.status,
          inspectionCount: params.inspectionCount,
          fuelLiters: Math.round(params.fuelLiters * 10) / 10,
          queueCount: params.queueCount,
          sentAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'email_logs');
      }
    },
    []
  );

  const updateInspection = useCallback(
    async (
      item: InspectionDoc,
      data: { overallStatus: CheckStatus; hourMeter?: string; notes?: string; reporterName: string }
    ) => {
      const cleanReporter = data.reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi (minimal 2 huruf).');

      const cleanNotes = (data.notes || '').trim().slice(0, 500);
      const cleanHm = (data.hourMeter || '').trim().slice(0, 40);
      const batch = writeBatch(db);
      batch.update(doc(db, 'inspections', item.id), {
        overallStatus: data.overallStatus,
        hourMeter: cleanHm,
        notes: cleanNotes,
        reporterName: cleanReporter,
      });

      if (item.category === 'forklift' || item.category === 'genset') {
        const master = units.find((u) => u.id === item.targetId);
        if (master && master.lastCheckedDate === item.date) {
          batch.update(doc(db, 'units', item.targetId), {
            lastStatus: data.overallStatus,
            lastCheckedDate: item.date,
            lastReporter: cleanReporter,
            updatedAt: serverTimestamp(),
          });
        }
      } else if (item.category === 'apar') {
        const master = aparUnits.find((a) => a.id === item.targetId);
        if (master && master.lastCheckedDate === item.date) {
          batch.update(doc(db, 'apar_units', item.targetId), {
            lastStatus: data.overallStatus,
            lastCheckedDate: item.date,
            lastReporter: cleanReporter,
            lastNotes: cleanNotes.slice(0, 300),
            updatedAt: serverTimestamp(),
          });
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `inspections/${item.id}`);
      }
    },
    [aparUnits, units]
  );

  const deleteInspection = useCallback(
    async (item: InspectionDoc) => {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'inspections', item.id));

      const remainingForTarget = inspections.filter(
        (i) => i.id !== item.id && i.category === item.category && i.targetId === item.targetId
      );
      if (remainingForTarget.length === 0) {
        if (item.category === 'forklift' || item.category === 'genset') {
          const master = units.find((u) => u.id === item.targetId);
          if (master && master.lastCheckedDate === item.date) {
            batch.update(doc(db, 'units', item.targetId), {
              lastStatus: 'belum',
              lastCheckedDate: '',
              lastReporter: '',
              updatedAt: serverTimestamp(),
            });
          }
        } else if (item.category === 'apar') {
          const master = aparUnits.find((a) => a.id === item.targetId);
          if (master && master.lastCheckedDate === item.date) {
            batch.update(doc(db, 'apar_units', item.targetId), {
              lastStatus: 'belum',
              lastCheckedDate: '',
              lastReporter: '',
              lastNotes: '',
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `inspections/${item.id}`);
      }
    },
    [aparUnits, inspections, units]
  );

  const updateFuelLog = useCallback(
    async (
      id: string,
      data: {
        liters: number;
        hourMeter?: string;
        operatingHours?: number;
        notes?: string;
        reporterName: string;
      }
    ) => {
      const cleanReporter = data.reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi.');
      if (!Number.isFinite(data.liters) || data.liters <= 0 || data.liters > 2000) {
        throw new Error('Jumlah liter solar harus lebih dari 0 dan maksimal 2000 L.');
      }

      const newLiters = Math.round(data.liters * 10) / 10;
      const prevLog = fuelLogs.find((f) => f.id === id);
      const batch = writeBatch(db);
      const updatePayload: Record<string, unknown> = {
        liters: newLiters,
        hourMeter: (data.hourMeter || '').trim().slice(0, 40),
        notes: (data.notes || '').trim().slice(0, 300),
        reporterName: cleanReporter,
      };
      if (typeof data.operatingHours === 'number' && Number.isFinite(data.operatingHours)) {
        if (data.operatingHours < 0 || data.operatingHours > 500) {
          throw new Error('Jam jalan harus antara 0 - 500 jam.');
        }
        updatePayload.operatingHours = Math.round(data.operatingHours * 10) / 10;
      }
      batch.update(doc(db, 'fuel_logs', id), updatePayload);

      if (fuelStock && prevLog && prevLog.liters !== newLiters) {
        const diff = prevLog.liters - newLiters;
        const nextStock = Math.min(
          100000,
          Math.max(0, Math.round((fuelStock.currentLiters + diff) * 10) / 10)
        );
        batch.update(doc(db, 'fuel_stock', 'main'), {
          currentLiters: nextStock,
          capacityLiters: fuelStock.capacityLiters,
          minThresholdLiters: fuelStock.minThresholdLiters,
          lastNote: `Koreksi isi ${prevLog.unitName} (${prevLog.liters.toFixed(1)} -> ${newLiters.toFixed(1)} L)`.slice(0, 200),
          updatedBy: cleanReporter,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `fuel_logs/${id}`);
      }
    },
    [fuelLogs, fuelStock]
  );

  const deleteFuelLog = useCallback(
    async (id: string) => {
      const prevLog = fuelLogs.find((f) => f.id === id);
      const batch = writeBatch(db);
      batch.delete(doc(db, 'fuel_logs', id));
      if (fuelStock && prevLog) {
        const nextStock = Math.min(
          100000,
          Math.max(0, Math.round((fuelStock.currentLiters + prevLog.liters) * 10) / 10)
        );
        batch.update(doc(db, 'fuel_stock', 'main'), {
          currentLiters: nextStock,
          capacityLiters: fuelStock.capacityLiters,
          minThresholdLiters: fuelStock.minThresholdLiters,
          lastNote: `Hapus catatan solar ${prevLog.unitName} (+${prevLog.liters.toFixed(1)} L)`.slice(0, 200),
          updatedBy: prevLog.reporterName || 'Admin',
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `fuel_logs/${id}`);
      }
    },
    [fuelLogs, fuelStock]
  );

  const updateQueueEntry = useCallback(
    async (
      id: string,
      data: {
        activityType: ActivityType;
        plateNumber: string;
        driverName: string;
        customerName?: string;
        deliveryOrderNo?: string;
        doorLocation?: string;
        arrivalTime?: string;
        departureTime?: string;
        securityOfficer?: string;
        notes?: string;
        reporterName: string;
      }
    ) => {
      const cleanReporter = data.reporterName.trim().slice(0, 80);
      if (cleanReporter.length < 2) throw new Error('Nama pelapor wajib diisi.');

      const plate = data.plateNumber.trim().toUpperCase().slice(0, 24);
      const driver = data.driverName.trim().slice(0, 80);
      const customer =
        data.activityType === 'muat' ? (data.customerName || '').trim().slice(0, 100) : '';
      const doNo =
        data.activityType === 'bongkar' ? (data.deliveryOrderNo || '').trim().slice(0, 60) : '';
      const doorRe = /^Pintu [1-9]$/;
      const doorLocation = doorRe.test((data.doorLocation || '').trim())
        ? (data.doorLocation || '').trim()
        : '';
      const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
      const arrival = timeRe.test((data.arrivalTime || '').trim())
        ? (data.arrivalTime || '').trim()
        : '';
      const departure = timeRe.test((data.departureTime || '').trim())
        ? (data.departureTime || '').trim()
        : '';
      const security = (data.securityOfficer || '').trim().slice(0, 80);
      if (plate.length < 3) throw new Error('Nomor mobil minimal 3 karakter.');
      if (driver.length < 2) throw new Error('Nama sopir wajib diisi.');
      if (data.activityType === 'muat' && customer.length < 2) {
        throw new Error('Nama customer wajib diisi untuk antrian muat.');
      }

      try {
        await updateDoc(doc(db, 'loading_queue', id), {
          activityType: data.activityType,
          plateNumber: plate,
          driverName: driver,
          customerName: customer,
          deliveryOrderNo: doNo,
          doorLocation,
          arrivalTime: arrival,
          departureTime: departure,
          securityOfficer: security,
          notes: (data.notes || '').trim().slice(0, 300),
          reporterName: cleanReporter,
          updatedBy: cleanReporter,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `loading_queue/${id}`);
      }
    },
    []
  );

  const deleteQueueEntry = useCallback(async (item: LoadingQueueDoc) => {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'loading_queue', item.id));
    if (item.hasPhoto) {
      batch.delete(doc(db, 'delivery_photos', item.id));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `loading_queue/${item.id}`);
    }
  }, []);

  const resetDailyData = useCallback(async () => {
    type Op = (b: ReturnType<typeof writeBatch>) => void;
    const ops: Op[] = [];

    for (const i of inspections) {
      ops.push((b) => b.delete(doc(db, 'inspections', i.id)));
    }
    for (const f of fuelLogs) {
      ops.push((b) => b.delete(doc(db, 'fuel_logs', f.id)));
    }
    for (const q of loadingQueue) {
      ops.push((b) => b.delete(doc(db, 'loading_queue', q.id)));
      if (q.hasPhoto) {
        ops.push((b) => b.delete(doc(db, 'delivery_photos', q.id)));
      }
    }
    for (const u of units) {
      if (u.lastCheckedDate === selectedDate) {
        ops.push((b) =>
          b.update(doc(db, 'units', u.id), {
            lastStatus: 'belum',
            lastCheckedDate: '',
            lastReporter: '',
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
    for (const a of aparUnits) {
      if (a.lastCheckedDate === selectedDate) {
        ops.push((b) =>
          b.update(doc(db, 'apar_units', a.id), {
            lastStatus: 'belum',
            lastCheckedDate: '',
            lastReporter: '',
            lastNotes: '',
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    const totalResetSolar = fuelLogs.reduce((sum, f) => sum + (Number(f.liters) || 0), 0);
    if (fuelStock && totalResetSolar > 0) {
      const restored = Math.min(
        100000,
        Math.max(0, Math.round((fuelStock.currentLiters + totalResetSolar) * 10) / 10)
      );
      ops.push((b) =>
        b.update(doc(db, 'fuel_stock', 'main'), {
          currentLiters: restored,
          capacityLiters: fuelStock.capacityLiters,
          minThresholdLiters: fuelStock.minThresholdLiters,
          lastNote: `Reset harian ${selectedDate} (+${totalResetSolar.toFixed(1)} L)`.slice(0, 200),
          updatedBy: 'Reset Harian',
          updatedAt: serverTimestamp(),
        })
      );
    }

    if (ops.length === 0) return;

    try {
      // Chunk maksimal 400 operasi per batch (batas Firestore 500)
      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        ops.slice(i, i + 400).forEach((fn) => fn(batch));
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `daily_reset/${selectedDate}`);
    }
  }, [aparUnits, fuelLogs, fuelStock, inspections, loadingQueue, selectedDate, units]);

  return {
    units,
    aparUnits,
    inspections,
    recentForkliftInspections,
    fuelLogs,
    recentFuelLogs,
    fuelStock,
    loadingQueue,
    emailLogs,
    loadingMaster,
    loadingDaily,
    syncError,
    renameForklift,
    submitInspection,
    updateInspection,
    deleteInspection,
    submitFuelLog,
    updateFuelLog,
    deleteFuelLog,
    setFuelStockConfig,
    addFuelStock,
    submitAparCheck,
    updateAparMaster,
    createQueueEntry,
    updateQueueEntry,
    deleteQueueEntry,
    updateQueueStatus,
    attachQueuePhoto,
    loadDeliveryPhoto,
    recordEmailLog,
    resetDailyData,
  };
}
