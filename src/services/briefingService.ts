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
import { EiSeedDefaults, type BriefingNotice } from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const colRef = () => collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'briefings');

export function subscribeBriefings(
  onData: (items: BriefingNotice[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: BriefingNotice[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          badge: typeof data.badge === 'string' ? data.badge : 'SHIFT BRIEFING',
          timeTag: typeof data.timeTag === 'string' ? data.timeTag : 'Hari Ini',
          title: typeof data.title === 'string' ? data.title : '',
          summary: typeof data.summary === 'string' ? data.summary : '',
          isSafetyAlert: Boolean(data.isSafetyAlert),
          sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      items.sort((a, b) => a.sortOrder - b.sortOrder);
      onData(items);
    },
    (error) => {
      console.error('briefings snapshot error:', error);
      onError(error);
    }
  );
}

export async function addBriefing(
  userId: string,
  params: {
    badge: string;
    timeTag: string;
    title: string;
    summary: string;
    isSafetyAlert: boolean;
    nextSortOrder: number;
  }
): Promise<void> {
  const uid = requireUserId(userId);
  const cleanBadge = params.badge.trim().slice(0, 40);
  const cleanTimeTag = params.timeTag.trim().slice(0, 40);
  const cleanTitle = params.title.trim().slice(0, 100);
  const cleanSummary = params.summary.trim().slice(0, 500);

  if (!cleanBadge) throw new Error('Badge label wajib diisi.');
  if (!cleanTimeTag) throw new Error('Waktu / Shift wajib diisi.');
  if (!cleanTitle) throw new Error('Judul briefing wajib diisi.');
  if (!cleanSummary) throw new Error('Isi briefing wajib diisi.');

  const docRef = doc(colRef());
  try {
    await setDoc(docRef, {
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      badge: cleanBadge,
      timeTag: cleanTimeTag,
      title: cleanTitle,
      summary: cleanSummary,
      isSafetyAlert: params.isSafetyAlert,
      sortOrder: Math.max(0, Math.min(500, Math.round(params.nextSortOrder))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docRef.path);
  }
}

export async function updateBriefing(
  userId: string,
  briefingId: string,
  params: {
    badge: string;
    timeTag: string;
    title: string;
    summary: string;
    isSafetyAlert: boolean;
  }
): Promise<void> {
  requireUserId(userId);
  if (!briefingId) throw new Error('ID briefing tidak valid.');

  const cleanBadge = params.badge.trim().slice(0, 40);
  const cleanTimeTag = params.timeTag.trim().slice(0, 40);
  const cleanTitle = params.title.trim().slice(0, 100);
  const cleanSummary = params.summary.trim().slice(0, 500);

  if (!cleanBadge) throw new Error('Badge label wajib diisi.');
  if (!cleanTimeTag) throw new Error('Waktu / Shift wajib diisi.');
  if (!cleanTitle) throw new Error('Judul briefing wajib diisi.');
  if (!cleanSummary) throw new Error('Isi briefing wajib diisi.');

  const docRef = doc(colRef(), briefingId);
  try {
    await updateDoc(docRef, {
      badge: cleanBadge,
      timeTag: cleanTimeTag,
      title: cleanTitle,
      summary: cleanSummary,
      isSafetyAlert: params.isSafetyAlert,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function deleteBriefing(userId: string, briefingId: string): Promise<void> {
  requireUserId(userId);
  if (!briefingId) throw new Error('ID briefing tidak valid.');
  const docRef = doc(colRef(), briefingId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}
