import {
  collection,
  deleteDoc,
  deleteField,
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
  EiSeedDefaults,
  EiSortHelpers,
  formatIndonesianDate,
  nextWorkOrderStatus,
  normalizeWorkPlacement,
  parseWorkOrderStatus,
  sanitizePhotoList,
  WorkOrderCategory,
  WorkOrderStatus,
  type WorkOrder,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const colRef = () => collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'work_orders');

export function subscribeWorkOrders(
  onData: (items: WorkOrder[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: WorkOrder[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          woCode: typeof data.woCode === 'string' ? data.woCode : '',
          category: typeof data.category === 'string' ? data.category : WorkOrderCategory.PM,
          equipmentTag: typeof data.equipmentTag === 'string' ? data.equipmentTag : '',
          technician: typeof data.technician === 'string' ? data.technician : '',
          workPlacement: typeof data.workPlacement === 'string' ? data.workPlacement : '',
          description: typeof data.description === 'string' ? data.description : '',
          status: typeof data.status === 'string' ? data.status : WorkOrderStatus.OPEN,
          reportDate: typeof data.reportDate === 'string' ? data.reportDate : '',
          beforePhotoUri: typeof data.beforePhotoUri === 'string' ? data.beforePhotoUri : null,
          afterPhotoUri: typeof data.afterPhotoUri === 'string' ? data.afterPhotoUri : null,
          beforePhotoUris: Array.isArray(data.beforePhotoUris) ? data.beforePhotoUris.filter((x): x is string => typeof x === 'string') : [],
          afterPhotoUris: Array.isArray(data.afterPhotoUris) ? data.afterPhotoUris.filter((x): x is string => typeof x === 'string') : [],
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(EiSortHelpers.sortWorkOrders(items));
    },
    (error) => {
      console.error('work_orders snapshot error:', error);
      onError(error);
    }
  );
}

export async function addWorkOrder(
  userId: string,
  params: {
    category: WorkOrderCategory;
    equipmentTag: string;
    technician: string;
    workPlacement?: string;
    description: string;
    status: WorkOrderStatus;
    nextCodeNumber: number;
    beforePhotoUris?: string[];
    afterPhotoUris?: string[];
  }
): Promise<void> {
  const uid = requireUserId(userId);
  const cleanTag = params.equipmentTag.trim().slice(0, 120);
  const cleanTech = params.technician.trim().slice(0, 80);
  const cleanPlacement = normalizeWorkPlacement(params.workPlacement).slice(0, 100);
  const cleanDesc = params.description.trim().slice(0, 1000);
  const cleanBefore = sanitizePhotoList(params.beforePhotoUris || []);
  const cleanAfter = sanitizePhotoList(params.afterPhotoUris || []);

  if (!cleanTag) throw new Error('Tag Number / Pekerjaan wajib diisi.');
  if (!cleanTech) throw new Error('Teknisi pelaksana wajib dipilih.');
  if (!cleanDesc) throw new Error('Deskripsi temuan wajib diisi.');

  const woCode = `WO-${String(params.nextCodeNumber).padStart(3, '0')}`.slice(0, 30);
  const reportDate = formatIndonesianDate(new Date()).slice(0, 40);
  const docRef = doc(colRef());

  const payload: Record<string, unknown> = {
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    woCode,
    category: params.category,
    equipmentTag: cleanTag,
    technician: cleanTech,
    description: cleanDesc,
    status: params.status,
    reportDate,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanPlacement) {
    payload.workPlacement = cleanPlacement;
  }

  if (cleanBefore.length > 0) {
    payload.beforePhotoUri = cleanBefore[0];
    payload.beforePhotoUris = cleanBefore;
  }
  if (cleanAfter.length > 0) {
    payload.afterPhotoUri = cleanAfter[0];
    payload.afterPhotoUris = cleanAfter;
  }

  try {
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docRef.path);
  }
}

export async function updateWorkOrder(
  userId: string,
  existingWorkOrder: WorkOrder,
  params: {
    category: WorkOrderCategory;
    equipmentTag: string;
    technician: string;
    workPlacement?: string;
    description: string;
    status: WorkOrderStatus;
    beforePhotoUris: string[];
    afterPhotoUris: string[];
  }
): Promise<void> {
  requireUserId(userId);
  if (!existingWorkOrder.id) throw new Error('Work order ID tidak valid.');

  const cleanTag = params.equipmentTag.trim().slice(0, 120);
  const cleanTech = params.technician.trim().slice(0, 80);
  const cleanDesc = params.description.trim().slice(0, 1000);
  const cleanBefore = sanitizePhotoList(params.beforePhotoUris);
  const cleanAfter = sanitizePhotoList(params.afterPhotoUris);

  if (!cleanTag) throw new Error('Tag Number / Pekerjaan wajib diisi.');
  if (!cleanTech) throw new Error('Teknisi pelaksana wajib dipilih.');
  if (!cleanDesc) throw new Error('Deskripsi temuan wajib diisi.');

  const updates: Record<string, unknown> = {
    category: params.category,
    equipmentTag: cleanTag,
    technician: cleanTech,
    description: cleanDesc,
    status: params.status,
    beforePhotoUris: cleanBefore,
    afterPhotoUris: cleanAfter,
    updatedAt: serverTimestamp(),
  };
  if (params.workPlacement !== undefined) {
    updates.workPlacement = normalizeWorkPlacement(params.workPlacement).slice(0, 100);
  }

  if (cleanBefore.length > 0) {
    updates.beforePhotoUri = cleanBefore[0];
  } else if (existingWorkOrder.beforePhotoUri) {
    updates.beforePhotoUri = deleteField();
  }

  if (cleanAfter.length > 0) {
    updates.afterPhotoUri = cleanAfter[0];
  } else if (existingWorkOrder.afterPhotoUri) {
    updates.afterPhotoUri = deleteField();
  }

  const docRef = doc(colRef(), existingWorkOrder.id);
  try {
    await updateDoc(docRef, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function updateWorkOrderPhotos(
  userId: string,
  existingWorkOrder: WorkOrder,
  isBeforePhoto: boolean,
  photoUris: string[]
): Promise<void> {
  requireUserId(userId);
  if (!existingWorkOrder.id) throw new Error('Work order ID tidak valid.');

  const cleanList = sanitizePhotoList(photoUris);
  const singleField = isBeforePhoto ? 'beforePhotoUri' : 'afterPhotoUri';
  const listField = isBeforePhoto ? 'beforePhotoUris' : 'afterPhotoUris';
  const existingSingle = isBeforePhoto ? existingWorkOrder.beforePhotoUri : existingWorkOrder.afterPhotoUri;

  const updates: Record<string, unknown> = {
    [listField]: cleanList,
    updatedAt: serverTimestamp(),
  };

  if (cleanList.length > 0) {
    updates[singleField] = cleanList[0];
  } else if (existingSingle) {
    updates[singleField] = deleteField();
  }

  const docRef = doc(colRef(), existingWorkOrder.id);
  try {
    await updateDoc(docRef, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function cycleWorkOrderStatus(userId: string, workOrder: WorkOrder): Promise<WorkOrderStatus> {
  requireUserId(userId);
  if (!workOrder.id) throw new Error('Work order ID tidak valid.');
  const nextStatus = nextWorkOrderStatus(parseWorkOrderStatus(workOrder.status));
  const docRef = doc(colRef(), workOrder.id);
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

export async function deleteWorkOrder(userId: string, workOrderId: string): Promise<void> {
  requireUserId(userId);
  if (!workOrderId) throw new Error('Work order ID tidak valid.');
  const docRef = doc(colRef(), workOrderId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}
