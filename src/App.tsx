import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlarmClockCheck, AlertCircle, CheckCircle2, Loader2, LogOut, X } from 'lucide-react';
import logoSinerco from './assets/logo_sinerco.png';
import { BriefingModal } from './components/BriefingModal';
import { PhotoLightboxModal } from './components/CloudPhoto';
import { DailyWorkReportModal } from './components/DailyWorkReportModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScmJobModal } from './components/ScmJobModal';
import { TeamMemberModal } from './components/TeamMemberModal';
import { WhatsAppReminderModal } from './components/WhatsAppReminderModal';
import { WorkOrderModal } from './components/WorkOrderModal';
import { WorkStatusModal } from './components/WorkStatusModal';
import { useEiWorkspace } from './hooks/useEiWorkspace';
import { AppLayout, type MainTab } from './layouts/AppLayout';
import {
  canEditOrDeleteData,
  canManageWorkPlacements,
  DailyReportCategory,
  EiSeedDefaults,
  EiSortHelpers,
  hasAllPlacementAccess,
  normalizeWorkPlacement,
  parseWorkOrderStatus,
  parseWorkPositionStatus,
  sanitizePersonNameOnly,
  ScmJobCategory,
  sortInventoryFields,
  WorkOrderCategory,
  WorkOrderStatus,
  WorkPositionStatus,
  type BriefingNotice,
  type DailyWorkReport,
  type InventoryField,
  type InventoryItem,
  type InventoryTransaction,
  type ScmJob,
  type TeamMember,
  type WorkOrder,
} from './models/eiModels';
import { ActivityPage, type ActivitySubTab } from './pages/ActivityPage';
import { AuthPage } from './pages/AuthPage';
import { HomePage } from './pages/HomePage';
import { InventoryPage } from './pages/InventoryPage';
import { PositionsPage } from './pages/PositionsPage';
import { ProfileSetupPage } from './pages/ProfileSetupPage';
import { ReportsPage } from './pages/ReportsPage';
import { TeamPage } from './pages/TeamPage';
import { signOutAccount } from './services/authService';
import { addBriefing, deleteBriefing, updateBriefing } from './services/briefingService';
import {
  addDailyWorkReport,
  cycleDailyWorkReportStatus,
  deleteDailyWorkReport,
  updateDailyWorkReport,
  updateDailyWorkReportPhotos,
} from './services/dailyWorkReportService';
import {
  addCatalogItem,
  addInventoryDestination,
  addInventoryField,
  addInventoryItem,
  addInventoryTransaction,
  deleteCatalogItem,
  deleteInventoryDestination,
  deleteInventoryField,
  deleteInventoryItem,
  deleteInventoryTransaction,
  importInventoryDatabaseBatch,
  importInventoryTransactionsBatch,
  updateCatalogItem,
  updateInventoryDestination,
  updateInventoryField,
  updateInventoryItem,
  updateInventoryTransaction,
} from './services/inventoryService';
import {
  addScmJob,
  cycleScmJobStatus,
  deleteScmJob,
  updateScmJob,
  updateScmJobPhotos,
} from './services/scmJobService';
import {
  addTeamMember,
  syncTeamMembersPlacementRename,
  updateTeamMember,
} from './services/teamMemberService';
import { completeWorkerProfile } from './services/userProfileService';
import {
  addWorkOrder,
  cycleWorkOrderStatus,
  deleteWorkOrder,
  updateWorkOrder,
  updateWorkOrderPhotos,
} from './services/workOrderService';
import {
  addWorkPlacement,
  deleteWorkPlacement,
  updateWorkPlacement,
} from './services/workPlacementService';
import {
  deletePersonPositionsAndMember,
  deleteWorkStatusLog,
  submitWorkStatus,
} from './services/workStatusService';
import { useCustomJobTitles } from './utils/customJobTitles';
import {
  exportInventoryDatabaseTemplate,
  exportInventoryToExcel,
  exportInventoryToPdf,
  exportInventoryTransactionsDatabase,
  exportReportsToExcel,
  exportReportsToPdf,
} from './utils/reportExporter';
import {
  formatSenderLabel,
  resolveSender,
  sendBrowserReminderNotification,
  shouldFire1600WibReminderNow,
} from './utils/whatsappReminder';

type ActiveModal =
  | {
      type: 'WORK_ORDER';
      mode: 'create' | 'edit' | 'photo';
      category: WorkOrderCategory;
      workOrder?: WorkOrder | null;
    }
  | {
      type: 'DAILY_REPORT';
      mode: 'create' | 'edit' | 'photo';
      category: DailyReportCategory;
      report?: DailyWorkReport | null;
    }
  | {
      type: 'SCM_JOB';
      mode: 'create' | 'edit' | 'photo';
      category: ScmJobCategory;
      scmJob?: ScmJob | null;
    }
  | { type: 'WORK_STATUS'; initialPersonName?: string | null }
  | { type: 'BRIEFING'; briefing?: BriefingNotice | null }
  | { type: 'TEAM_MEMBER'; member?: TeamMember | null }
  | { type: 'WA_REMINDER' }
  | { type: 'SIGN_OUT_CONFIRM' }
  | null;

