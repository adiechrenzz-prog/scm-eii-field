import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import {
  DailyReportCategory,
  DailyReportStatus,
  EiSeedDefaults,
  formatIndonesianDate,
  roleForJobTitle,
  RoleMode,
  sanitizePhotoList,
  ScmJobStatus,
  WorkOrderCategory,
  WorkOrderStatus,
  WorkPositionStatus,
  type WorkspaceProfile,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  }
  if (uid !== expectedUserId) {
    throw new Error('Sesi akun berubah; operasi dibatalkan.');
  }
  return uid;
}

export function subscribeUserProfile(
  userId: string,
  onData: (profile: WorkspaceProfile | null) => void,
  onError: (err: Error) => void
): () => void {
  const docPath = `users/${userId}`;
  const docRef = doc(db, 'users', userId);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const d = snapshot.data();
      onData({
        userId: typeof d.userId === 'string' ? d.userId : userId,
        displayName: typeof d.displayName === 'string' ? d.displayName : '',
        jobTitle: typeof d.jobTitle === 'string' ? d.jobTitle : EiSeedDefaults.DEFAULT_JOB_TITLE,
        region: typeof d.region === 'string' ? d.region : EiSeedDefaults.DEFAULT_REGION,
        workPlacement: typeof d.workPlacement === 'string' ? d.workPlacement : '',
        activeRole: typeof d.activeRole === 'string' ? d.activeRole : RoleMode.SUPERVISOR,
        activeMemberName: typeof d.activeMemberName === 'string' ? d.activeMemberName : '',
        initialized: Boolean(d.initialized),
        profileCompleted: d.profileCompleted === undefined ? true : Boolean(d.profileCompleted),
        createdAt: d.createdAt ?? null,
        updatedAt: d.updatedAt ?? null,
      });
    },
    (error) => {
      console.error(`Profile snapshot error at ${docPath}:`, error);
      onError(error);
    }
  );
}

