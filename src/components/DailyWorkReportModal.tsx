import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Check,
  Edit3,
  Loader2,
  Lock,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeInventoryStockSummaries,
  DailyReportCategory,
  DailyReportStatus,
  EiSeedDefaults,
  formatIndonesianDate,
  formatRupiah,
  hasAllPlacementAccess,
  normalizeWorkPlacement,
  parseDailyReportCategory,
  parseDailyReportStatus,
  resolveDailyReportPhotos,
  sanitizePersonNameOnly,
  type DailyWorkReport,
  type InventoryDestination,
  type InventoryField,
  type InventoryItem,
  type InventoryMovementType,
  type InventoryTransaction,
  type TeamMember,
} from '../models/eiModels';
import { PhotoUploaderSection } from './PhotoUploaderSection';
import { QrScannerModal } from './QrScannerModal';
import { InventoryDestinationModal } from './InventoryModals';

export interface DailyReportSubmitPayload {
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
  inventoryMovementType: InventoryMovementType;
  inventoryFieldId?: string;
  inventoryFieldName?: string;
  inventoryItemId?: string;
  inventoryItemNumber?: string;
  inventoryItemName?: string;
  inventoryQty?: number;
  inventoryUnitPrice?: number;
  inventoryTotalPrice?: number;
  inventoryDestination?: string;
  createNewStockItem?: {
    fieldId: string;
    fieldName: string;
    itemNumber: string;
    itemName: string;
    initialStock: number;
    unitPrice: number;
    qrCode: string;
    unit: string;
  };
}

interface DailyWorkReportModalProps {
  mode: 'create' | 'edit' | 'photo';
  initialCategory: DailyReportCategory;
  existingReport?: DailyWorkReport | null;
  teamMembers: TeamMember[];
  defaultTechnicianName: string;
  placementOptions?: string[];
  defaultWorkPlacement?: string;
  allowSelectPlacement?: boolean;
  restrictedPlacement?: string | null;
  canEdit: boolean;
  inventoryFields: InventoryField[];
  inventoryItems: InventoryItem[];
  inventoryTransactions: InventoryTransaction[];
  inventoryDestinations: InventoryDestination[];
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (payload: DailyReportSubmitPayload) => Promise<void>;
  onAddDestination: (params: { name: string; description: string }) => Promise<InventoryDestination>;
  onUpdateDestination: (
    existing: InventoryDestination,
    params: { name: string; description: string }
  ) => Promise<void>;
  onDeleteDestination: (destId: string) => Promise<void>;
  onUpdatePhotos?: (photoUris: string[]) => Promise<void>;
  onCycleStatus?: () => Promise<void>;
  onSwitchToEdit?: () => void;
  onDelete?: () => Promise<void>;
  onPreviewImage: (url: string, caption: string) => void;
  onToast: (msg: string) => void;
}