function PortalContent() {
  const workspace = useEiWorkspace();
  const {
    authReady,
    user,
    profile,
    profileLoaded,
    teamMembers,
    workPlacements,
    workOrders,
    workStatusLogs,
    briefings,
    scmJobs,
    dailyWorkReports,
    inventoryFields,
    inventoryCatalog,
    inventoryItems,
    inventoryTransactions,
    inventoryDestinations,
    isLoadingData,
    errorMessage,
  } = workspace;

  const { allJobTitles, addCustomJobTitle } = useCustomJobTitles();

  const [activeTab, setActiveTab] = useState<MainTab>('BERANDA');
  const [activitySubTab, setActivitySubTab] = useState<ActivitySubTab>('EII_WORK');
  const [selectedWoFilter, setSelectedWoFilter] = useState<WorkOrderCategory | null>(null);
  const [selectedDailyCategoryFilter, setSelectedDailyCategoryFilter] =
    useState<DailyReportCategory | null>(null);
  const [selectedDailyTechFilter, setSelectedDailyTechFilter] = useState<string | null>(null);
  const [selectedScmFilter, setSelectedScmFilter] = useState<ScmJobCategory | null>(null);
  const [selectedActivityPlacementFilter, setSelectedActivityPlacementFilter] =
    useState<string>('ALL');

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [lightbox, setLightbox] = useState<{ url: string; caption: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ message: string; isReminder?: boolean } | null>(null);

  const showToast = useCallback((message: string, isReminder = false) => {
    setToast({ message, isReminder });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.isReminder ? 9000 : 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const displayName = useMemo(() => {
    const raw =
      profile?.activeMemberName ||
      profile?.displayName ||
      user?.displayName ||
      user?.email?.split('@')[0] ||
      EiSeedDefaults.SUPERVISOR_NAME;
    return sanitizePersonNameOnly(raw) || raw;
  }, [profile, user]);

  const jobTitle = profile?.jobTitle || EiSeedDefaults.DEFAULT_JOB_TITLE;
  const region = profile?.region || EiSeedDefaults.DEFAULT_REGION;
  const userWorkPlacement = normalizeWorkPlacement(profile?.workPlacement);
  const hasFullPlacement = hasAllPlacementAccess(userWorkPlacement);
  const restrictedPlacement = hasFullPlacement ? null : userWorkPlacement || null;
  const canEdit = canEditOrDeleteData(jobTitle);
  const canManagePlacements = canManageWorkPlacements(jobTitle);

  const allUnifiedInventoryFields = useMemo<InventoryField[]>(() => {
    const basePlacements =
      workPlacements.length > 0
        ? workPlacements
        : EiSeedDefaults.defaultWorkPlacements.map((p, idx) => ({
            id: `seed_wp_${idx}`,
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: '',
            name: p.name,
            description: p.description,
            sortOrder: idx,
          }));

    const existingFieldByName = new Map<string, InventoryField>();
    inventoryFields.forEach((f) => {
      const key = normalizeWorkPlacement(f.name).toLowerCase();
      if (key && !existingFieldByName.has(key)) {
        existingFieldByName.set(key, f);
      }
    });

    const seenKeys = new Set<string>();
    const merged: InventoryField[] = [];

    basePlacements.forEach((wp, idx) => {
      const cleanName = normalizeWorkPlacement(wp.name);
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      const matched = existingFieldByName.get(key);
      if (matched) {
        merged.push(matched);
      } else {
        merged.push({
          id: `placement_${key.replace(/[^a-z0-9]+/g, '_')}`,
          workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: '',
          name: cleanName,
          description: wp.description || `Penempatan Kerja ${cleanName}`,
          sortOrder: wp.sortOrder ?? idx,
        });
      }
    });

    inventoryFields.forEach((f) => {
      const cleanName = normalizeWorkPlacement(f.name);
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        merged.push(f);
      }
    });

    return sortInventoryFields(merged);
  }, [workPlacements, inventoryFields]);

  const placementOptions = useMemo(
    () => allUnifiedInventoryFields.map((f) => f.name).filter(Boolean),
    [allUnifiedInventoryFields]
  );

  const {
    scopedTeamMembers,
    scopedWorkStatusLogs,
    scopedWorkOrders,
    scopedDailyReports,
    scopedScmJobs,
    scopedInventoryFields,
    scopedInventoryItems,
    scopedInventoryTransactions,
  } = useMemo(() => {
    if (hasFullPlacement || !userWorkPlacement) {
      return {
        scopedTeamMembers: teamMembers,
        scopedWorkStatusLogs: workStatusLogs,
        scopedWorkOrders: workOrders,
        scopedDailyReports: dailyWorkReports,
        scopedScmJobs: scmJobs,
        scopedInventoryFields: allUnifiedInventoryFields,
        scopedInventoryItems: inventoryItems,
        scopedInventoryTransactions: inventoryTransactions,
      };
    }

    const targetKey = userWorkPlacement.toLowerCase();
    const memberPlacementByName = new Map<string, string>();
    const allowedPartnerNames = new Set<string>();

    const currentUserKey = sanitizePersonNameOnly(displayName).toLowerCase();
    if (currentUserKey) {
      allowedPartnerNames.add(currentUserKey);
    }

    teamMembers.forEach((m) => {
      const nameKey = sanitizePersonNameOnly(m.name).toLowerCase();
      const wpKey = normalizeWorkPlacement(m.workPlacement).toLowerCase();
      if (nameKey && wpKey) {
        memberPlacementByName.set(nameKey, wpKey);
      }
      if (nameKey && wpKey === targetKey) {
        allowedPartnerNames.add(nameKey);
      }
    });

    return {
      scopedTeamMembers: teamMembers.filter(
        (m) => normalizeWorkPlacement(m.workPlacement).toLowerCase() === targetKey
      ),
      scopedWorkStatusLogs: workStatusLogs.filter((l) =>
        allowedPartnerNames.has(sanitizePersonNameOnly(l.personName).toLowerCase())
      ),
      scopedWorkOrders: workOrders.filter((wo) => {
        const wp = normalizeWorkPlacement(wo.workPlacement).toLowerCase();
        if (wp) return wp === targetKey;
        return (
          memberPlacementByName.get(sanitizePersonNameOnly(wo.technician).toLowerCase()) ===
          targetKey
        );
      }),
      scopedDailyReports: dailyWorkReports.filter((rep) => {
        const wp = normalizeWorkPlacement(rep.workPlacement).toLowerCase();
        if (wp) return wp === targetKey;
        const invF = normalizeWorkPlacement(rep.inventoryFieldName).toLowerCase();
        if (invF) return invF === targetKey;
        return (
          memberPlacementByName.get(sanitizePersonNameOnly(rep.technicianName).toLowerCase()) ===
          targetKey
        );
      }),
      scopedScmJobs: scmJobs.filter((scm) => {
        const wp = normalizeWorkPlacement(scm.workPlacement).toLowerCase();
        if (wp) return wp === targetKey;
        const picWp = memberPlacementByName.get(
          sanitizePersonNameOnly(scm.picName).toLowerCase()
        );
        if (picWp) return picWp === targetKey;
        return normalizeWorkPlacement(scm.destinationOrVendor).toLowerCase() === targetKey;
      }),
      scopedInventoryFields: allUnifiedInventoryFields.filter(
        (f) => normalizeWorkPlacement(f.name).toLowerCase() === targetKey
      ),
      scopedInventoryItems: inventoryItems.filter(
        (it) => normalizeWorkPlacement(it.fieldName).toLowerCase() === targetKey
      ),
      scopedInventoryTransactions: inventoryTransactions.filter(
        (tx) => normalizeWorkPlacement(tx.fieldName).toLowerCase() === targetKey
      ),
    };
  }, [
    hasFullPlacement,
    userWorkPlacement,
    displayName,
    teamMembers,
    workStatusLogs,
    workOrders,
    dailyWorkReports,
    scmJobs,
    allUnifiedInventoryFields,
    inventoryItems,
    inventoryTransactions,
  ]);

  const activeWoCount = useMemo(
    () =>
      scopedWorkOrders.filter((w) => parseWorkOrderStatus(w.status) !== WorkOrderStatus.DONE)
        .length,
    [scopedWorkOrders]
  );

  // Resolve current logged-in user's latest WorkPositionStatus
  const { currentWorkStatus, currentWorkNote } = useMemo(() => {
    const targetKey = sanitizePersonNameOnly(displayName).toLowerCase();
    const latestLog = workStatusLogs.find(
      (log) => sanitizePersonNameOnly(log.personName).toLowerCase() === targetKey
    );
    const matchedMember = teamMembers.find(
      (m) => sanitizePersonNameOnly(m.name).toLowerCase() === targetKey
    );

    if (latestLog) {
      return {
        currentWorkStatus: parseWorkPositionStatus(latestLog.workStatus),
        currentWorkNote: latestLog.destinationNote || matchedMember?.workNote || '',
      };
    }
    if (matchedMember) {
      return {
        currentWorkStatus: parseWorkPositionStatus(matchedMember.status),
        currentWorkNote: matchedMember.workNote || '',
      };
    }
    return {
      currentWorkStatus: WorkPositionStatus.KANTOR,
      currentWorkNote: '',
    };
  }, [displayName, teamMembers, workStatusLogs]);

  // Sequential code numbers matching Android EiTeamScreen.kt
  const nextWoCodeNumber = useMemo(() => {
    const maxCode = workOrders.reduce(
      (max, w) => Math.max(max, EiSortHelpers.parseCodeNumber(w.woCode)),
      0
    );
    return Math.max(workOrders.length, maxCode) + 1;
  }, [workOrders]);

  const nextScmCodeNumber = useMemo(() => {
    const maxCode = scmJobs.reduce(
      (max, s) => Math.max(max, EiSortHelpers.parseCodeNumber(s.jobCode)),
      0
    );
    return Math.max(scmJobs.length, maxCode) + 1;
  }, [scmJobs]);

  const nextDwrCodeNumber = useMemo(() => {
    const maxCode = dailyWorkReports.reduce(
      (max, d) => Math.max(max, EiSortHelpers.parseCodeNumber(d.reportCode)),
      0
    );
    return Math.max(dailyWorkReports.length, maxCode) + 1;
  }, [dailyWorkReports]);

  const nextTeamSortOrder = useMemo(() => {
    const maxSort = teamMembers.reduce((max, m) => Math.max(max, m.sortOrder + 1), 0);
    return Math.max(teamMembers.length, maxSort);
  }, [teamMembers]);

  const nextBriefingSortOrder = useMemo(() => {
    const maxSort = briefings.reduce((max, b) => Math.max(max, b.sortOrder + 1), 0);
    return Math.max(briefings.length, maxSort);
  }, [briefings]);

  // 16:00 WIB Reminder check while web tab is open
  useEffect(() => {
    if (!user || !profile?.profileCompleted) return;
    const checkReminder = () => {
      if (shouldFire1600WibReminderNow(new Date())) {
        const sender = resolveSender(displayName, teamMembers);
        const senderLabel = formatSenderLabel(sender.senderName, sender.senderNumber);
        sendBrowserReminderNotification(senderLabel, () => setActiveModal({ type: 'WA_REMINDER' }));
        showToast(
          `Reminder 16:00 WIB: Waktunya kirim rekap aktivitas tim ke WhatsApp (${senderLabel}).`,
          true
        );
      }
    };
    checkReminder();
    const interval = window.setInterval(checkReminder, 30_000);
    return () => window.clearInterval(interval);
  }, [user, profile?.profileCompleted, displayName, teamMembers, showToast]);

  const runAction = async (fn: () => Promise<void>, successMessage?: string) => {
    setIsSubmitting(true);
    try {
      await fn();
      if (successMessage) showToast(successMessage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan ke Firebase.';
      showToast(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportExcel = (filtered?: {
    workOrders: WorkOrder[];
    scmJobs: ScmJob[];
    dailyWorkReports: DailyWorkReport[];
  }) => {
    try {
      const fileName = exportReportsToExcel({
        workOrders: filtered?.workOrders ?? scopedWorkOrders,
        scmJobs: filtered?.scmJobs ?? scopedScmJobs,
        dailyWorkReports: filtered?.dailyWorkReports ?? scopedDailyReports,
        briefings,
      });
      showToast(`File Excel berhasil diunduh: ${fileName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat file Excel.');
    }
  };

  const handleExportPdf = (filtered?: {
    workOrders: WorkOrder[];
    scmJobs: ScmJob[];
    dailyWorkReports: DailyWorkReport[];
  }) => {
    try {
      const fileName = exportReportsToPdf({
        workOrders: filtered?.workOrders ?? scopedWorkOrders,
        scmJobs: filtered?.scmJobs ?? scopedScmJobs,
        dailyWorkReports: filtered?.dailyWorkReports ?? scopedDailyReports,
        briefings,
      });
      showToast(`File PDF berhasil diunduh: ${fileName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat file PDF.');
    }
  };

  const handleExportInventoryExcel = (
    filteredItems?: InventoryItem[],
    filteredTxs?: InventoryTransaction[]
  ) => {
    try {
      const fileName = exportInventoryToExcel({
        items: filteredItems ?? scopedInventoryItems,
        transactions: filteredTxs ?? scopedInventoryTransactions,
      });
      showToast(`Export Inventory Excel berhasil diunduh: ${fileName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat Export Inventory Excel.');
    }
  };

  const handleExportInventoryPdf = (
    filteredItems?: InventoryItem[],
    filteredTxs?: InventoryTransaction[]
  ) => {
    try {
      const fileName = exportInventoryToPdf({
        items: filteredItems ?? scopedInventoryItems,
        transactions: filteredTxs ?? scopedInventoryTransactions,
      });
      showToast(`Export Inventory PDF berhasil diunduh: ${fileName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat Export Inventory PDF.');
    }
  };

  const handleDownloadInventoryDatabase = () => {
    try {
      const fileName = exportInventoryDatabaseTemplate({
        fields: scopedInventoryFields,
        items: scopedInventoryItems,
      });
      showToast(`Database Excel Stock berhasil diunduh: ${fileName}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat template database Excel.');
    }
  };

  const handleDownloadInventoryTransactionsDatabase = (
    txType: 'IN' | 'OUT',
    fieldFilter?: string
  ) => {
    try {
      const fileName = exportInventoryTransactionsDatabase({
        txType,
        fields: scopedInventoryFields,
        items: scopedInventoryItems,
        transactions: scopedInventoryTransactions,
        restrictedPlacement,
        fieldFilter,
      });
      showToast(
        `Database Excel ${txType === 'IN' ? 'Barang Masuk (In)' : 'Barang Keluar (Out)'} berhasil diunduh: ${fileName}`
      );
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : `Gagal membuat database Excel ${txType === 'IN' ? 'In' : 'Out'}.`
      );
    }
  };

  // Loading Splash Screen
  if (!authReady || (user && !profileLoaded)) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-[#F1F6FD] to-[#E5EFFC] p-6 text-center">
        <div className="rounded-3xl border border-[#D5E2F4] bg-white px-8 py-7 shadow-xl">
          <img
            src={logoSinerco}
            alt="Logo Sinerco"
            className="mx-auto h-12 w-auto object-contain"
          />
          <div className="mt-4 flex items-center justify-center gap-2 text-sm font-bold text-[#1554B5]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Menghubungkan E&I Team Firebase...</span>
          </div>
          <p className="mt-1 text-xs text-[#526684]">SCM dan EII Departemen</p>
        </div>
      </div>
    );
  }

  // Gate 1: Google Sign-In
  if (!user) {
    return <AuthPage />;
  }

  // Gate 2: One-Time Profile Setup (first web login, incomplete profile, or missing workPlacement)
  if (!profile || !profile.profileCompleted || !userWorkPlacement) {
    return (
      <ProfileSetupPage
        userEmail={user.email || ''}
        initialName={
          profile?.displayName || user.displayName || user.email?.split('@')[0] || ''
        }
        initialJobTitle={profile?.jobTitle || EiSeedDefaults.DEFAULT_JOB_TITLE}
        initialRegion={profile?.region || EiSeedDefaults.DEFAULT_REGION}
        initialWorkPlacement={profile?.workPlacement || ''}
        placementOptions={placementOptions}
        isSubmitting={isSubmitting}
        onSaveProfile={async (workerName, selectedJob, selectedRegion, selectedPlacement) => {
          await runAction(
            () =>
              completeWorkerProfile(
                user.uid,
                workerName,
                selectedJob,
                selectedRegion,
                selectedPlacement
              ),
            'Profil & penempatan kerja tersimpan. Selamat datang di SCM & EII Field!'
          );
        }}
        onSignOut={async () => {
          await signOutAccount();
        }}
      />
    );
  }

  const effectiveBriefings = briefings.length > 0 ? briefings : EiSeedDefaults.briefings;

  const resolveRealInventoryField = async (rawFieldId: string, rawFieldName: string) => {
    const cleanName = normalizeWorkPlacement(rawFieldName);
    const existingField = inventoryFields.find(
      (f) => f.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (existingField) {
      return { fieldId: existingField.id, fieldName: existingField.name };
    }
    if (!rawFieldId || rawFieldId.startsWith('placement_') || rawFieldId === 'general') {
      const createdField = await addInventoryField(user.uid, {
        name: cleanName,
        description: `Field ${cleanName}`,
      });
      return { fieldId: createdField.id, fieldName: createdField.name };
    }
    return { fieldId: rawFieldId, fieldName: cleanName };
  };

  const handleAddUnifiedPlacementAndField = async (name: string, description: string) => {
    const cleanName = normalizeWorkPlacement(name);
    const existingWp = workPlacements.find(
      (wp) => normalizeWorkPlacement(wp.name).toLowerCase() === cleanName.toLowerCase()
    );
    const placement =
      existingWp ?? (await addWorkPlacement(user.uid, { name: cleanName, description }));

    const existingField = inventoryFields.find(
      (f) => normalizeWorkPlacement(f.name).toLowerCase() === cleanName.toLowerCase()
    );
    const field =
      existingField ?? (await addInventoryField(user.uid, { name: cleanName, description }));

    return { placement, field };
  };

  const handleUpdateUnifiedField = async (
    existing: InventoryField,
    params: { name: string; description: string }
  ) => {
    const cleanName = normalizeWorkPlacement(params.name);
    const oldKey = normalizeWorkPlacement(existing.name).toLowerCase();

    if (existing.id.startsWith('placement_')) {
      const matchedReal = inventoryFields.find(
        (f) => normalizeWorkPlacement(f.name).toLowerCase() === oldKey
      );
      if (matchedReal) {
        await updateInventoryField(user.uid, matchedReal, {
          name: cleanName,
          description: params.description,
        });
      } else {
        await addInventoryField(user.uid, {
          name: cleanName,
          description: params.description,
        });
      }
    } else {
      await updateInventoryField(user.uid, existing, {
        name: cleanName,
        description: params.description,
      });
    }

    const matchingWp = workPlacements.find(
      (wp) => normalizeWorkPlacement(wp.name).toLowerCase() === oldKey
    );
    if (matchingWp) {
      await updateWorkPlacement(user.uid, matchingWp, {
        name: cleanName,
        description: params.description,
      });
    } else if (canManagePlacements) {
      await addWorkPlacement(user.uid, {
        name: cleanName,
        description: params.description,
      });
    }

    if (oldKey !== cleanName.toLowerCase()) {
      await syncTeamMembersPlacementRename(user.uid, existing.name, cleanName);
    }
  };

  const handleDeleteUnifiedPlacementOrField = async (opts: {
    placementId?: string;
    fieldId?: string;
    name?: string;
  }) => {
    const targetFromField = opts.fieldId
      ? allUnifiedInventoryFields.find((f) => f.id === opts.fieldId)
      : undefined;
    const targetFromWp = opts.placementId
      ? workPlacements.find((wp) => wp.id === opts.placementId)
      : undefined;

    const targetName = normalizeWorkPlacement(
      opts.name || targetFromField?.name || targetFromWp?.name || ''
    );
    const targetKey = targetName.toLowerCase();

    const wpIds = new Set<string>();
    if (opts.placementId && !opts.placementId.startsWith('placement_') && !opts.placementId.startsWith('seed_')) {
      wpIds.add(opts.placementId);
    }
    if (targetKey) {
      workPlacements
        .filter((wp) => normalizeWorkPlacement(wp.name).toLowerCase() === targetKey)
        .forEach((wp) => wpIds.add(wp.id));
    }

    const fieldIds = new Set<string>();
    if (opts.fieldId && !opts.fieldId.startsWith('placement_')) {
      fieldIds.add(opts.fieldId);
    }
    if (targetKey) {
      inventoryFields
        .filter((f) => normalizeWorkPlacement(f.name).toLowerCase() === targetKey)
        .forEach((f) => fieldIds.add(f.id));
    }

    for (const wpId of wpIds) {
      await deleteWorkPlacement(user.uid, wpId);
    }
    for (const fId of fieldIds) {
      await deleteInventoryField(user.uid, fId);
    }
  };

  return (
    <AppLayout
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      displayName={displayName}
      jobTitle={jobTitle}
      region={region}
      workPlacement={userWorkPlacement}
      activeWoCount={activeWoCount}
      inventoryItemCount={scopedInventoryItems.length}
      onOpenWaReminder={() => setActiveModal({ type: 'WA_REMINDER' })}
      onSignOutClick={() => setActiveModal({ type: 'SIGN_OUT_CONFIRM' })}
    >
      {/* Firestore Sync Error Banner (if any) */}
      {errorMessage && (
        <div className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-xs font-semibold text-[#E11D48] sm:mx-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        </div>
      )}

      {/* Subtle Initial Data Sync Indicator */}
      {isLoadingData && teamMembers.length === 0 && (
        <div className="mx-3 mt-3 flex items-center gap-2 rounded-2xl border border-[#D6E6FF] bg-[#EAF2FF] px-4 py-2.5 text-xs font-semibold text-[#1554B5] sm:mx-0">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Menyinkronkan data real-time dari Firebase Android...</span>
        </div>
      )}

      {/* Main 6 Tabs */}
      {activeTab === 'BERANDA' && (
        <HomePage
          displayName={displayName}
          jobTitle={jobTitle}
          region={region}
          workPlacement={userWorkPlacement}
          canEdit={canEdit}
          currentWorkStatus={currentWorkStatus}
          currentWorkNote={currentWorkNote}
          activeWoCount={activeWoCount}
          inventoryItemCount={scopedInventoryItems.length}
          teamMembers={scopedTeamMembers}
          workOrders={scopedWorkOrders}
          dailyWorkReports={scopedDailyReports}
          scmJobs={scopedScmJobs}
          briefings={effectiveBriefings}
          onNotificationClick={() => {
            showToast(
              `${activeWoCount} Work Order aktif • ${scopedDailyReports.length} Daily Report • ${scopedInventoryItems.length} Item Inventory`
            );
          }}
          onOpenWaReminder={() => setActiveModal({ type: 'WA_REMINDER' })}
          onSignOutClick={() => setActiveModal({ type: 'SIGN_OUT_CONFIRM' })}
          onOpenWorkStatus={() =>
            setActiveModal({ type: 'WORK_STATUS', initialPersonName: displayName })
          }
          onOpenActivityEii={() => {
            setSelectedWoFilter(null);
            setActivitySubTab('EII_WORK');
            setActiveTab('AKTIVITAS');
          }}
          onOpenActivityDaily={() => {
            setActivitySubTab('DAILY_REPORT');
            setActiveTab('AKTIVITAS');
          }}
          onOpenActivityScm={() => {
            setActivitySubTab('SCM_LOGISTICS');
            setActiveTab('AKTIVITAS');
          }}
          onOpenInventoryTab={() => setActiveTab('INVENTORY')}
          onOpenDailyReportInput={() =>
            setActiveModal({
              type: 'DAILY_REPORT',
              mode: 'create',
              category: DailyReportCategory.DAILY_INSPECTION,
            })
          }
          onOpenPm={() => {
            setSelectedWoFilter(WorkOrderCategory.PM);
            setActivitySubTab('EII_WORK');
            setActiveTab('AKTIVITAS');
          }}
          onOpenCm={() => {
            setSelectedWoFilter(WorkOrderCategory.CM);
            setActivitySubTab('EII_WORK');
            setActiveTab('AKTIVITAS');
          }}
          onOpenBreakdown={() => {
            setSelectedWoFilter(WorkOrderCategory.BREAKDOWN);
            setActivitySubTab('EII_WORK');
            setActiveTab('AKTIVITAS');
          }}
          onOpenPositionsTab={() => setActiveTab('POSISI')}
          onOpenTeamTab={() => setActiveTab('TIM')}
          onExportExcel={() => handleExportExcel()}
          onExportPdf={() => handleExportPdf()}
          onExportInventoryExcel={() => handleExportInventoryExcel()}
          onExportInventoryPdf={() => handleExportInventoryPdf()}
          onEditBriefing={(notice) => setActiveModal({ type: 'BRIEFING', briefing: notice })}
          onAddBriefing={() => setActiveModal({ type: 'BRIEFING', briefing: null })}
          onCycleWorkOrderStatus={(wo) =>
            runAction(async () => {
              const next = await cycleWorkOrderStatus(user.uid, wo);
              showToast(`${wo.woCode} diubah ke status ${next}.`);
            })
          }
          onOpenWorkOrderPhoto={(wo) =>
            setActiveModal({
              type: 'WORK_ORDER',
              mode: 'photo',
              category: WorkOrderCategory.PM,
              workOrder: wo,
            })
          }
          onEditWorkOrder={(wo) =>
            setActiveModal({
              type: 'WORK_ORDER',
              mode: 'edit',
              category: WorkOrderCategory.PM,
              workOrder: wo,
            })
          }
          onCycleDailyReportStatus={(rep) =>
            runAction(async () => {
              const next = await cycleDailyWorkReportStatus(user.uid, rep);
              showToast(`${rep.reportCode} diubah ke status ${next}.`);
            })
          }
          onOpenDailyReportPhoto={(rep) =>
            setActiveModal({
              type: 'DAILY_REPORT',
              mode: 'photo',
              category: DailyReportCategory.DAILY_INSPECTION,
              report: rep,
            })
          }
          onEditDailyReport={(rep) =>
            setActiveModal({
              type: 'DAILY_REPORT',
              mode: 'edit',
              category: DailyReportCategory.DAILY_INSPECTION,
              report: rep,
            })
          }
          onCycleScmStatus={(scm) =>
            runAction(async () => {
              const next = await cycleScmJobStatus(user.uid, scm);
              showToast(`${scm.jobCode} diubah ke status ${next}.`);
            })
          }
          onOpenScmPhoto={(scm) =>
            setActiveModal({
              type: 'SCM_JOB',
              mode: 'photo',
              category: ScmJobCategory.PURCHASE_REQUEST,
              scmJob: scm,
            })
          }
          onEditScmJob={(scm) =>
            setActiveModal({
              type: 'SCM_JOB',
              mode: 'edit',
              category: ScmJobCategory.PURCHASE_REQUEST,
              scmJob: scm,
            })
          }
          onPreviewImage={(url, caption) => setLightbox({ url, caption })}
        />
      )}

      {activeTab === 'AKTIVITAS' && (
        <ActivityPage
          selectedSubTab={activitySubTab}
          onSelectSubTab={setActivitySubTab}
          workOrders={scopedWorkOrders}
          dailyWorkReports={scopedDailyReports}
          scmJobs={scopedScmJobs}
          teamMembers={scopedTeamMembers}
          briefings={effectiveBriefings}
          placementOptions={placementOptions}
          selectedPlacementFilter={selectedActivityPlacementFilter}
          onSelectPlacementFilter={setSelectedActivityPlacementFilter}
          restrictedPlacement={restrictedPlacement}
          selectedWoFilter={selectedWoFilter}
          onSelectWoFilter={setSelectedWoFilter}
          selectedDailyCategoryFilter={selectedDailyCategoryFilter}
          onSelectDailyCategoryFilter={setSelectedDailyCategoryFilter}
          selectedDailyTechFilter={selectedDailyTechFilter}
          onSelectDailyTechFilter={setSelectedDailyTechFilter}
          selectedScmFilter={selectedScmFilter}
          onSelectScmFilter={setSelectedScmFilter}
          canEdit={canEdit}
          onNewWorkOrder={(cat) =>
            setActiveModal({ type: 'WORK_ORDER', mode: 'create', category: cat })
          }
          onCycleWorkOrderStatus={(wo) =>
            runAction(async () => {
              const next = await cycleWorkOrderStatus(user.uid, wo);
              showToast(`${wo.woCode} diubah ke status ${next}.`);
            })
          }
          onOpenWorkOrderPhoto={(wo) =>
            setActiveModal({
              type: 'WORK_ORDER',
              mode: 'photo',
              category: WorkOrderCategory.PM,
              workOrder: wo,
            })
          }
          onEditWorkOrder={(wo) =>
            setActiveModal({
              type: 'WORK_ORDER',
              mode: 'edit',
              category: WorkOrderCategory.PM,
              workOrder: wo,
            })
          }
          onNewDailyReport={(cat) =>
            setActiveModal({ type: 'DAILY_REPORT', mode: 'create', category: cat })
          }
          onCycleDailyReportStatus={(rep) =>
            runAction(async () => {
              const next = await cycleDailyWorkReportStatus(user.uid, rep);
              showToast(`${rep.reportCode} diubah ke status ${next}.`);
            })
          }
          onOpenDailyReportPhoto={(rep) =>
            setActiveModal({
              type: 'DAILY_REPORT',
              mode: 'photo',
              category: DailyReportCategory.DAILY_INSPECTION,
              report: rep,
            })
          }
          onEditDailyReport={(rep) =>
            setActiveModal({
              type: 'DAILY_REPORT',
              mode: 'edit',
              category: DailyReportCategory.DAILY_INSPECTION,
              report: rep,
            })
          }
          onNewScmJob={(cat) =>
            setActiveModal({ type: 'SCM_JOB', mode: 'create', category: cat })
          }
          onCycleScmStatus={(scm) =>
            runAction(async () => {
              const next = await cycleScmJobStatus(user.uid, scm);
              showToast(`${scm.jobCode} diubah ke status ${next}.`);
            })
          }
          onOpenScmPhoto={(scm) =>
            setActiveModal({
              type: 'SCM_JOB',
              mode: 'photo',
              category: ScmJobCategory.PURCHASE_REQUEST,
              scmJob: scm,
            })
          }
          onEditScmJob={(scm) =>
            setActiveModal({
              type: 'SCM_JOB',
              mode: 'edit',
              category: ScmJobCategory.PURCHASE_REQUEST,
              scmJob: scm,
            })
          }
          onAddBriefing={() => setActiveModal({ type: 'BRIEFING', briefing: null })}
          onEditBriefing={(notice) => setActiveModal({ type: 'BRIEFING', briefing: notice })}
          onPreviewImage={(url, caption) => setLightbox({ url, caption })}
        />
      )}

      {activeTab === 'INVENTORY' && (
        <InventoryPage
          fields={scopedInventoryFields}
          catalogItems={inventoryCatalog}
          items={scopedInventoryItems}
          transactions={scopedInventoryTransactions}
          destinations={inventoryDestinations}
          defaultPicName={displayName}
          preferredDefaultField={userWorkPlacement}
          canEdit={canEdit}
          canManagePlacements={canManagePlacements}
          restrictedPlacement={restrictedPlacement}
          onAddField={async (params) => {
            const { field } = await handleAddUnifiedPlacementAndField(
              params.name,
              params.description
            );
            showToast(`Penempatan / Field "${field.name}" berhasil ditambahkan ke Tim & Inventory.`);
            return field;
          }}
          onUpdateField={async (existing, params) => {
            await runAction(
              () => handleUpdateUnifiedField(existing, params),
              `Penempatan / Field "${params.name}" berhasil diperbarui di Tim & Inventory.`
            );
          }}
          onDeleteField={async (fieldId) => {
            await runAction(
              () => handleDeleteUnifiedPlacementOrField({ fieldId }),
              'Penempatan / Field berhasil dihapus dari Tim & Inventory.'
            );
          }}
          onAddCatalogItem={async (params) => {
            const created = await addCatalogItem(user.uid, params);
            showToast(`Katalog "${created.itemNumber} - ${created.itemName}" ditambahkan ke Master.`);
            return created;
          }}
          onUpdateCatalogItem={async (existing, params) => {
            await runAction(
              async () => {
                await updateCatalogItem(user.uid, existing, params);
              },
              `Katalog "${params.itemNumber}" diperbarui untuk seluruh Field.`
            );
          }}
          onDeleteCatalogItem={async (catalogId) => {
            await runAction(
              () => deleteCatalogItem(user.uid, catalogId),
              'Item Katalog Master dihapus.'
            );
          }}
          onAddItem={async (params) => {
            const resolvedField = await resolveRealInventoryField(params.fieldId, params.fieldName);
            const created = await addInventoryItem(user.uid, {
              ...params,
              fieldId: resolvedField.fieldId,
              fieldName: resolvedField.fieldName,
            });
            showToast(`Barang "${created.itemNumber} - ${created.itemName}" disimpan ke Stock.`);
            return created;
          }}
          onUpdateItem={async (existing, params) => {
            await runAction(
              () => updateInventoryItem(user.uid, existing, params),
              `Stock "${params.itemNumber}" berhasil diperbarui.`
            );
          }}
          onDeleteItem={async (itemId) => {
            await runAction(
              () => deleteInventoryItem(user.uid, itemId),
              'Item stock berhasil dihapus.'
            );
          }}
          onAddTransaction={async (params) => {
            await runAction(
              () => addInventoryTransaction(user.uid, params),
              `Transaksi barang ${params.txType === 'IN' ? 'Masuk (In)' : 'Keluar (Out)'} tersimpan.`
            );
          }}
          onUpdateTransaction={async (existing, params) => {
            await runAction(
              () => updateInventoryTransaction(user.uid, existing, params),
              'Transaksi inventory berhasil diperbarui.'
            );
          }}
          onDeleteTransaction={async (txId) => {
            await runAction(
              () => deleteInventoryTransaction(user.uid, txId),
              'Transaksi inventory berhasil dihapus.'
            );
          }}
          onAddDestination={async (params) => {
            const created = await addInventoryDestination(user.uid, params);
            showToast(`Tujuan "${created.name}" ditambahkan.`);
            return created;
          }}
          onUpdateDestination={async (existing, params) => {
            await runAction(
              () => updateInventoryDestination(user.uid, existing, params),
              `Tujuan "${params.name}" diperbarui.`
            );
          }}
          onDeleteDestination={async (destId) => {
            await runAction(
              () => deleteInventoryDestination(user.uid, destId),
              'Tujuan pemakaian dihapus.'
            );
          }}
          onExportInventoryExcel={() => handleExportInventoryExcel()}
          onExportInventoryPdf={() => handleExportInventoryPdf()}
          onDownloadDatabase={handleDownloadInventoryDatabase}
          onImportDatabase={async (params) => {
            const res = await importInventoryDatabaseBatch(user.uid, params);
            showToast(
              `Import selesai: ${res.createdCount} barang baru, ${res.updatedCount} diperbarui, ${res.createdFieldsCount} Field baru.`
            );
            return res;
          }}
          onDownloadTransactionDatabase={handleDownloadInventoryTransactionsDatabase}
          onImportTransactionDatabase={async (params) => {
            const res = await importInventoryTransactionsBatch(user.uid, {
              ...params,
              defaultPicName: displayName,
              restrictedPlacement,
            });
            const skippedNote =
              res.skippedCount > 0 ? `, ${res.skippedCount} baris dilewati` : '';
            showToast(
              `Import ${params.txType === 'IN' ? 'Barang Masuk (In)' : 'Barang Keluar (Out)'} selesai: ${res.createdTxCount} transaksi dicatat, ${res.createdItemsCount} item baru, ${res.createdFieldsCount} Field baru${skippedNote}.`
            );
            return res;
          }}
        />
      )}

      {activeTab === 'POSISI' && (
        <PositionsPage
          teamMembers={scopedTeamMembers}
          workStatusLogs={scopedWorkStatusLogs}
          canEdit={canEdit}
          onOpenUpdateStatus={(personName) =>
            setActiveModal({
              type: 'WORK_STATUS',
              initialPersonName: personName || displayName,
            })
          }
          onDeletePerson={async (personName, matchingMemberId, matchingLogIds) => {
            await runAction(
              () => deletePersonPositionsAndMember(user.uid, matchingMemberId, matchingLogIds),
              `${personName} berhasil dihapus dari Posisi Kerja & Tim.`
            );
          }}
          onDeleteLog={async (logId) => {
            await runAction(
              () => deleteWorkStatusLog(user.uid, logId),
              'Riwayat log posisi berhasil dihapus.'
            );
          }}
        />
      )}

      {activeTab === 'LAPORAN' && (
        <ReportsPage
          workOrders={scopedWorkOrders}
          scmJobs={scopedScmJobs}
          dailyWorkReports={scopedDailyReports}
          briefings={effectiveBriefings}
          inventoryFields={scopedInventoryFields}
          inventoryItems={scopedInventoryItems}
          inventoryTransactions={scopedInventoryTransactions}
          restrictedPlacement={restrictedPlacement}
          onExportExcel={handleExportExcel}
          onExportPdf={handleExportPdf}
          onExportInventoryExcel={handleExportInventoryExcel}
          onExportInventoryPdf={handleExportInventoryPdf}
        />
      )}

      {activeTab === 'TIM' && (
        <TeamPage
          teamMembers={scopedTeamMembers}
          workPlacements={workPlacements}
          canEdit={canEdit}
          canManagePlacements={canManagePlacements}
          userWorkPlacement={userWorkPlacement}
          hasFullPlacementAccess={hasFullPlacement}
          onAddMember={() => setActiveModal({ type: 'TEAM_MEMBER', member: null })}
          onEditMember={(member) => setActiveModal({ type: 'TEAM_MEMBER', member })}
          onDeleteMember={async (member) => {
            const targetKey = sanitizePersonNameOnly(member.name).toLowerCase();
            const matchingLogIds = workStatusLogs
              .filter((l) => sanitizePersonNameOnly(l.personName).toLowerCase() === targetKey)
              .map((l) => l.id)
              .filter(Boolean);
            await runAction(
              () => deletePersonPositionsAndMember(user.uid, member.id, matchingLogIds),
              `Anggota ${member.name} dihapus dari Tim & Halaman Posisi.`
            );
          }}
          onAddWorkPlacement={async (name, description) => {
            const { placement } = await handleAddUnifiedPlacementAndField(name, description);
            showToast(`Penempatan Kerja "${placement.name}" berhasil ditambahkan ke Tim & Inventory.`);
            return placement;
          }}
          onDeleteWorkPlacement={async (placementId, placementName) => {
            await runAction(
              () =>
                handleDeleteUnifiedPlacementOrField({
                  placementId,
                  name: placementName,
                }),
              `Penempatan Kerja "${placementName}" berhasil dihapus dari Tim & Inventory.`
            );
          }}
          onOpenWorkStatus={() =>
            setActiveModal({ type: 'WORK_STATUS', initialPersonName: displayName })
          }
          onOpenWaReminder={() => setActiveModal({ type: 'WA_REMINDER' })}
          onAddCustomJobTitle={addCustomJobTitle}
          onToast={(msg) => showToast(msg)}
        />
      )}

      {/* MODALS */}
      {activeModal?.type === 'WORK_ORDER' && (
        <WorkOrderModal
          mode={activeModal.mode}
          initialCategory={activeModal.category}
          existingWorkOrder={activeModal.workOrder}
          teamMembers={scopedTeamMembers}
          defaultTechnicianName={displayName}
          placementOptions={placementOptions}
          defaultWorkPlacement={hasFullPlacement ? '' : userWorkPlacement}
          allowSelectPlacement={hasFullPlacement}
          canEdit={canEdit}
          isSubmitting={isSubmitting}
          onClose={() => setActiveModal(null)}
          onSubmit={async (payload) => {
            const existing = activeModal.workOrder;
            await runAction(async () => {
              if (activeModal.mode === 'edit' && existing) {
                await updateWorkOrder(user.uid, existing, payload);
                showToast(`Work Order ${existing.woCode} berhasil diperbarui.`);
              } else {
                await addWorkOrder(user.uid, {
                  ...payload,
                  nextCodeNumber: nextWoCodeNumber,
                });
                showToast('Work Order baru berhasil disimpan ke Firebase.');
              }
              setActiveModal(null);
            });
          }}
          onUpdatePhotos={
            activeModal.workOrder
              ? async (isBefore, photoUris) => {
                  const wo = activeModal.workOrder!;
                  await runAction(
                    () => updateWorkOrderPhotos(user.uid, wo, isBefore, photoUris),
                    `Foto ${isBefore ? 'Sebelum' : 'Sesudah'} ${wo.woCode} disimpan.`
                  );
                }
              : undefined
          }
          onCycleStatus={
            activeModal.workOrder
              ? async () => {
                  const wo = activeModal.workOrder!;
                  await runAction(async () => {
                    const next = await cycleWorkOrderStatus(user.uid, wo);
                    setActiveModal({
                      ...activeModal,
                      workOrder: { ...wo, status: next },
                    });
                    showToast(`${wo.woCode} diubah ke status ${next}.`);
                  });
                }
              : undefined
          }
          onSwitchToEdit={
            activeModal.workOrder
              ? () =>
                  setActiveModal({
                    type: 'WORK_ORDER',
                    mode: 'edit',
                    category: activeModal.category,
                    workOrder: activeModal.workOrder,
                  })
              : undefined
          }
          onDelete={
            activeModal.workOrder
              ? async () => {
                  const wo = activeModal.workOrder!;
                  await runAction(async () => {
                    await deleteWorkOrder(user.uid, wo.id);
                    setActiveModal(null);
                    showToast(`${wo.woCode} berhasil dihapus.`);
                  });
                }
              : undefined
          }
          onPreviewImage={(url, caption) => setLightbox({ url, caption })}
          onToast={(msg) => showToast(msg)}
        />
      )}

      {activeModal?.type === 'DAILY_REPORT' && (
        <DailyWorkReportModal
          mode={activeModal.mode}
          initialCategory={activeModal.category}
          existingReport={activeModal.report}
          teamMembers={scopedTeamMembers}
          defaultTechnicianName={displayName}
          placementOptions={placementOptions}
          defaultWorkPlacement={hasFullPlacement ? '' : userWorkPlacement}
          allowSelectPlacement={hasFullPlacement}
          restrictedPlacement={restrictedPlacement}
          canEdit={canEdit}
          inventoryFields={scopedInventoryFields}
          inventoryItems={scopedInventoryItems}
          inventoryTransactions={scopedInventoryTransactions}
          inventoryDestinations={inventoryDestinations}
          isSubmitting={isSubmitting}
          onClose={() => setActiveModal(null)}
          onAddDestination={(params) => addInventoryDestination(user.uid, params)}
          onUpdateDestination={(existing, params) => updateInventoryDestination(user.uid, existing, params)}
          onDeleteDestination={(destId) => deleteInventoryDestination(user.uid, destId)}
          onSubmit={async (payload) => {
            const existing = activeModal.report;
            await runAction(async () => {
              const isEdit = activeModal.mode === 'edit' && Boolean(existing);
              const reportCode =
                isEdit && existing
                  ? (await updateDailyWorkReport(user.uid, existing, payload), existing.reportCode)
                  : await addDailyWorkReport(user.uid, {
                      ...payload,
                      nextCodeNumber: nextDwrCodeNumber,
                    });

              const existingLinkedTx =
                isEdit && existing
                  ? inventoryTransactions.find(
                      (tx) => tx.dailyReportCode && tx.dailyReportCode === existing.reportCode
                    )
                  : undefined;

              let inventorySynced = false;
              if (
                payload.inventoryMovementType !== 'NONE' &&
                payload.inventoryQty &&
                payload.inventoryQty > 0
              ) {
                let targetFieldId = payload.inventoryFieldId || '';
                let targetFieldName = payload.inventoryFieldName || '';
                let targetItemId = payload.inventoryItemId || '';
                let targetItemNumber = payload.inventoryItemNumber || '';
                let targetItemName = payload.inventoryItemName || '';
                let targetUnitPrice = payload.inventoryUnitPrice ?? 0;

                if (payload.createNewStockItem) {
                  const resolvedField = await resolveRealInventoryField(
                    payload.createNewStockItem.fieldId,
                    payload.createNewStockItem.fieldName
                  );
                  const existingStockMatch = inventoryItems.find(
                    (it) =>
                      it.fieldName.trim().toLowerCase() ===
                        resolvedField.fieldName.trim().toLowerCase() &&
                      it.itemNumber.trim().toLowerCase() ===
                        payload.createNewStockItem!.itemNumber.trim().toLowerCase()
                  );
                  const resolvedItem =
                    existingStockMatch ??
                    (await addInventoryItem(user.uid, {
                      ...payload.createNewStockItem,
                      fieldId: resolvedField.fieldId,
                      fieldName: resolvedField.fieldName,
                    }));
                  targetFieldId = resolvedItem.fieldId;
                  targetFieldName = resolvedItem.fieldName;
                  targetItemId = resolvedItem.id;
                  targetItemNumber = resolvedItem.itemNumber;
                  targetItemName = resolvedItem.itemName;
                  targetUnitPrice = resolvedItem.unitPrice || payload.createNewStockItem.unitPrice;
                }

                if (!targetItemId && targetItemNumber) {
                  const fallbackItem =
                    inventoryItems.find(
                      (it) =>
                        it.itemNumber.trim().toLowerCase() === targetItemNumber.trim().toLowerCase() &&
                        (!targetFieldName ||
                          it.fieldName.trim().toLowerCase() === targetFieldName.trim().toLowerCase())
                    ) ??
                    inventoryItems.find(
                      (it) =>
                        it.itemNumber.trim().toLowerCase() === targetItemNumber.trim().toLowerCase()
                    );
                  if (fallbackItem) {
                    targetFieldId = fallbackItem.fieldId;
                    targetFieldName = fallbackItem.fieldName;
                    targetItemId = fallbackItem.id;
                    targetItemNumber = fallbackItem.itemNumber;
                    targetItemName = fallbackItem.itemName;
                    if (!targetUnitPrice) targetUnitPrice = fallbackItem.unitPrice;
                  }
                }

                if (targetItemId && targetFieldName && targetItemNumber && targetItemName) {
                  const txPayload = {
                    txType: payload.inventoryMovementType,
                    fieldId: targetFieldId,
                    fieldName: targetFieldName,
                    itemId: targetItemId,
                    itemNumber: targetItemNumber,
                    itemName: targetItemName,
                    quantity: payload.inventoryQty,
                    unitPrice: targetUnitPrice,
                    destination:
                      payload.inventoryDestination ||
                      (payload.inventoryMovementType === 'IN' ? 'Warehouse Pusat' : ''),
                    picName: payload.technicianName,
                    txDate: payload.workDate,
                    dailyReportCode: reportCode,
                    notes: `Dari Aktivitas Harian (${reportCode})`,
                  };

                  if (existingLinkedTx) {
                    await updateInventoryTransaction(user.uid, existingLinkedTx, txPayload);
                  } else {
                    await addInventoryTransaction(user.uid, txPayload);
                  }
                  inventorySynced = true;
                }
              } else if (isEdit && existingLinkedTx && payload.inventoryMovementType === 'NONE') {
                await deleteInventoryTransaction(user.uid, existingLinkedTx.id);
              }

              showToast(
                isEdit
                  ? inventorySynced
                    ? `Daily Report ${reportCode} & mutasi Inventory berhasil diperbarui.`
                    : `Daily Report ${reportCode} berhasil diperbarui.`
                  : inventorySynced
                    ? `Daily Report ${reportCode} & mutasi Inventory (${payload.inventoryMovementType}) otomatis tercatat.`
                    : `Daily Work Report ${reportCode} berhasil disimpan ke Firebase.`
              );
              setActiveModal(null);
            });
          }}
          onUpdatePhotos={
            activeModal.report
              ? async (photoUris) => {
                  const rep = activeModal.report!;
                  await runAction(
                    () => updateDailyWorkReportPhotos(user.uid, rep.id, photoUris),
                    `Foto dokumentasi ${rep.reportCode} diperbarui.`
                  );
                }
              : undefined
          }
          onCycleStatus={
            activeModal.report
              ? async () => {
                  const rep = activeModal.report!;
                  await runAction(async () => {
                    const next = await cycleDailyWorkReportStatus(user.uid, rep);
                    setActiveModal({
                      ...activeModal,
                      report: { ...rep, status: next },
                    });
                    showToast(`${rep.reportCode} diubah ke status ${next}.`);
                  });
                }
              : undefined
          }
          onSwitchToEdit={
            activeModal.report
              ? () =>
                  setActiveModal({
                    type: 'DAILY_REPORT',
                    mode: 'edit',
                    category: activeModal.category,
                    report: activeModal.report,
                  })
              : undefined
          }
          onDelete={
            activeModal.report
              ? async () => {
                  const rep = activeModal.report!;
                  await runAction(async () => {
                    await deleteDailyWorkReport(user.uid, rep.id);
                    setActiveModal(null);
                    showToast(`${rep.reportCode} berhasil dihapus.`);
                  });
                }
              : undefined
          }
          onPreviewImage={(url, caption) => setLightbox({ url, caption })}
          onToast={(msg) => showToast(msg)}
        />
      )}

      {activeModal?.type === 'SCM_JOB' && (
        <ScmJobModal
          mode={activeModal.mode}
          initialCategory={activeModal.category}
          existingScmJob={activeModal.scmJob}
          teamMembers={scopedTeamMembers}
          defaultPicName={displayName}
          placementOptions={placementOptions}
          defaultWorkPlacement={hasFullPlacement ? '' : userWorkPlacement}
          allowSelectPlacement={hasFullPlacement}
          canEdit={canEdit}
          isSubmitting={isSubmitting}
          onClose={() => setActiveModal(null)}
          onSubmit={async (payload) => {
            const existing = activeModal.scmJob;
            await runAction(async () => {
              if (activeModal.mode === 'edit' && existing) {
                await updateScmJob(user.uid, existing, payload);
                showToast(`Job SCM ${existing.jobCode} berhasil diperbarui.`);
              } else {
                await addScmJob(user.uid, {
                  ...payload,
                  nextCodeNumber: nextScmCodeNumber,
                });
                showToast('Job SCM baru berhasil disimpan ke Firebase.');
              }
              setActiveModal(null);
            });
          }}
          onUpdatePhotos={
            activeModal.scmJob
              ? async (isBefore, photoUris) => {
                  const scm = activeModal.scmJob!;
                  await runAction(
                    () => updateScmJobPhotos(user.uid, scm, isBefore, photoUris),
                    `Foto ${isBefore ? 'Sebelum' : 'Sesudah'} ${scm.jobCode} disimpan.`
                  );
                }
              : undefined
          }
          onCycleStatus={
            activeModal.scmJob
              ? async () => {
                  const scm = activeModal.scmJob!;
                  await runAction(async () => {
                    const next = await cycleScmJobStatus(user.uid, scm);
                    setActiveModal({
                      ...activeModal,
                      scmJob: { ...scm, status: next },
                    });
                    showToast(`${scm.jobCode} diubah ke status ${next}.`);
                  });
                }
              : undefined
          }
          onSwitchToEdit={
            activeModal.scmJob
              ? () =>
                  setActiveModal({
                    type: 'SCM_JOB',
                    mode: 'edit',
                    category: activeModal.category,
                    scmJob: activeModal.scmJob,
                  })
              : undefined
          }
          onDelete={
            activeModal.scmJob
              ? async () => {
                  const scm = activeModal.scmJob!;
                  await runAction(async () => {
                    await deleteScmJob(user.uid, scm.id);
                    setActiveModal(null);
                    showToast(`${scm.jobCode} berhasil dihapus.`);
                  });
                }
              : undefined
          }
          onPreviewImage={(url, caption) => setLightbox({ url, caption })}
          onToast={(msg) => showToast(msg)}
        />
      )}

      {activeModal?.type === 'WORK_STATUS' && (
        <WorkStatusModal
          teamMembers={scopedTeamMembers}
          workStatusLogs={scopedWorkStatusLogs}
          defaultPersonName={displayName}
          initialPersonName={activeModal.initialPersonName}
          isSubmitting={isSubmitting}
          onClose={() => setActiveModal(null)}
          onSubmit={async ({ personName, workStatus, destinationNote }) => {
            const matchedMember = teamMembers.find(
              (m) =>
                sanitizePersonNameOnly(m.name).toLowerCase() ===
                sanitizePersonNameOnly(personName).toLowerCase()
            );
            await runAction(async () => {
              await submitWorkStatus(
                user.uid,
                personName,
                workStatus,
                destinationNote,
                matchedMember?.id ?? null
              );
              setActiveModal(null);
              showToast(`Posisi kerja ${personName} diperbarui ke ${workStatus}.`);
            });
          }}
        />
      )}

      {activeModal?.type === 'BRIEFING' && (
        <BriefingModal
          existingBriefing={activeModal.briefing}
          canEdit={canEdit}
          isSubmitting={isSubmitting}
          onClose={() => setActiveModal(null)}
          onSubmit={async (payload) => {
            const existing = activeModal.briefing;
            const isPersistedEdit = Boolean(
              existing && existing.id && !existing.id.startsWith('seed_')
            );
            await runAction(async () => {
              if (isPersistedEdit && existing) {
                await updateBriefing(user.uid, existing.id, payload);
                showToast('Info briefing berhasil diperbarui.');
              } else {
                await addBriefing(user.uid, {
                  ...payload,
                  nextSortOrder: nextBriefingSortOrder,
                });
                showToast('Info briefing baru berhasil dipublikasikan.');
              }
              setActiveModal(null);
            });
          }}
          onDelete={
            activeModal.briefing && !activeModal.briefing.id.startsWith('seed_')
              ? async () => {
                  const br = activeModal.briefing!;
                  await runAction(async () => {
                    await deleteBriefing(user.uid, br.id);
                    setActiveModal(null);
                    showToast('Info briefing berhasil dihapus.');
                  });
                }
              : undefined
          }
        />
      )}

      {activeModal?.type === 'TEAM_MEMBER' && (
        <TeamMemberModal
          existingMember={activeModal.member}
          availableRoles={allJobTitles}
          workPlacements={workPlacements}
          placementNames={placementOptions}
          canEdit={canEdit}
          canManagePlacements={canManagePlacements}
          restrictedPlacement={restrictedPlacement}
          isSubmitting={isSubmitting}
          onClose={() => setActiveModal(null)}
          onAddCustomRole={(roleName) => addCustomJobTitle(roleName)}
          onAddWorkPlacement={async (name, description) => {
            const { placement } = await handleAddUnifiedPlacementAndField(name, description);
            showToast(`Penempatan Kerja "${placement.name}" berhasil ditambahkan ke Tim & Inventory.`);
            return placement;
          }}
          onDeleteWorkPlacement={async (placementId, placementName) => {
            await runAction(
              () =>
                handleDeleteUnifiedPlacementOrField({
                  placementId,
                  name: placementName,
                }),
              `Penempatan Kerja "${placementName}" berhasil dihapus dari Tim & Inventory.`
            );
          }}
          onSubmit={async ({ name, role, specialty, whatsappNumber, workPlacement }) => {
            const existing = activeModal.member;
            await runAction(async () => {
              if (existing) {
                await updateTeamMember(
                  user.uid,
                  existing.id,
                  name,
                  role,
                  specialty,
                  whatsappNumber,
                  workPlacement
                );
                showToast(`Data anggota ${name} berhasil diperbarui.`);
              } else {
                await addTeamMember(
                  user.uid,
                  name,
                  role,
                  specialty,
                  whatsappNumber,
                  nextTeamSortOrder,
                  workPlacement
                );
                showToast(`Anggota baru ${name} ditambahkan ke tim.`);
              }
              setActiveModal(null);
            });
          }}
          onDelete={
            activeModal.member
              ? async () => {
                  const member = activeModal.member!;
                  const targetKey = sanitizePersonNameOnly(member.name).toLowerCase();
                  const matchingLogIds = workStatusLogs
                    .filter((l) => sanitizePersonNameOnly(l.personName).toLowerCase() === targetKey)
                    .map((l) => l.id)
                    .filter(Boolean);
                  await runAction(async () => {
                    await deletePersonPositionsAndMember(user.uid, member.id, matchingLogIds);
                    setActiveModal(null);
                    showToast(`Anggota ${member.name} dihapus dari Tim & Halaman Posisi.`);
                  });
                }
              : undefined
          }
        />
      )}

      {activeModal?.type === 'WA_REMINDER' && (
        <WhatsAppReminderModal
          currentUserName={displayName}
          teamMembers={scopedTeamMembers}
          workOrders={scopedWorkOrders}
          dailyWorkReports={scopedDailyReports}
          scmJobs={scopedScmJobs}
          briefings={effectiveBriefings}
          onClose={() => setActiveModal(null)}
          onEditMember={(member) => setActiveModal({ type: 'TEAM_MEMBER', member })}
          onToast={(msg) => showToast(msg)}
        />
      )}

      {activeModal?.type === 'SIGN_OUT_CONFIRM' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#162742]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl border border-[#D5E2F4] bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1F2] text-[#E11D48]">
                <LogOut className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#162742]">Keluar dari Akun?</h3>
                <p className="text-xs text-[#526684]">{user.email || displayName}</p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#526684]">
              Data yang sudah tersimpan di Firebase akan tetap aman dan tersinkronisasi dengan aplikasi Android E&I Team.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="rounded-xl border border-[#D5E2F4] px-4 py-2 text-xs font-bold text-[#526684] hover:bg-[#F1F6FD]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  setActiveModal(null);
                  await signOutAccount();
                }}
                className="rounded-xl bg-[#E11D48] px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      <PhotoLightboxModal
        imageUrl={lightbox?.url ?? null}
        caption={lightbox?.caption}
        onClose={() => setLightbox(null)}
      />

      {/* Toast Notification Banner */}
      {toast && (
        <div className="fixed right-4 bottom-20 z-50 flex max-w-md items-center gap-2.5 rounded-2xl border border-[#D5E2F4] bg-[#162742] px-4 py-3 text-xs font-semibold text-white shadow-2xl lg:bottom-6">
          {toast.isReminder ? (
            <AlarmClockCheck className="h-4 w-4 shrink-0 text-emerald-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-400" />
          )}
          <span className="flex-1">{toast.message}</span>
          {toast.isReminder && (
            <button
              type="button"
              onClick={() => {
                setToast(null);
                setActiveModal({ type: 'WA_REMINDER' });
              }}
              className="shrink-0 rounded-lg bg-[#059669] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-600"
            >
              Kirim WA
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            className="shrink-0 rounded-full p-1 text-slate-300 hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </AppLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortalContent />
    </ErrorBoundary>
  );
}
