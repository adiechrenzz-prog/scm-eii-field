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
  EiSeedDefaults,
  normalizeWhatsappDisplay,
  normalizeWorkPlacement,
  WorkPositionStatus,
  type TeamMember,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const colRef = () => collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'team_members');

export function subscribeTeamMembers(
  onData: (members: TeamMember[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: TeamMember[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          workspaceId: typeof data.workspaceId === 'string' ? data.workspaceId : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          name: typeof data.name === 'string' ? data.name : '',
          role: typeof data.role === 'string' ? data.role : 'Teknisi Electrical & Instrumentation',
          specialty: typeof data.specialty === 'string' ? data.specialty : '',
          whatsappNumber: typeof data.whatsappNumber === 'string' ? data.whatsappNumber : '',
          workPlacement: typeof data.workPlacement === 'string' ? data.workPlacement : '',
          status: typeof data.status === 'string' ? data.status : WorkPositionStatus.KANTOR,
          workNote: typeof data.workNote === 'string' ? data.workNote : '',
          lastTime: typeof data.lastTime === 'string' ? data.lastTime : '-',
          sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      items.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      onData(items);
    },
    (error) => {
      console.error('team_members snapshot error:', error);
      onError(error);
    }
  );
}

export async function addTeamMember(
  userId: string,
  name: string,
  role: string,
  specialty: string,
  whatsappNumber: string,
  nextSortOrder: number,
  workPlacement: string = ''
): Promise<void> {
  const uid = requireUserId(userId);
  const cleanName = name.trim().slice(0, 80);
  const cleanRole = role.trim().slice(0, 80) || EiSeedDefaults.jobTitleOptions[0];
  const cleanSpecialty = specialty.trim().slice(0, 100) || 'SCM & EII Team';
  const cleanWhatsapp = normalizeWhatsappDisplay(whatsappNumber);
  const cleanPlacement = normalizeWorkPlacement(workPlacement).slice(0, 100);
  if (!cleanName) throw new Error('Nama anggota team wajib diisi.');

  const docRef = doc(colRef());
  const payload: Record<string, unknown> = {
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    name: cleanName,
    role: cleanRole,
    specialty: cleanSpecialty,
    whatsappNumber: cleanWhatsapp,
    status: WorkPositionStatus.KANTOR,
    workNote: '',
    lastTime: '08:00',
    sortOrder: Math.max(0, Math.min(500, Math.round(nextSortOrder))),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanPlacement) {
    payload.workPlacement = cleanPlacement;
  }

  try {
    await setDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docRef.path);
  }
}

export async function updateTeamMember(
  userId: string,
  memberId: string,
  name: string,
  role: string,
  specialty: string,
  whatsappNumber: string,
  workPlacement: string = ''
): Promise<void> {
  requireUserId(userId);
  if (!memberId) throw new Error('ID anggota team tidak valid.');
  const cleanName = name.trim().slice(0, 80);
  const cleanRole = role.trim().slice(0, 80) || EiSeedDefaults.jobTitleOptions[0];
  const cleanSpecialty = specialty.trim().slice(0, 100) || 'SCM & EII Team';
  const cleanWhatsapp = normalizeWhatsappDisplay(whatsappNumber);
  const cleanPlacement = normalizeWorkPlacement(workPlacement).slice(0, 100);
  if (!cleanName) throw new Error('Nama anggota team wajib diisi.');

  const docRef = doc(colRef(), memberId);
  try {
    await updateDoc(docRef, {
      name: cleanName,
      role: cleanRole,
      specialty: cleanSpecialty,
      whatsappNumber: cleanWhatsapp,
      workPlacement: cleanPlacement,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function syncTeamMembersPlacementRename(
  userId: string,
  oldPlacementName: string,
  newPlacementName: string
): Promise<void> {
  requireUserId(userId);
  const cleanOld = normalizeWorkPlacement(oldPlacementName).toLowerCase();
  const cleanNew = normalizeWorkPlacement(newPlacementName).slice(0, 100);
  if (!cleanOld || !cleanNew || cleanOld === cleanNew.toLowerCase()) return;

  const snap = await getDocs(
    query(colRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))
  );
  const matching = snap.docs.filter(
    (d) => normalizeWorkPlacement(String(d.data().workPlacement || '')).toLowerCase() === cleanOld
  );
  if (matching.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  matching.forEach((d) => {
    batch.update(d.ref, {
      workPlacement: cleanNew,
      updatedAt: now,
    });
  });
  await batch.commit();
}

export async function deleteTeamMember(userId: string, memberId: string): Promise<void> {
  requireUserId(userId);
  if (!memberId) throw new Error('ID anggota team tidak valid.');
  const docRef = doc(colRef(), memberId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}
