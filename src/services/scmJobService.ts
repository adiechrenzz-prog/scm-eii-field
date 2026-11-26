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
  nextScmJobStatus,
  normalizeWorkPlacement,
  parseScmJobStatus,
  sanitizePhotoList,
  ScmJobCategory,
  ScmJobStatus,
  type ScmJob,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const colRef = () => collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'scm_jobs');

export function subscribeScmJobs(
  onData: (items: ScmJob[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: ScmJob[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          jobCode: typeof data.jobCode === 'string' ? data.jobCode : '',
          category: typeof data.category === 'string' ? data.category : ScmJobCategory.PURCHASE_REQUEST,
          title: typeof data.title === 'string' ? data.title : '',
          referenceNumber: typeof data.referenceNumber === 'string' ? data.referenceNumber : '',
          picName: typeof data.picName === 'string' ? data.picName : '',
          destinationOrVendor: typeof data.destinationOrVendor === 'string' ? data.destinationOrVendor : '',
          workPlacement: typeof data.workPlacement === 'string' ? data.workPlacement : '',
          description: typeof data.description === 'string' ? data.description : '',
          status: typeof data.status === 'string' ? data.status : ScmJobStatus.OPEN,
          jobDate: typeof data.jobDate === 'string' ? data.jobDate : '',
          beforePhotoUri: typeof data.beforePhotoUri === 'string' ? data.beforePhotoUri : null,
          afterPhotoUri: typeof data.afterPhotoUri === 'string' ? data.afterPhotoUri : null,
          beforePhotoUris: Array.isArray(data.beforePhotoUris) ? data.beforePhotoUris.filter((x): x is string => typeof x === 'string') : [],
          afterPhotoUris: Array.isArray(data.afterPhotoUris) ? data.afterPhotoUris.filter((x): x is string => typeof x === 'string') : [],
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(EiSortHelpers.sortScmJobs(items));
    },
    (error) => {
      console.error('scm_jobs snapshot error:', error);
      onError(error);
    }
  );
}

export async function addScmJob(
  userId: string,
  params: {
    category: ScmJobCategory;
    title: string;
    referenceNumber: string;
    picName: string;
    destinationOrVendor: string;
    workPlacement?: string;
    description: string;
    status: ScmJobStatus;
    nextCodeNumber: number;
    beforePhotoUris?: string[];
    afterPhotoUris?: string[];
  }
): Promise<void> {
  const uid = requireUserId(userId);
  const cleanTitle = params.title.trim().slice(0, 140);
  const cleanRef = params.referenceNumber.trim().slice(0, 80);
  const cleanPic = params.picName.trim().slice(0, 80);
  const cleanDest = params.destinationOrVendor.trim().slice(0, 120);
  const cleanPlacement = normalizeWorkPlacement(params.workPlacement).slice(0, 100);
  const cleanDesc = params.description.trim().slice(0, 1000);
  const cleanBefore = sanitizePhotoList(params.beforePhotoUris || []);
  const cleanAfter = sanitizePhotoList(params.afterPhotoUris || []);

  if (!cleanTitle) throw new Error('Judul job / nama barang wajib diisi.');
  if (!cleanPic) throw new Error('PIC / Pemohon wajib diisi.');
  if (!cleanDesc) throw new Error('Rincian pekerjaan SCM wajib diisi.');

  const jobCode = `SCM-${String(params.nextCodeNumber).padStart(3, '0')}`.slice(0, 30);
  const jobDate = formatIndonesianDate(new Date()).slice(0, 40);
  const docRef = doc(colRef());

  const payload: Record<string, unknown> = {
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    jobCode,
    category: params.category,
    title: cleanTitle,
    referenceNumber: cleanRef,
    picName: cleanPic,
    destinationOrVendor: cleanDest,
    description: cleanDesc,
    status: params.status,
    jobDate,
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

export async function updateScmJob(
  userId: string,
  existingScmJob: ScmJob,
  params: {
    category: ScmJobCategory;
    title: string;
    referenceNumber: string;
    picName: string;
    destinationOrVendor: string;
    workPlacement?: string;
    description: string;
    status: ScmJobStatus;
    beforePhotoUris: string[];
    afterPhotoUris: string[];
  }
): Promise<void> {
  requireUserId(userId);
  if (!existingScmJob.id) throw new Error('ID job SCM tidak valid.');

  const cleanTitle = params.title.trim().slice(0, 140);
  const cleanRef = params.referenceNumber.trim().slice(0, 80);
  const cleanPic = params.picName.trim().slice(0, 80);
  const cleanDest = params.destinationOrVendor.trim().slice(0, 120);
  const cleanDesc = params.description.trim().slice(0, 1000);
  const cleanBefore = sanitizePhotoList(params.beforePhotoUris);
  const cleanAfter = sanitizePhotoList(params.afterPhotoUris);

  if (!cleanTitle) throw new Error('Judul job / nama barang wajib diisi.');
  if (!cleanPic) throw new Error('PIC / Pemohon wajib diisi.');
  if (!cleanDesc) throw new Error('Rincian pekerjaan SCM wajib diisi.');

  const updates: Record<string, unknown> = {
    category: params.category,
    title: cleanTitle,
    referenceNumber: cleanRef,
    picName: cleanPic,
    destinationOrVendor: cleanDest,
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
  } else if (existingScmJob.beforePhotoUri) {
    updates.beforePhotoUri = deleteField();
  }

  if (cleanAfter.length > 0) {
    updates.afterPhotoUri = cleanAfter[0];
  } else if (existingScmJob.afterPhotoUri) {
    updates.afterPhotoUri = deleteField();
  }

  const docRef = doc(colRef(), existingScmJob.id);
  try {
    await updateDoc(docRef, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function updateScmJobPhotos(
  userId: string,
  existingScmJob: ScmJob,
  isBeforePhoto: boolean,
  photoUris: string[]
): Promise<void> {
  requireUserId(userId);
  if (!existingScmJob.id) throw new Error('ID job SCM tidak valid.');

  const cleanList = sanitizePhotoList(photoUris);
  const singleField = isBeforePhoto ? 'beforePhotoUri' : 'afterPhotoUri';
  const listField = isBeforePhoto ? 'beforePhotoUris' : 'afterPhotoUris';
  const existingSingle = isBeforePhoto ? existingScmJob.beforePhotoUri : existingScmJob.afterPhotoUri;

  const updates: Record<string, unknown> = {
    [listField]: cleanList,
    updatedAt: serverTimestamp(),
  };

  if (cleanList.length > 0) {
    updates[singleField] = cleanList[0];
  } else if (existingSingle) {
    updates[singleField] = deleteField();
  }

  const docRef = doc(colRef(), existingScmJob.id);
  try {
    await updateDoc(docRef, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function cycleScmJobStatus(userId: string, scmJob: ScmJob): Promise<ScmJobStatus> {
  requireUserId(userId);
  if (!scmJob.id) throw new Error('ID job SCM tidak valid.');
  const nextStatus = nextScmJobStatus(parseScmJobStatus(scmJob.status));
  const docRef = doc(colRef(), scmJob.id);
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

export async function deleteScmJob(userId: string, scmJobId: string): Promise<void> {
  requireUserId(userId);
  if (!scmJobId) throw new Error('ID job SCM tidak valid.');
  const docRef = doc(colRef(), scmJobId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}