export async function ensureWorkspaceSeeded(
  userId: string,
  defaultDisplayName: string
): Promise<void> {
  const uid = requireUserId(userId);
  const cleanDisplayName = (defaultDisplayName || '').trim().slice(0, 80) || EiSeedDefaults.SUPERVISOR_NAME;
  const userRef = doc(db, 'users', uid);
  const userDocPath = `users/${uid}`;

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        userId: uid,
        displayName: cleanDisplayName,
        jobTitle: EiSeedDefaults.DEFAULT_JOB_TITLE,
        region: EiSeedDefaults.DEFAULT_REGION,
        activeRole: RoleMode.SUPERVISOR,
        activeMemberName: cleanDisplayName,
        initialized: true,
        profileCompleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const wsRef = doc(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID);
    const wsSnap = await getDoc(wsRef);
    if (wsSnap.exists()) {
      return;
    }

    // Seed shared workspace ONLY if it does not yet exist (matches EiTeamRepository.kt)
    const batch = writeBatch(db);
    const now = serverTimestamp();
    const wsId = EiSeedDefaults.SHARED_WORKSPACE_ID;

    batch.set(wsRef, {
      workspaceId: wsId,
      userId: uid,
      initialized: true,
      createdAt: now,
      updatedAt: now,
    });

    const initialTeam: Array<[string, string, string, WorkPositionStatus, string]> = [
      [EiSeedDefaults.SUPERVISOR_NAME, 'Supervisor EII', 'Lead SCM & Electrical Instrumentation', WorkPositionStatus.KANTOR, '08:00'],
      [EiSeedDefaults.TEKNISI_1_NAME, 'Teknisi', 'Instrument & Calibration', WorkPositionStatus.WORKSHOP, '08:00'],
      [EiSeedDefaults.TEKNISI_2_NAME, 'Teknisi', 'Electrical Power & Motor', WorkPositionStatus.WORKSHOP, '08:00'],
      [EiSeedDefaults.TEKNISI_3_NAME, 'Ass. Teknisi', 'Instrument & Transmitter', WorkPositionStatus.KANTOR, '08:00'],
      [EiSeedDefaults.TEKNISI_4_NAME, 'Leader Field', 'Electrical Panel & Wiring', WorkPositionStatus.WORKSHOP, '08:00'],
      [EiSeedDefaults.TEKNISI_5_NAME, 'Teknisi', 'Rotating & PLC Skid', WorkPositionStatus.WORKSHOP, '08:00'],
      [EiSeedDefaults.TEKNISI_6_NAME, 'Admin Field', 'Pengadaan & Logistik', WorkPositionStatus.KANTOR, '08:00'],
    ];

    initialTeam.forEach(([name, role, specialty, status, lastTime], idx) => {
      batch.set(doc(wsRef, 'team_members', `member_${idx}`), {
        workspaceId: wsId,
        userId: uid,
        name,
        role,
        specialty,
        whatsappNumber: '',
        status,
        workNote: '',
        lastTime,
        sortOrder: idx,
        createdAt: now,
        updatedAt: now,
      });
    });

    const dateStr = formatIndonesianDate(new Date());
    const initialWorkOrders: Array<[string, WorkOrderCategory, string, string, string, WorkOrderStatus]> = [
      ['WO-001', WorkOrderCategory.PM, 'PT-101A (Suction Pressure)', EiSeedDefaults.TEKNISI_1_NAME, 'Cek kalibrasi 4-20mA dan pembersihan impulse line.', WorkOrderStatus.DONE],
      ['WO-002', WorkOrderCategory.BREAKDOWN, 'MTR-204 (Cooling Fan)', EiSeedDefaults.TEKNISI_2_NAME, 'Thermal overload trip, pengecekan megger insulasi motor & contactor.', WorkOrderStatus.IN_PROGRESS],
      ['WO-003', WorkOrderCategory.CM, 'PLC-S7-1200 Skid 02', EiSeedDefaults.TEKNISI_5_NAME, 'Penggantian module analog input SM1231 channel 2 rusak.', WorkOrderStatus.OPEN],
      ['WO-004', WorkOrderCategory.FUNCTION_TEST, 'PSV-301 & Solenoid Valve', EiSeedDefaults.TEKNISI_3_NAME, 'Inspeksi visual dan function test solenoid shutdown valve.', WorkOrderStatus.IN_PROGRESS],
    ];
    initialWorkOrders.forEach(([woCode, category, equipmentTag, technician, description, status], idx) => {
      batch.set(doc(wsRef, 'work_orders', `wo_seed_${idx + 1}`), {
        workspaceId: wsId,
        userId: uid,
        woCode,
        category,
        equipmentTag,
        technician,
        description,
        status,
        reportDate: dateStr,
        createdAt: now,
        updatedAt: now,
      });
    });

    const initialStatuses: Array<[string, WorkPositionStatus, string, string]> = [
      [EiSeedDefaults.TEKNISI_1_NAME, WorkPositionStatus.WORKSHOP, '', `08:00 • ${dateStr}`],
      [EiSeedDefaults.TEKNISI_6_NAME, WorkPositionStatus.KANTOR, '', `08:00 • ${dateStr}`],
    ];
    initialStatuses.forEach(([personName, workStatus, destinationNote, timeLabel], idx) => {
      batch.set(doc(wsRef, 'work_status_logs', `ws_seed_${idx + 1}`), {
        workspaceId: wsId,
        userId: uid,
        personName,
        workStatus,
        destinationNote,
        timeLabel: timeLabel.slice(0, 40),
        createdAt: now,
        updatedAt: now,
      });
    });

    EiSeedDefaults.briefings.forEach((notice, idx) => {
      batch.set(doc(wsRef, 'briefings', `brief_seed_${idx + 1}`), {
        workspaceId: wsId,
        userId: uid,
        badge: notice.badge,
        timeTag: notice.timeTag,
        title: notice.title,
        summary: notice.summary,
        isSafetyAlert: notice.isSafetyAlert,
        sortOrder: idx,
        createdAt: now,
        updatedAt: now,
      });
    });

    EiSeedDefaults.scmJobs.forEach((scm, idx) => {
      const code = `SCM-${String(idx + 1).padStart(3, '0')}`;
      batch.set(doc(wsRef, 'scm_jobs', `scm_seed_${idx + 1}`), {
        workspaceId: wsId,
        userId: uid,
        jobCode: code,
        category: scm.category,
        title: scm.title,
        referenceNumber: scm.referenceNumber,
        picName: scm.picName,
        destinationOrVendor: scm.destinationOrVendor,
        description: scm.description,
        status: scm.status,
        jobDate: dateStr,
        createdAt: now,
        updatedAt: now,
      });
    });

    const seedDailyReports: Array<[string, string, string, DailyReportCategory, string, string, string, string, string, string, DailyReportStatus, string]> = [
      ['DWR-001', dateStr, EiSeedDefaults.TEKNISI_1_NAME, DailyReportCategory.OTHER_ACTIVITY, 'All Plant Area', 'Control Room / Workshop', 'Morning briefing & koordinasi safety harian', '08.00', '08.30', 'Rencana kerja shift disepakati seluruh personel', DailyReportStatus.SELESAI, '-'],
      ['DWR-002', dateStr, EiSeedDefaults.TEKNISI_1_NAME, DailyReportCategory.DAILY_INSPECTION, 'PT-101 Pressure Transmitter', 'Compressor Skid 01', 'Pemeriksaan pressure transmitter dan pengecekan impulse line', '08.30', '10.00', 'Zero drift normal, pembacaan 4-20mA akurat', DailyReportStatus.SELESAI, '-'],
      ['DWR-003', dateStr, EiSeedDefaults.TEKNISI_3_NAME, DailyReportCategory.CALIBRATION, 'TT-204 Temperature Transmitter', 'Process Line Area B', 'Kalibrasi temperature transmitter', '10.00', '12.00', 'Terkalibrasi 5 titik (0-150 C) deviasi < 0.2%', DailyReportStatus.SELESAI, '-'],
    ];
    seedDailyReports.forEach((row, idx) => {
      batch.set(doc(wsRef, 'daily_work_reports', `dwr_seed_${idx + 1}`), {
        workspaceId: wsId,
        userId: uid,
        reportCode: row[0],
        workDate: row[1],
        technicianName: row[2],
        category: row[3],
        equipmentName: row[4],
        workLocation: row[5],
        activityDescription: row[6],
        startTime: row[7],
        endTime: row[8],
        workResult: row[9],
        status: row[10],
        issuesFound: row[11],
        createdAt: now,
        updatedAt: now,
      });
    });

    // Preserve empty unused collection check reference so unused imports stay clean
    void getDocs;
    void collection;
    void sanitizePhotoList;

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userDocPath);
  }
}

export async function completeWorkerProfile(
  userId: string,
  workerName: string,
  jobTitle: string,
  region: string = EiSeedDefaults.DEFAULT_REGION,
  workPlacement: string = EiSeedDefaults.DEFAULT_WORK_PLACEMENT
): Promise<void> {
  const uid = requireUserId(userId);
  const cleanName = workerName.trim().slice(0, 80);
  const cleanJob = (jobTitle || '').trim().slice(0, 80) || EiSeedDefaults.DEFAULT_JOB_TITLE;
  const cleanRegion = (region || '').trim().slice(0, 80) || EiSeedDefaults.DEFAULT_REGION;
  const cleanPlacement = (workPlacement || '').trim().slice(0, 100);
  if (!cleanName) throw new Error('Nama pekerja wajib diisi.');
  if (!cleanPlacement) throw new Error('Penempatan kerja wajib dipilih.');
  const derivedRole = roleForJobTitle(cleanJob);

  const docPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      jobTitle: cleanJob,
      region: cleanRegion,
      workPlacement: cleanPlacement,
      activeRole: derivedRole,
      activeMemberName: cleanName,
      profileCompleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}
