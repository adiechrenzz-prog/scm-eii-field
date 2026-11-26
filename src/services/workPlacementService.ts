import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  canManageWorkPlacements,
  EiSeedDefaults,
  normalizeWorkPlacement,
  sortWorkPlacements,
  type WorkPlacement,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const colRef = () =>
  collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'work_placements');

export function subscribeWorkPlacements(
  onData: (items: WorkPlacement[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: WorkPlacement[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId:
            typeof data.workspaceId === 'string'
              ? data.workspaceId
              : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          name: typeof data.name === 'string' ? data.name : '',
          description: typeof data.description === 'string' ? data.description : '',
          sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(sortWorkPlacements(items));
    },
    (error) => {
      console.error('work_placements snapshot error:', error);
      onError(error);
    }
  );
}

export async function ensureWorkPlacementsSeeded(
  userId: string,
  jobTitle?: string | null
): Promise<void> {
  if (!canManageWorkPlacements(jobTitle)) return;
  const uid = requireUserId(userId);
  let existing;
  try {
    existing = await getDocs(
      query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colRef().path);
  }
  if (!existing.empty) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  EiSeedDefaults.defaultWorkPlacements.forEach((wp, idx) => {
    batch.set(doc(colRef(), `wp_seed_${idx}`), {
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      name: wp.name,
      description: wp.description,
      sortOrder: idx,
      createdAt: now,
      updatedAt: now,
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colRef().path);
  }
}

export async function addWorkPlacement(
  userId: string,
  params: { name: string; description?: string }
): Promise<WorkPlacement> {
  const uid = requireUserId(userId);
  const cleanName = normalizeWorkPlacement(params.name).slice(0, 100);
  const cleanDesc = (params.description || '').trim().slice(0, 300);
  if (!cleanName) throw new Error('Nama Penempatan Kerja wajib diisi.');

  let existing;
  try {
    existing = await getDocs(
      query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colRef().path);
  }

  const dup = existing.docs.find(
    (d) => normalizeWorkPlacement(String(d.data().name || '')).toLowerCase() === cleanName.toLowerCase()
  );
  if (dup) {
    throw new Error(`Penempatan Kerja "${cleanName}" sudah ada.`);
  }

  const sortOrder = Math.max(0, Math.min(1000, existing.size));
  const docRef = doc(colRef());
  const payload = {
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    name: cleanName,
    description: cleanDesc,
    sortOrder,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docRef.path);
  }

  return {
    id: docRef.id,
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    name: cleanName,
    description: cleanDesc,
    sortOrder,
  };
}

export async function updateWorkPlacement(
  userId: string,
  existingPlacement: WorkPlacement,
  params: { name: string; description?: string }
): Promise<void> {
  requireUserId(userId);
  if (!existingPlacement.id) throw new Error('ID Penempatan Kerja tidak valid.');
  const cleanName = normalizeWorkPlacement(params.name).slice(0, 100);
  const cleanDesc = (params.description || '').trim().slice(0, 300);
  if (!cleanName) throw new Error('Nama Penempatan Kerja wajib diisi.');

  const docRef = doc(colRef(), existingPlacement.id);
  try {
    await updateDoc(docRef, {
      name: cleanName,
      description: cleanDesc,
      sortOrder: existingPlacement.sortOrder ?? 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function deleteWorkPlacement(
  userId: string,
  placementId: string
): Promise<void> {
  requireUserId(userId);
  if (!placementId) throw new Error('ID Penempatan Kerja tidak valid.');
  const docRef = doc(colRef(), placementId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}
