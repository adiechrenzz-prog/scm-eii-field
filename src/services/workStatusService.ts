import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  EiSeedDefaults,
  EiSortHelpers,
  formatTimeLabel,
  WORK_POSITION_META,
  WorkPositionStatus,
  type WorkStatusLog,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const colRef = () => collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'work_status_logs');

export function subscribeWorkStatusLogs(
  onData: (logs: WorkStatusLog[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: WorkStatusLog[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          personName: typeof data.personName === 'string' ? data.personName : '',
          workStatus: typeof data.workStatus === 'string' ? data.workStatus : WorkPositionStatus.KANTOR,
          destinationNote: typeof data.destinationNote === 'string' ? data.destinationNote : '',
          timeLabel: typeof data.timeLabel === 'string' ? data.timeLabel : '',
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      items.sort((a, b) => EiSortHelpers.timestampMillis(b.createdAt) - EiSortHelpers.timestampMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      console.error('work_status_logs snapshot error:', error);
      onError(error);
    }
  );
}

export async function submitWorkStatus(
  userId: string,
  personName: string,
  workStatus: WorkPositionStatus,
  destinationNote: string,
  matchingMemberId: string | null
): Promise<void> {
  const uid = requireUserId(userId);
  const cleanPerson = personName.trim().slice(0, 80);
  const cleanNote = destinationNote.trim().slice(0, 200);
  if (!cleanPerson) throw new Error('Nama personel wajib dipilih.');
  if (WORK_POSITION_META[workStatus].requiresDestinationNote && !cleanNote) {
    throw new Error(`Keterangan tujuan / kemana wajib diisi untuk ${workStatus}.`);
  }

  const timeLabel = formatTimeLabel(new Date());
  const logRef = doc(colRef());
  const batch = writeBatch(db);

  batch.set(logRef, {
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    personName: cleanPerson,
    workStatus,
    destinationNote: cleanNote,
    timeLabel,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (matchingMemberId) {
    const memberRef = doc(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'team_members', matchingMemberId);
    batch.update(memberRef, {
      status: workStatus,
      workNote: cleanNote,
      lastTime: timeLabel,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, logRef.path);
  }
}

export async function deleteWorkStatusLog(userId: string, logId: string): Promise<void> {
  requireUserId(userId);
  if (!logId) throw new Error('ID log posisi tidak valid.');
  const logRef = doc(colRef(), logId);
  try {
    await deleteDoc(logRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, logRef.path);
  }
}

export async function deletePersonPositionsAndMember(
  userId: string,
  matchingMemberId: string | null,
  matchingLogIds: string[]
): Promise<void> {
  requireUserId(userId);
  const batch = writeBatch(db);
  let opCount = 0;

  if (matchingMemberId) {
    const memberRef = doc(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'team_members', matchingMemberId);
    batch.delete(memberRef);
    opCount += 1;
  }

  for (const logId of matchingLogIds) {
    if (!logId) continue;
    batch.delete(doc(colRef(), logId));
    opCount += 1;
  }

  if (opCount === 0) return;
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/work_status_logs`);
  }
}
