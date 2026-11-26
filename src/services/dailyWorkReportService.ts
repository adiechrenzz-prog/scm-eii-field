import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  DailyReportCategory,
  DailyReportStatus,
  EiSeedDefaults,
  EiSortHelpers,
  formatIndonesianDate,
  nextDailyReportStatus,
  normalizeWorkPlacement,
  parseDailyReportStatus,
  sanitizePersonNameOnly,
  sanitizePhotoList,
  type DailyWorkReport,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const colRef = () => collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'daily_work_reports');

export function subscribeDailyWorkReports(
  onData: (items: DailyWorkReport[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: DailyWorkReport[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          reportCode: typeof data.reportCode === 'string' ? data.reportCode : '',
          workDate: typeof data.workDate === 'string' ? data.workDate : '',
          technicianName: typeof data.technicianName === 'string' ? data.technicianName : '',
          workPlacement: typeof data.workPlacement === 'string' ? data.workPlacement : '',
          category: typeof data.category === 'string' ? data.category : DailyReportCategory.DAILY_INSPECTION,
          equipmentName: typeof data.equipmentName === 'string' ? data.equipmentName : '',
          workLocation: typeof data.workLocation === 'string' ? data.workLocation : '',
          activityDescription: typeof data.activityDescription === 'string' ? data.activityDescription : '',
          startTime: typeof data.startTime === 'string' ? data.startTime : '08.00',
          endTime: typeof data.endTime === 'string' ? data.endTime : '09.00',
          workResult: typeof data.workResult === 'string' ? data.workResult : '',
          status: typeof data.status === 'string' ? data.status : DailyReportStatus.PROSES,
          issuesFound: typeof data.issuesFound === 'string' ? data.issuesFound : '-',
          photoUris: Array.isArray(data.photoUris) ? data.photoUris.filter((x): x is string => typeof x === 'string') : [],
          inventoryMovementType:
            data.inventoryMovementType === 'IN' || data.inventoryMovementType === 'OUT'
              ? data.inventoryMovementType
              : 'NONE',
          inventoryFieldName: typeof data.inventoryFieldName === 'string' ? data.inventoryFieldName : '',
          inventoryItemNumber: typeof data.inventoryItemNumber === 'string' ? data.inventoryItemNumber : '',
          inventoryItemName: typeof data.inventoryItemName === 'string' ? data.inventoryItemName : '',
          inventoryQty: typeof data.inventoryQty === 'number' ? data.inventoryQty : 0,
          inventoryUnitPrice: typeof data.inventoryUnitPrice === 'number' ? data.inventoryUnitPrice : 0,
          inventoryTotalPrice: typeof data.inventoryTotalPrice === 'number' ? data.inventoryTotalPrice : 0,
          inventoryDestination: typeof data.inventoryDestination === 'string' ? data.inventoryDestination : '',
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(EiSortHelpers.sortDailyWorkReports(items));
    },
    (error) => {
      console.error('daily_work_reports snapshot error:', error);
      onError(error);
    }
  );
}

export async function addDailyWorkReport(
  userId: string,
  params: {
    workDate: string;
    technicianName: string;
    workPlacement?: string;
    category: DailyReportCategory;
    equipmentName: string;
    workLocation: string;
    activityDescription: string;
    startTime: string;
    endTime: string;
    workResult: string;
    status: DailyReportStatus;
    issuesFound: string;
    nextCodeNumber: number;
    photoUris?: string[];
    inventoryMovementType?: 'NONE' | 'IN' | 'OUT';
    inventoryFieldName?: string;
    inventoryItemNumber?: string;
    inventoryItemName?: string;
    inventoryQty?: number;
    inventoryUnitPrice?: number;
    inventoryTotalPrice?: number;
    inventoryDestination?: string;
  }
): Promise<string> {
  const uid = requireUserId(userId);
  const fallbackDate = formatIndonesianDate(new Date());
  const cleanDate = (params.workDate || '').trim().slice(0, 40) || fallbackDate;
  const cleanTech = (sanitizePersonNameOnly(params.technicianName) || params.technicianName.trim()).slice(0, 80);
  const cleanEquip = params.equipmentName.trim().slice(0, 140);
  const cleanLocation = params.workLocation.trim().slice(0, 140);
  const cleanActivity = params.activityDescription.trim().slice(0, 1000);
  const cleanStart = (params.startTime || '').trim().slice(0, 20) || '08.00';
  const cleanEnd = (params.endTime || '').trim().slice(0, 20) || '09.00';
  const cleanResult = params.workResult.trim().slice(0, 500);
  const cleanIssues = (params.issuesFound || '').trim().slice(0, 500) || '-';
  const cleanPhotos = sanitizePhotoList(params.photoUris || []);

  if (!cleanTech) throw new Error('Nama teknisi wajib dipilih.');
  if (!cleanEquip) throw new Error('Nama equipment wajib diisi.');
  if (!cleanLocation) throw new Error('Lokasi pekerjaan wajib diisi.');
  if (!cleanActivity) throw new Error('Deskripsi aktivitas wajib diisi.');
  if (!cleanResult) throw new Error('Hasil pekerjaan wajib diisi.');

  const reportCode = `DWR-${String(params.nextCodeNumber).padStart(3, '0')}`.slice(0, 30);
  const docRef = doc(colRef());

  const payload: Record<string, unknown> = {
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    reportCode,
    workDate: cleanDate,
    technicianName: cleanTech,
    category: params.category,
    equipmentName: cleanEquip,
    workLocation: cleanLocation,
    activityDescription: cleanActivity,
    startTime: cleanStart,
    endTime: cleanEnd,
    workResult: cleanResult,
    status: params.status,
    issuesFound: cleanIssues,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const cleanPlacement = normalizeWorkPlacement(params.workPlacement).slice(0, 100);
  if (cleanPlacement) {
    payload.workPlacement = cleanPlacement;
  }
  if (cleanPhotos.length > 0) {
    payload.photoUris = cleanPhotos;
  }

  if (params.inventoryMovementType && params.inventoryMovementType !== 'NONE') {
    const qty = Math.max(0, Number(params.inventoryQty) || 0);
    const unitPrice = Math.max(0, Number(params.inventoryUnitPrice) || 0);
    const totalPrice = Math.max(0, Number(params.inventoryTotalPrice) || qty * unitPrice);
    payload.inventoryMovementType = params.inventoryMovementType;
    payload.inventoryFieldName = (params.inventoryFieldName || '').trim().slice(0, 120);
    payload.inventoryItemNumber = (params.inventoryItemNumber || '').trim().slice(0, 80);
    payload.inventoryItemName = (params.inventoryItemName || '').trim().slice(0, 140);
    payload.inventoryQty = qty;
    payload.inventoryUnitPrice = unitPrice;
    payload.inventoryTotalPrice = totalPrice;
    payload.inventoryDestination = (params.inventoryDestination || '').trim().slice(0, 120);
  }

  try {
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docRef.path);
  }
  return reportCode;
}

export async function updateDailyWorkReport(
  userId: string,
  existingReport: DailyWorkReport,
  params: {
    workDate: string;
    technicianName: string;
    workPlacement?: string;
    category: DailyReportCategory;
    equipmentName: string;
    workLocation: string;
    activityDescription: string;
    startTime: string;
    endTime: string;
    workResult: string;
    status: DailyReportStatus;
    issuesFound: string;
    photoUris: string[];
    inventoryMovementType?: 'NONE' | 'IN' | 'OUT';
    inventoryFieldName?: string;
    inventoryItemNumber?: string;
    inventoryItemName?: string;
    inventoryQty?: number;
    inventoryUnitPrice?: number;
    inventoryTotalPrice?: number;
    inventoryDestination?: string;
  }
): Promise<void> {
  requireUserId(userId);
  if (!existingReport.id) throw new Error('ID laporan harian tidak valid.');

  const fallbackDate = formatIndonesianDate(new Date());
  const cleanDate = (params.workDate || '').trim().slice(0, 40) || fallbackDate;
  const cleanTech = (sanitizePersonNameOnly(params.technicianName) || params.technicianName.trim()).slice(0, 80);
  const cleanEquip = params.equipmentName.trim().slice(0, 140);
  const cleanLocation = params.workLocation.trim().slice(0, 140);
  const cleanActivity = params.activityDescription.trim().slice(0, 1000);
  const cleanStart = (params.startTime || '').trim().slice(0, 20) || '08.00';
  const cleanEnd = (params.endTime || '').trim().slice(0, 20) || '09.00';
  const cleanResult = params.workResult.trim().slice(0, 500);
  const cleanIssues = (params.issuesFound || '').trim().slice(0, 500) || '-';
  const cleanPhotos = sanitizePhotoList(params.photoUris);

  if (!cleanTech) throw new Error('Nama teknisi wajib dipilih.');
  if (!cleanEquip) throw new Error('Nama equipment wajib diisi.');
  if (!cleanLocation) throw new Error('Lokasi pekerjaan wajib diisi.');
  if (!cleanActivity) throw new Error('Deskripsi aktivitas wajib diisi.');
  if (!cleanResult) throw new Error('Hasil pekerjaan wajib diisi.');

  const docRef = doc(colRef(), existingReport.id);
  const updatePayload: Record<string, unknown> = {
    workDate: cleanDate,
    technicianName: cleanTech,
    category: params.category,
    equipmentName: cleanEquip,
    workLocation: cleanLocation,
    activityDescription: cleanActivity,
    startTime: cleanStart,
    endTime: cleanEnd,
    workResult: cleanResult,
    status: params.status,
    issuesFound: cleanIssues,
    photoUris: cleanPhotos,
    updatedAt: serverTimestamp(),
  };

  if (params.workPlacement !== undefined) {
    updatePayload.workPlacement = normalizeWorkPlacement(params.workPlacement).slice(0, 100);
  }

  if (params.inventoryMovementType) {
    const qty = Math.max(0, Number(params.inventoryQty) || 0);
    const unitPrice = Math.max(0, Number(params.inventoryUnitPrice) || 0);
    const totalPrice = Math.max(0, Number(params.inventoryTotalPrice) || qty * unitPrice);
    updatePayload.inventoryMovementType = params.inventoryMovementType;
    updatePayload.inventoryFieldName = (params.inventoryFieldName || '').trim().slice(0, 120);
    updatePayload.inventoryItemNumber = (params.inventoryItemNumber || '').trim().slice(0, 80);
    updatePayload.inventoryItemName = (params.inventoryItemName || '').trim().slice(0, 140);
    updatePayload.inventoryQty = qty;
    updatePayload.inventoryUnitPrice = unitPrice;
    updatePayload.inventoryTotalPrice = totalPrice;
    updatePayload.inventoryDestination = (params.inventoryDestination || '').trim().slice(0, 120);
  }

  try {
    await updateDoc(docRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function updateDailyWorkReportPhotos(
  userId: string,
  reportId: string,
  photoUris: string[]
): Promise<void> {
  requireUserId(userId);
  if (!reportId) throw new Error('ID laporan harian tidak valid.');
  const cleanPhotos = sanitizePhotoList(photoUris);
  const docRef = doc(colRef(), reportId);
  try {
    await updateDoc(docRef, {
      photoUris: cleanPhotos,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function cycleDailyWorkReportStatus(
  userId: string,
  report: DailyWorkReport
): Promise<DailyReportStatus> {
  requireUserId(userId);
  if (!report.id) throw new Error('ID laporan harian tidak valid.');
  const nextStatus = nextDailyReportStatus(parseDailyReportStatus(report.status));
  const docRef = doc(colRef(), report.id);
  try {
    await updateDoc(docRef, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    return nextStatus;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function deleteDailyWorkReport(userId: string, reportId: string): Promise<void> {
  requireUserId(userId);
  if (!reportId) throw new Error('ID laporan harian tidak valid.');
  const docRef = doc(colRef(), reportId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}