export function DailyWorkReportModal({
  mode,
  initialCategory,
  existingReport,
  teamMembers,
  defaultTechnicianName,
  placementOptions = [],
  defaultWorkPlacement = '',
  allowSelectPlacement = true,
  restrictedPlacement = null,
  canEdit,
  inventoryFields,
  inventoryItems,
  inventoryTransactions,
  inventoryDestinations,
  isSubmitting,
  onClose,
  onSubmit,
  onAddDestination,
  onUpdateDestination,
  onDeleteDestination,
  onUpdatePhotos,
  onCycleStatus,
  onSwitchToEdit,
  onDelete,
  onPreviewImage,
  onToast,
}: DailyWorkReportModalProps) {
  const isEditMode = mode === 'edit' && Boolean(existingReport);
  const isPhotoMode = mode === 'photo' && Boolean(existingReport);

  const techOptions = (() => {
    const names = teamMembers
      .map((m) => sanitizePersonNameOnly(m.name))
      .filter(Boolean);
    const unique = Array.from(new Set(names));
    const base =
      unique.length > 0
        ? unique
        : [
            EiSeedDefaults.TEKNISI_1_NAME,
            EiSeedDefaults.TEKNISI_2_NAME,
            EiSeedDefaults.TEKNISI_3_NAME,
            EiSeedDefaults.TEKNISI_4_NAME,
            EiSeedDefaults.TEKNISI_5_NAME,
            EiSeedDefaults.TEKNISI_6_NAME,
          ];
    const existingTech = existingReport
      ? sanitizePersonNameOnly(existingReport.technicianName)
      : '';
    if (existingTech && !base.some((x) => x.toLowerCase() === existingTech.toLowerCase())) {
      return [existingTech, ...base];
    }
    return base;
  })();

  const memberPlacementMap = useMemo(() => {
    const map = new Map<string, string>();
    teamMembers.forEach((m) => {
      const key = sanitizePersonNameOnly(m.name).toLowerCase();
      const wp = normalizeWorkPlacement(m.workPlacement);
      if (key && wp) map.set(key, wp);
    });
    return map;
  }, [teamMembers]);

  const initialTech = (() => {
    const existingTech = existingReport
      ? sanitizePersonNameOnly(existingReport.technicianName)
      : '';
    if (existingTech) return existingTech;
    const cleanDefault = sanitizePersonNameOnly(defaultTechnicianName);
    const match = techOptions.find((t) => t.toLowerCase() === cleanDefault.toLowerCase());
    return match || techOptions[0] || EiSeedDefaults.TEKNISI_1_NAME;
  })();

  const [workDate, setWorkDate] = useState(
    existingReport?.workDate || formatIndonesianDate(new Date())
  );
  const [technicianName, setTechnicianName] = useState(initialTech);
  const [workPlacement, setWorkPlacement] = useState(() => {
    const memberWp = memberPlacementMap.get(sanitizePersonNameOnly(initialTech).toLowerCase()) || '';
    if (!allowSelectPlacement && (restrictedPlacement || defaultWorkPlacement)) {
      return restrictedPlacement || defaultWorkPlacement;
    }
    return (
      memberWp ||
      normalizeWorkPlacement(existingReport?.workPlacement) ||
      restrictedPlacement ||
      defaultWorkPlacement ||
      ''
    );
  });

  const selectedMemberPlacement =
    memberPlacementMap.get(sanitizePersonNameOnly(technicianName).toLowerCase()) || '';
  const lockedPlacement =
    !allowSelectPlacement
      ? restrictedPlacement || defaultWorkPlacement || selectedMemberPlacement || workPlacement
      : selectedMemberPlacement;
  const effectivePlacement = normalizeWorkPlacement(lockedPlacement || workPlacement);
  const effectiveLockedStockField =
    restrictedPlacement ||
    (effectivePlacement && !hasAllPlacementAccess(effectivePlacement) ? effectivePlacement : '');

  const [category, setCategory] = useState<DailyReportCategory>(
    existingReport ? parseDailyReportCategory(existingReport.category) : initialCategory
  );
  const [equipmentName, setEquipmentName] = useState(existingReport?.equipmentName || '');
  const [workLocation, setWorkLocation] = useState(existingReport?.workLocation || '');
  const [activityDescription, setActivityDescription] = useState(
    existingReport?.activityDescription || ''
  );
  const [startTime, setStartTime] = useState(existingReport?.startTime || '08.00');
  const [endTime, setEndTime] = useState(existingReport?.endTime || '09.00');
  const [workResult, setWorkResult] = useState(existingReport?.workResult || '');
  const [status, setStatus] = useState<DailyReportStatus>(
    existingReport ? parseDailyReportStatus(existingReport.status) : DailyReportStatus.PROSES
  );
  const [issuesFound, setIssuesFound] = useState(existingReport?.issuesFound || '-');
  const [photoUris, setPhotoUris] = useState<string[]>(
    existingReport ? resolveDailyReportPhotos(existingReport) : []
  );

  // Inventory integration states
  const summaries = useMemo(
    () => computeInventoryStockSummaries(inventoryItems, inventoryTransactions),
    [inventoryItems, inventoryTransactions]
  );

  const [movementType, setMovementType] = useState<InventoryMovementType>(
    existingReport?.inventoryMovementType ?? 'NONE'
  );
  const [selectedItemId, setSelectedItemId] = useState<string>(() => {
    if (!existingReport?.inventoryItemNumber) return '';
    const targetNum = existingReport.inventoryItemNumber.toLowerCase();
    const targetField = existingReport.inventoryFieldName?.toLowerCase() || '';
    const exactFieldMatch = targetField
      ? inventoryItems.find(
          (i) => i.itemNumber.toLowerCase() === targetNum && i.fieldName.toLowerCase() === targetField
        )
      : undefined;
    const match =
      exactFieldMatch ||
      inventoryItems.find((i) => i.itemNumber.toLowerCase() === targetNum);
    return match?.id ?? '';
  });
  const [itemSearch, setItemSearch] = useState(
    existingReport?.inventoryItemNumber
      ? `${existingReport.inventoryItemNumber} - ${existingReport.inventoryItemName || ''}`
      : ''
  );
  const [manualMode, setManualMode] = useState(false);
  const effectiveManualFieldOptions = useMemo(() => {
    if (effectiveLockedStockField) {
      const existing = inventoryFields.find(
        (f) => f.name.trim().toLowerCase() === effectiveLockedStockField.trim().toLowerCase()
      );
      return existing
        ? [existing]
        : [
            {
              id: `placement_${effectiveLockedStockField.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
              workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
              userId: '',
              name: effectiveLockedStockField,
              description: '',
              sortOrder: 0,
            },
          ];
    }
    return inventoryFields;
  }, [inventoryFields, effectiveLockedStockField]);
  const [manualFieldName, setManualFieldName] = useState(
    effectiveLockedStockField ||
      existingReport?.inventoryFieldName ||
      inventoryFields[0]?.name ||
      'Medco Fariz'
  );
  const [manualItemNumber, setManualItemNumber] = useState(existingReport?.inventoryItemNumber || '');
  const [manualItemName, setManualItemName] = useState(existingReport?.inventoryItemName || '');
  const [manualInitialStock, setManualInitialStock] = useState('0');
  const [manualUnitPrice, setManualUnitPrice] = useState(
    existingReport?.inventoryUnitPrice ? String(existingReport.inventoryUnitPrice) : '0'
  );
  const [invQty, setInvQty] = useState(
    existingReport?.inventoryQty && existingReport.inventoryQty > 0
      ? String(existingReport.inventoryQty)
      : '1'
  );
  // OUT uses tujuan pemakaian dropdown (MP 7117, etc.); IN uses independent Sumber Barang Masuk
  const [invDestination, setInvDestination] = useState(
    existingReport?.inventoryMovementType === 'OUT'
      ? existingReport.inventoryDestination || inventoryDestinations[0]?.name || 'MP 7117'
      : inventoryDestinations[0]?.name || 'MP 7117'
  );
  const [invInSource, setInvInSource] = useState(
    existingReport?.inventoryMovementType === 'IN'
      ? existingReport.inventoryDestination || 'Warehouse Pusat'
      : 'Warehouse Pusat'
  );
  const [showQuickAddDest, setShowQuickAddDest] = useState(false);
  const [quickDestName, setQuickDestName] = useState('');
  const [showManageDestModal, setShowManageDestModal] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleTechnicianChange = (nextTech: string) => {
    setTechnicianName(nextTech);
    const memberWp = memberPlacementMap.get(sanitizePersonNameOnly(nextTech).toLowerCase()) || '';
    const nextWp =
      !allowSelectPlacement && (restrictedPlacement || defaultWorkPlacement)
        ? restrictedPlacement || defaultWorkPlacement
        : memberWp || defaultWorkPlacement || '';
    setWorkPlacement(nextWp);

    const nextStockLock =
      restrictedPlacement ||
      (nextWp && !hasAllPlacementAccess(nextWp) ? nextWp : '');
    if (nextStockLock) {
      setManualFieldName(nextStockLock);
      if (selectedItemId) {
        const currentSummary = summaries.find((s) => s.item.id === selectedItemId);
        if (
          currentSummary &&
          currentSummary.fieldName.trim().toLowerCase() !== nextStockLock.trim().toLowerCase()
        ) {
          setSelectedItemId('');
          setItemSearch('');
        }
      }
    }
  };

  const scopedSummaries = useMemo(() => {
    if (!effectiveLockedStockField) return summaries;
    const target = effectiveLockedStockField.trim().toLowerCase();
    return summaries.filter((s) => s.fieldName.trim().toLowerCase() === target);
  }, [summaries, effectiveLockedStockField]);

  const selectedSummary = useMemo(
    () => scopedSummaries.find((s) => s.item.id === selectedItemId) ?? null,
    [scopedSummaries, selectedItemId]
  );

  const filteredSummaries = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return scopedSummaries.slice(0, 10);
    return scopedSummaries
      .filter(
        (s) =>
          s.itemNumber.toLowerCase().includes(q) ||
          s.itemName.toLowerCase().includes(q) ||
          s.fieldName.toLowerCase().includes(q) ||
          (s.item.qrCode || '').toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [scopedSummaries, itemSearch]);

  const invQtyNum = Math.max(0, Number(invQty) || 0);
  const invUnitPrice = manualMode
    ? Math.max(0, Number(manualUnitPrice) || 0)
    : selectedSummary?.unitPrice ?? (existingReport?.inventoryUnitPrice || 0);
  const invTotalPrice = invQtyNum * invUnitPrice;

  const projectedSisaStock = selectedSummary
    ? movementType === 'IN'
      ? selectedSummary.sisaStock + invQtyNum
      : movementType === 'OUT'
        ? selectedSummary.sisaStock - invQtyNum
        : selectedSummary.sisaStock
    : movementType === 'IN'
      ? (Number(manualInitialStock) || 0) + invQtyNum
      : (Number(manualInitialStock) || 0) - invQtyNum;

  const handleSelectInventoryItem = (summaryId: string) => {
    const found = summaries.find((s) => s.item.id === summaryId);
    if (!found) return;
    setSelectedItemId(found.item.id);
    setItemSearch(`${found.itemNumber} - ${found.itemName}`);
    setManualMode(false);
    setError(null);
  };

  const handleQrDecoded = (decoded: string) => {
    setShowQrScanner(false);
    const clean = decoded.trim().toLowerCase();
    const matched = scopedSummaries.find(
      (s) =>
        (s.item.qrCode || '').trim().toLowerCase() === clean ||
        s.itemNumber.trim().toLowerCase() === clean ||
        s.itemName.trim().toLowerCase() === clean
    );
    if (matched) {
      handleSelectInventoryItem(matched.item.id);
      onToast(`Barang ditemukan: ${matched.itemNumber} - ${matched.itemName}`);
    } else {
      setManualMode(true);
      setManualItemNumber(decoded.trim());
      setItemSearch(decoded.trim());
      onToast(`QR "${decoded}" belum ada di Stock. Silakan isi manual (+), otomatis tersimpan ke Inventory.`);
    }
  };

  const handleQuickAddDestination = async () => {
    const clean = quickDestName.trim();
    if (!clean) return;
    try {
      const created = await onAddDestination({ name: clean, description: '' });
      setInvDestination(created.name);
      setQuickDestName('');
      setShowQuickAddDest(false);
      onToast(`Tujuan "${created.name}" ditambahkan.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah tujuan pemakaian.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!technicianName.trim()) {
      setError('Nama teknisi wajib dipilih.');
      return;
    }
    if (!equipmentName.trim()) {
      setError('Nama equipment wajib diisi.');
      return;
    }
    if (!workLocation.trim()) {
      setError('Lokasi pekerjaan wajib diisi.');
      return;
    }
    if (!activityDescription.trim()) {
      setError('Deskripsi aktivitas wajib diisi.');
      return;
    }
    if (!workResult.trim()) {
      setError('Hasil pekerjaan wajib diisi.');
      return;
    }

    let resolvedSummary = selectedSummary;
    if (movementType !== 'NONE' && !manualMode && !resolvedSummary && itemSearch.trim()) {
      const q = itemSearch.trim().toLowerCase();
      resolvedSummary =
        scopedSummaries.find(
          (s) =>
            (s.item.qrCode || '').trim().toLowerCase() === q ||
            s.itemNumber.trim().toLowerCase() === q ||
            s.itemName.trim().toLowerCase() === q ||
            `${s.itemNumber} - ${s.itemName}`.toLowerCase() === q
        ) ?? null;
      if (resolvedSummary) {
        setSelectedItemId(resolvedSummary.item.id);
      }
    }

    if (movementType !== 'NONE') {
      if (invQtyNum <= 0) {
        setError('Jumlah spare part / barang masuk harus lebih dari 0.');
        return;
      }
      if (!resolvedSummary && (!manualMode || !manualItemNumber.trim() || !manualItemName.trim())) {
        setError('Klik salah satu barang dari daftar Stock / Scan QR, atau aktifkan Isi Manual (+) untuk barang baru.');
        return;
      }
    }

    setError(null);

    const effectiveManualFieldName = effectiveLockedStockField || manualFieldName;
    const matchedField = effectiveManualFieldOptions.find(
      (f) => f.name.trim().toLowerCase() === effectiveManualFieldName.trim().toLowerCase()
    );
    const effectiveUnitPrice = manualMode
      ? Math.max(0, Number(manualUnitPrice) || 0)
      : resolvedSummary?.unitPrice ?? (existingReport?.inventoryUnitPrice || 0);
    const effectiveTotalPrice = invQtyNum * effectiveUnitPrice;
    const effectiveDestination =
      movementType === 'OUT'
        ? invDestination
        : invInSource.trim() || 'Warehouse Pusat';

    const payload: DailyReportSubmitPayload = {
      workDate,
      technicianName,
      workPlacement: effectivePlacement,
      category,
      equipmentName,
      workLocation,
      activityDescription,
      startTime,
      endTime,
      workResult,
      status,
      issuesFound,
      photoUris,
      inventoryMovementType: movementType,
    };

    if (movementType !== 'NONE') {
      if (resolvedSummary && !manualMode) {
        payload.inventoryFieldId = resolvedSummary.item.fieldId;
        payload.inventoryFieldName = resolvedSummary.fieldName;
        payload.inventoryItemId = resolvedSummary.item.id;
        payload.inventoryItemNumber = resolvedSummary.itemNumber;
        payload.inventoryItemName = resolvedSummary.itemName;
        payload.inventoryQty = invQtyNum;
        payload.inventoryUnitPrice = effectiveUnitPrice;
        payload.inventoryTotalPrice = effectiveTotalPrice;
        payload.inventoryDestination = effectiveDestination;
      } else {
        payload.inventoryFieldId = matchedField?.id ?? 'general';
        payload.inventoryFieldName = effectiveManualFieldName;
        payload.inventoryItemNumber = manualItemNumber.trim();
        payload.inventoryItemName = manualItemName.trim();
        payload.inventoryQty = invQtyNum;
        payload.inventoryUnitPrice = effectiveUnitPrice;
        payload.inventoryTotalPrice = effectiveTotalPrice;
        payload.inventoryDestination = effectiveDestination;
        payload.createNewStockItem = {
          fieldId: matchedField?.id ?? 'general',
          fieldName: effectiveManualFieldName,
          itemNumber: manualItemNumber.trim(),
          itemName: manualItemName.trim(),
          initialStock: Math.max(0, Number(manualInitialStock) || 0),
          unitPrice: effectiveUnitPrice,
          qrCode: manualItemNumber.trim(),
          unit: 'ea',
        };
      }
    }

    await onSubmit(payload);
  };

  if (isPhotoMode && existingReport) {
    return (
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#162742]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
        <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] border border-[#D5E2F4] bg-white p-5 shadow-2xl sm:rounded-[28px] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-block rounded-lg bg-[#EAF2FF] px-2.5 py-1 text-[11px] font-bold text-[#1554B5]">
                {existingReport.category} • {existingReport.reportCode}
              </span>
              <h3 className="mt-1.5 text-lg font-extrabold text-[#162742]">
                {existingReport.equipmentName}
              </h3>
              <p className="text-xs text-[#526684]">
                {sanitizePersonNameOnly(existingReport.technicianName)} • {existingReport.workDate} (
                {existingReport.startTime}–{existingReport.endTime} WIB)
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF2FC] text-[#162742] hover:bg-[#D6E6FF]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 space-y-2 rounded-xl bg-[#F1F6FD] p-3 text-xs text-[#162742]">
            <p>
              <span className="font-bold">Aktivitas:</span> {existingReport.activityDescription}
            </p>
            <p>
              <span className="font-bold">Hasil:</span> {existingReport.workResult || '-'}
            </p>
            <p>
              <span className="font-bold">Lokasi:</span> {existingReport.workLocation}
            </p>
            <p>
              <span className="font-bold">Kendala:</span> {existingReport.issuesFound || '-'}
            </p>
            {existingReport.inventoryMovementType && existingReport.inventoryMovementType !== 'NONE' && (
              <p className="rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 font-semibold text-[#1554B5]">
                <span className="font-extrabold">
                  Inventory ({existingReport.inventoryMovementType === 'IN' ? 'Barang Masuk' : 'Pemakaian Spare Part'}):
                </span>{' '}
                {existingReport.inventoryItemNumber} — {existingReport.inventoryItemName} ({existingReport.inventoryQty} pcs) •{' '}
                {formatRupiah(existingReport.inventoryTotalPrice || 0)}
                {existingReport.inventoryDestination ? ` → Tujuan: ${existingReport.inventoryDestination}` : ''}
              </p>
            )}
          </div>

          {canEdit && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {onCycleStatus && (
                <button
                  type="button"
                  onClick={onCycleStatus}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#EAF2FF] px-3.5 py-2 text-xs font-bold text-[#1554B5] hover:bg-[#D6E6FF]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Status: {existingReport.status} (Ubah)
                </button>
              )}
              {onSwitchToEdit && (
                <button
                  type="button"
                  onClick={onSwitchToEdit}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D5E2F4] bg-white px-3.5 py-2 text-xs font-bold text-[#162742] hover:bg-[#F1F6FD]"
                >
                  Edit Laporan Harian
                </button>
              )}
            </div>
          )}

          <div className="mt-4">
            <PhotoUploaderSection
              title="Foto Dokumentasi Harian (maks 4)"
              photos={photoUris}
              disabled={isSubmitting || !canEdit}
              onChange={(next) => {
                if (!canEdit) return;
                setPhotoUris(next);
                onUpdatePhotos?.(next);
              }}
              onPreview={onPreviewImage}
              onToast={onToast}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#162742]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
        <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] border border-[#D5E2F4] bg-white p-5 shadow-2xl sm:rounded-[28px] sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-block rounded-lg bg-[#EAF2FF] px-2.5 py-1 text-[11px] font-bold uppercase text-[#1554B5]">
                {category}
              </span>
              <h3 className="mt-1.5 text-lg font-extrabold text-[#162742]">
                {isEditMode ? `Edit ${existingReport?.reportCode}` : 'Daily Work Report'}
              </h3>
              <p className="text-xs text-[#526684]">
                Lengkapi laporan aktivitas harian teknisi &amp; mutasi spare part Inventory.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF2FC] text-[#162742] hover:bg-[#D6E6FF]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#162742]">
                  1. Tanggal Pekerjaan
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={workDate}
                  onChange={(e) => setWorkDate(e.target.value)}
                  placeholder="Contoh: 25 Nov 2026"
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#162742]">
                  2. Nama Teknisi
                </label>
                <select
                  value={technicianName}
                  onChange={(e) => handleTechnicianChange(e.target.value)}
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
                >
                  {techOptions.map((n) => {
                    const wp = memberPlacementMap.get(n.toLowerCase());
                    return (
                      <option key={n} value={n}>
                        {wp ? `${n} (${wp})` : n}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#162742]">
                Penempatan Kerja / Site {lockedPlacement ? '(Terkunci sesuai Tim)' : ''}
              </label>
              {allowSelectPlacement && !lockedPlacement ? (
                <select
                  value={workPlacement}
                  onChange={(e) => setWorkPlacement(e.target.value)}
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#162742] focus:border-[#2573E8] focus:outline-none"
                >
                  <option value="">Umum / Semua Penempatan</option>
                  {Array.from(
                    new Set([...(workPlacement ? [workPlacement] : []), ...placementOptions].filter(Boolean))
                  ).map((wp) => (
                    <option key={wp} value={wp}>
                      {wp}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#BFD5F8] bg-[#EEF5FF] px-3.5 py-2.5 text-xs font-bold text-[#1554B5]">
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 shrink-0" />
                    {effectivePlacement || '-'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#1554B5]">
                    <Lock className="h-3 w-3" />
                    Sesuai List Tim
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#162742]">
                3. Kategori Pekerjaan
              </label>
              <div className="flex flex-wrap gap-1.5">
                {Object.values(DailyReportCategory).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      category === cat
                        ? 'bg-[#1554B5] text-white'
                        : 'border border-[#D5E2F4] bg-[#F1F6FD] text-[#526684] hover:bg-[#EAF2FF]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#162742]">
                  4. Nama Equipment
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={equipmentName}
                  onChange={(e) => {
                    setEquipmentName(e.target.value);
                    setError(null);
                  }}
                  placeholder="Contoh: Pressure Transmitter PT-101"
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#162742]">
                  5. Lokasi Pekerjaan
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={workLocation}
                  onChange={(e) => {
                    setWorkLocation(e.target.value);
                    setError(null);
                  }}
                  placeholder="Contoh: Compressor Area / Workshop"
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#162742]">
                6. Deskripsi Aktivitas
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={activityDescription}
                onChange={(e) => {
                  setActivityDescription(e.target.value);
                  setError(null);
                }}
                placeholder="Contoh: Pemeriksaan & kalibrasi zero-span transmitter 4-20mA"
                className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#162742]">
                  7. Jam Mulai (WIB)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  placeholder="08.00"
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 font-mono text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#162742]">
                  8. Jam Selesai (WIB)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  placeholder="10.00"
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 font-mono text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#162742]">
                9. Hasil Pekerjaan
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={workResult}
                onChange={(e) => {
                  setWorkResult(e.target.value);
                  setError(null);
                }}
                placeholder="Contoh: Transmitter terkalibrasi normal, deviasi < 0.2%"
                className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#162742]">
                  10. Status Pekerjaan
                </label>
                <div className="flex flex-wrap gap-2">
                  {Object.values(DailyReportStatus).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatus(st)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                        status === st
                          ? 'bg-[#1554B5] text-white'
                          : 'border border-[#D5E2F4] bg-[#F1F6FD] text-[#526684]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#162742]">
                  11. Kendala / Temuan
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={issuesFound}
                  onChange={(e) => setIssuesFound(e.target.value)}
                  placeholder="Isi '-' jika tidak ada kendala"
                  className="w-full rounded-xl border border-[#D5E2F4] bg-white px-3.5 py-2.5 text-sm text-[#162742] focus:border-[#2573E8] focus:outline-none"
                />
              </div>
            </div>

            {/* 12. Inventory Spare Part / Barang Masuk Section */}
            <div className="rounded-2xl border border-[#BFD5F8] bg-[#F4F8FF] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#1554B5]" />
                  <span className="text-xs font-extrabold text-[#162742]">
                    Pemakaian Spare Part / Barang Masuk (Inventory)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setMovementType('NONE')}
                  className={`rounded-xl px-2.5 py-2 text-[11px] font-bold transition ${
                    movementType === 'NONE'
                      ? 'bg-[#162742] text-white'
                      : 'border border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  Tidak Ada
                </button>
                <button
                  type="button"
                  onClick={() => setMovementType('OUT')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-[11px] font-bold transition ${
                    movementType === 'OUT'
                      ? 'bg-amber-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-amber-50'
                  }`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  <span>Pakai Spare Part (Out)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMovementType('IN')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-[11px] font-bold transition ${
                    movementType === 'IN'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  <span>Barang Masuk (In)</span>
                </button>
              </div>

              {movementType !== 'NONE' && (
                <div className="space-y-3 border-t border-blue-200/70 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#1554B5]">
                      Scan QR Code atau Cari Nomor / Nama Barang:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowQrScanner(true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1554B5] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#124596]"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Scan QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setManualMode(!manualMode);
                          if (!manualMode) setSelectedItemId('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{manualMode ? 'Pilih dari Stock' : 'Isi Manual (+)'}</span>
                      </button>
                    </div>
                  </div>

                  {!manualMode ? (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={itemSearch}
                          onChange={(e) => {
                            setItemSearch(e.target.value);
                            if (selectedItemId) setSelectedItemId('');
                          }}
                          placeholder="Cari Nomor Barang atau Nama Barang..."
                          className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-semibold text-[#162742] outline-none focus:border-[#1554B5]"
                        />
                      </div>

                      <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                        {filteredSummaries.length === 0 ? (
                          <div className="p-2.5 text-center text-[11px] text-slate-500">
                            Barang tidak ditemukan. Klik <strong>+ Isi Manual (+)</strong> agar otomatis tersimpan ke halaman Inventory → Stock.
                          </div>
                        ) : (
                          filteredSummaries.map((s) => (
                            <button
                              key={s.item.id}
                              type="button"
                              onClick={() => handleSelectInventoryItem(s.item.id)}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs ${
                                s.item.id === selectedItemId ? 'bg-[#EAF2FF]' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div>
                                <div className="font-bold text-[#162742]">
                                  <span className="font-mono text-[#1554B5]">{s.itemNumber}</span> — {s.itemName}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {s.fieldName} • {formatRupiah(s.unitPrice)}
                                </div>
                              </div>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                  s.sisaStock > 0
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-red-50 text-red-700'
                                }`}
                              >
                                Sisa: {s.sisaStock}
                              </span>
                            </button>
                          ))
                        )}
                      </div>

                      {selectedSummary && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800">
                          <span>
                            Terpilih: {selectedSummary.itemNumber} — {selectedSummary.itemName} ({selectedSummary.fieldName})
                          </span>
                          <span className="text-[10px] uppercase text-emerald-700">Siap Dicatat ke {movementType}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl border border-blue-200 bg-white p-3">
                      <div className="text-[10px] font-bold text-[#1554B5]">
                        Otomatis tersimpan ke Inventory → Stock saat Daily Report disimpan
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <select
                          value={effectiveLockedStockField || manualFieldName}
                          disabled={Boolean(effectiveLockedStockField)}
                          onChange={(e) => setManualFieldName(e.target.value)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#162742] disabled:bg-slate-50"
                        >
                          {effectiveManualFieldOptions.map((f) => (
                            <option key={f.id} value={f.name}>
                              {f.name}
                            </option>
                          ))}
                          {effectiveManualFieldOptions.length === 0 && (
                            <option value="Medco Fariz">Medco Fariz</option>
                          )}
                        </select>
                        <input
                          type="text"
                          value={manualItemNumber}
                          onChange={(e) => setManualItemNumber(e.target.value)}
                          placeholder="Nomor Barang *"
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs font-semibold text-[#162742]"
                        />
                        <input
                          type="text"
                          value={manualItemName}
                          onChange={(e) => setManualItemName(e.target.value)}
                          placeholder="Nama Barang *"
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#162742]"
                        />
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input
                          type="number"
                          min={0}
                          value={manualInitialStock}
                          onChange={(e) => setManualInitialStock(e.target.value)}
                          placeholder="Stock Awal (0 jika baru)"
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#162742]"
                        />
                        <input
                          type="number"
                          min={0}
                          value={manualUnitPrice}
                          onChange={(e) => setManualUnitPrice(e.target.value)}
                          placeholder="Harga per Unit (Rp)"
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#162742]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Live Sisa Stock visibility */}
                  {selectedSummary && (
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-blue-200 bg-white p-2.5 text-[11px] sm:grid-cols-5">
                      <div>
                        <span className="block text-[9px] font-bold uppercase text-slate-400">Stock Awal</span>
                        <span className="font-extrabold text-[#162742]">{selectedSummary.stockAwal}</span>
                      </div>
                      <div>
                        <span className="block text-[9px] font-bold uppercase text-emerald-600">In (+)</span>
                        <span className="font-extrabold text-emerald-700">{selectedSummary.totalIn}</span>
                      </div>
                      <div>
                        <span className="block text-[9px] font-bold uppercase text-amber-600">Out (-)</span>
                        <span className="font-extrabold text-amber-700">{selectedSummary.totalOut}</span>
                      </div>
                      <div>
                        <span className="block text-[9px] font-bold uppercase text-[#1554B5]">Sisa Stock</span>
                        <span className="font-extrabold text-[#1554B5]">{selectedSummary.sisaStock}</span>
                      </div>
                      <div>
                        <span className="block text-[9px] font-bold uppercase text-slate-500">Setelah Input</span>
                        <span
                          className={`font-extrabold ${
                            projectedSisaStock < 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {projectedSisaStock}
                        </span>
                      </div>
                    </div>
                  )}

                  {selectedSummary && projectedSisaStock < 0 && movementType === 'OUT' && (
                    <div className="flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>Jumlah pemakaian melebihi sisa stock saat ini ({selectedSummary.sisaStock}).</span>
                    </div>
                  )}

                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">Jumlah *</label>
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={invQty}
                        onChange={(e) => setInvQty(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#162742]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">
                        Harga / Unit (Ikut Stock)
                      </label>
                      <div className="flex h-[34px] items-center rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-bold text-slate-700">
                        {formatRupiah(invUnitPrice)}
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-700">Harga Total</label>
                      <div className="flex h-[34px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-extrabold text-emerald-700">
                        {formatRupiah(invTotalPrice)}
                      </div>
                    </div>
                  </div>

                  {movementType === 'IN' && (
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-emerald-800">
                        Sumber Barang Masuk (Terpisah dari Dropdown OUT) *
                      </label>
                      <input
                        type="text"
                        value={invInSource}
                        onChange={(e) => setInvInSource(e.target.value)}
                        placeholder="Contoh: Warehouse Pusat / Vendor / PO / Retur Lapangan"
                        className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-semibold text-[#162742] outline-none focus:border-emerald-500"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {[
                          'Warehouse Pusat',
                          'Vendor / Supplier',
                          'Purchase Order (PO)',
                          'Retur Lapangan',
                          'Transfer Antar Field',
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setInvInSource(preset)}
                            className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold transition ${
                              invInSource === preset
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {movementType === 'OUT' && (
                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-slate-700">
                          Tujuan Pemakaian Barang *
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowQuickAddDest(!showQuickAddDest)}
                            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#1554B5] hover:underline"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Tambah</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowManageDestModal(true)}
                            className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-600 hover:underline"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit List</span>
                          </button>
                        </div>
                      </div>

                      <select
                        value={invDestination}
                        onChange={(e) => setInvDestination(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#162742]"
                      >
                        {inventoryDestinations.map((d) => (
                          <option key={d.id} value={d.name}>
                            {d.name}
                          </option>
                        ))}
                        {invDestination &&
                          !inventoryDestinations.some((d) => d.name === invDestination) && (
                            <option value={invDestination}>{invDestination}</option>
                          )}
                      </select>

                      {showQuickAddDest && (
                        <div className="mt-2 flex gap-2">
                          <input
                            type="text"
                            value={quickDestName}
                            onChange={(e) => setQuickDestName(e.target.value)}
                            placeholder="Contoh: MP 7120"
                            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#162742]"
                          />
                          <button
                            type="button"
                            onClick={handleQuickAddDestination}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#1554B5] px-3 py-1.5 text-xs font-bold text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Simpan</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#162742]">
                13. Foto Dokumentasi
              </label>
              <PhotoUploaderSection
                title="Foto Dokumentasi Harian (maks 4)"
                photos={photoUris}
                onChange={setPhotoUris}
                onPreview={onPreviewImage}
                onToast={onToast}
              />
            </div>

            {error && (
              <p className="rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-xs font-semibold text-[#E11D48]">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBF2FC] pt-3">
              {isEditMode && canEdit && onDelete ? (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={onDelete}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#E11D48] px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Konfirmasi Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl px-3 py-2 text-xs font-semibold text-[#526684] hover:bg-[#F1F6FD]"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2 text-xs font-bold text-[#E11D48] hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Laporan
                  </button>
                )
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-[#D5E2F4] px-4 py-2.5 text-xs font-bold text-[#526684] hover:bg-[#F1F6FD]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1554B5] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#2573E8] disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isEditMode ? 'Simpan Perubahan' : 'Simpan Daily Report'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      {showQrScanner && (
        <QrScannerModal
          title="Scan QR Code Spare Part / Barang"
          onScanSuccess={handleQrDecoded}
          onClose={() => setShowQrScanner(false)}
        />
      )}

      {showManageDestModal && (
        <InventoryDestinationModal
          destinations={inventoryDestinations}
          canEdit={canEdit}
          onAdd={onAddDestination}
          onUpdate={onUpdateDestination}
          onDelete={onDeleteDestination}
          onClose={() => setShowManageDestModal(false)}
        />
      )}
    </>
  );
}
