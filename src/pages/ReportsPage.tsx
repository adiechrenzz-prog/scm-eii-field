import { useMemo, useState } from 'react';
import { Boxes, Download, FileSpreadsheet, FileText, Filter, RotateCcw } from 'lucide-react';
import {
  computeInventoryStockSummaries,
  EiSortHelpers,
  formatAtUnitPrice,
  formatDailyTimeRange,
  formatRupiah,
  formatTotalCalc,
  sanitizePersonNameOnly,
  sortInventoryFields,
  type BriefingNotice,
  type DailyWorkReport,
  type InventoryField,
  type InventoryItem,
  type InventoryTransaction,
  type ScmJob,
  type WorkOrder,
} from '../models/eiModels';

interface ReportsPageProps {
  workOrders: WorkOrder[];
  scmJobs: ScmJob[];
  dailyWorkReports: DailyWorkReport[];
  briefings: BriefingNotice[];
  inventoryFields: InventoryField[];
  inventoryItems: InventoryItem[];
  inventoryTransactions: InventoryTransaction[];
  restrictedPlacement?: string | null;
  onExportExcel: (filtered?: {
    workOrders: WorkOrder[];
    scmJobs: ScmJob[];
    dailyWorkReports: DailyWorkReport[];
  }) => void;
  onExportPdf: (filtered?: {
    workOrders: WorkOrder[];
    scmJobs: ScmJob[];
    dailyWorkReports: DailyWorkReport[];
  }) => void;
  onExportInventoryExcel: (filteredItems?: InventoryItem[], filteredTxs?: InventoryTransaction[]) => void;
  onExportInventoryPdf: (filteredItems?: InventoryItem[], filteredTxs?: InventoryTransaction[]) => void;
}

export function ReportsPage({
  workOrders,
  scmJobs,
  dailyWorkReports,
  briefings,
  inventoryFields,
  inventoryItems,
  inventoryTransactions,
  restrictedPlacement = null,
  onExportExcel,
  onExportPdf,
  onExportInventoryExcel,
  onExportInventoryPdf,
}: ReportsPageProps) {
  const [filterTech, setFilterTech] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [inventoryFieldFilter, setInventoryFieldFilter] = useState('ALL');
  const effectiveInventoryFieldFilter = restrictedPlacement?.trim() || inventoryFieldFilter;

  const allTechs = useMemo(() => {
    const s = new Set<string>();
    workOrders.forEach((w) => {
      const n = sanitizePersonNameOnly(w.technician);
      if (n) s.add(n);
    });
    dailyWorkReports.forEach((r) => {
      const n = sanitizePersonNameOnly(r.technicianName);
      if (n) s.add(n);
    });
    scmJobs.forEach((j) => {
      const n = sanitizePersonNameOnly(j.picName);
      if (n) s.add(n);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [workOrders, dailyWorkReports, scmJobs]);

  const allDates = useMemo(() => {
    const s = new Set<string>();
    workOrders.forEach((w) => w.reportDate && s.add(w.reportDate));
    dailyWorkReports.forEach((r) => r.workDate && s.add(r.workDate));
    scmJobs.forEach((j) => j.jobDate && s.add(j.jobDate));
    return Array.from(s);
  }, [workOrders, dailyWorkReports, scmJobs]);

  const filteredWo = useMemo(
    () =>
      EiSortHelpers.sortWorkOrders(workOrders).filter((w) => {
        const tech = sanitizePersonNameOnly(w.technician);
        if (filterTech && tech.toLowerCase() !== filterTech.toLowerCase()) return false;
        if (filterDate && w.reportDate !== filterDate) return false;
        if (filterStatus && w.status !== filterStatus) return false;
        return true;
      }),
    [workOrders, filterTech, filterDate, filterStatus]
  );

  const filteredDwr = useMemo(
    () =>
      EiSortHelpers.sortDailyWorkReports(dailyWorkReports).filter((r) => {
        const tech = sanitizePersonNameOnly(r.technicianName);
        if (filterTech && tech.toLowerCase() !== filterTech.toLowerCase()) return false;
        if (filterDate && r.workDate !== filterDate) return false;
        if (filterStatus) {
          if (filterStatus === 'In Progress' && r.status !== 'Proses') return false;
          else if (filterStatus === 'Done' && r.status !== 'Selesai') return false;
          else if (filterStatus === 'Open' && r.status !== 'Open') return false;
        }
        return true;
      }),
    [dailyWorkReports, filterTech, filterDate, filterStatus]
  );

  const filteredScm = useMemo(
    () =>
      EiSortHelpers.sortScmJobs(scmJobs).filter((j) => {
        const pic = sanitizePersonNameOnly(j.picName);
        if (filterTech && pic.toLowerCase() !== filterTech.toLowerCase()) return false;
        if (filterDate && j.jobDate !== filterDate) return false;
        if (filterStatus) {
          if (filterStatus === 'In Progress' && j.status !== 'Proses') return false;
          else if (filterStatus === 'Done' && j.status !== 'Selesai') return false;
          else if (filterStatus === 'Open' && j.status !== 'Open') return false;
        }
        return true;
      }),
    [scmJobs, filterTech, filterDate, filterStatus]
  );

  const sortedInvFields = useMemo(() => sortInventoryFields(inventoryFields), [inventoryFields]);

  const filteredInvItems = useMemo(() => {
    if (effectiveInventoryFieldFilter === 'ALL') return inventoryItems;
    return inventoryItems.filter(
      (it) => it.fieldName.toLowerCase() === effectiveInventoryFieldFilter.toLowerCase()
    );
  }, [inventoryItems, effectiveInventoryFieldFilter]);

  const filteredInvTxs = useMemo(() => {
    if (effectiveInventoryFieldFilter === 'ALL') return inventoryTransactions;
    return inventoryTransactions.filter(
      (tx) => tx.fieldName.toLowerCase() === effectiveInventoryFieldFilter.toLowerCase()
    );
  }, [inventoryTransactions, effectiveInventoryFieldFilter]);

  const inventorySummaries = useMemo(
    () => computeInventoryStockSummaries(filteredInvItems, filteredInvTxs),
    [filteredInvItems, filteredInvTxs]
  );

  const totalInventorySisaValue = useMemo(
    () => inventorySummaries.reduce((acc, row) => acc + row.sisaTotalValue, 0),
    [inventorySummaries]
  );

  const hasFilter = Boolean(filterTech || filterDate || filterStatus);

  return (
    <div className="space-y-5 pb-8">
      {/* Banner */}
      <div className="rounded-b-[24px] bg-gradient-to-r from-[#1554B5] via-[#2573E8] to-[#0E9F8B] px-5 py-5 text-white shadow-md sm:rounded-[24px]">
        <h2 className="text-xl font-extrabold">Export Laporan Departemen &amp; Inventory</h2>
        <p className="text-xs text-[#DBEAFE]">
          Rekap {filteredWo.length} EII, {filteredScm.length} SCM, {filteredDwr.length} Harian,{' '}
          {briefings.length} Briefing &amp; {inventorySummaries.length} Item Inventory
        </p>
      </div>

      {/* Export Cards: Laporan Aktivitas (Excel + PDF) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Excel Card */}
        <div className="rounded-[20px] border border-[#A7F3D0] bg-[#ECFDF5] p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#059669] text-white">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#162742]">Laporan Aktivitas Excel (.xlsx)</h3>
              <p className="mt-0.5 text-xs text-[#526684]">
                4 Sheet lengkap: EII Work, SCM &amp; Logistik, Daily Work Report, serta Info &amp; Briefing.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onExportExcel({
                workOrders: filteredWo,
                scmJobs: filteredScm,
                dailyWorkReports: filteredDwr,
              })
            }
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Download className="h-4 w-4" />
            Download Laporan .xlsx {hasFilter ? '(Sesuai Filter)' : '(Semua Data)'}
          </button>
        </div>

        {/* PDF Card */}
        <div className="rounded-[20px] border border-[#DDD6FE] bg-[#F5F3FF] p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#7C3AED] text-white">
              <FileText className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#162742]">Laporan Aktivitas PDF (.pdf)</h3>
              <p className="mt-0.5 text-xs text-[#526684]">
                Rekap EII, SCM &amp; Logistik, Daily Work Report (Hasil), serta Info &amp; Briefing Team.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onExportPdf({
                workOrders: filteredWo,
                scmJobs: filteredScm,
                dailyWorkReports: filteredDwr,
              })
            }
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-violet-700"
          >
            <Download className="h-4 w-4" />
            Download Laporan .pdf {hasFilter ? '(Sesuai Filter)' : '(Semua Data)'}
          </button>
        </div>
      </div>

      {/* Export Inventory Section (PDF & Excel) */}
      <div className="rounded-[20px] border border-[#BFD5F8] bg-gradient-to-r from-[#EEF5FF] via-white to-[#ECFDF5] p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[#0F2C59] text-white">
              <Boxes className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#162742]">Export Inventory (Stock, In, Out &amp; Sisa Stock)</h3>
              <p className="mt-0.5 text-xs text-[#526684]">
                Terorganisir rapi per Field ({sortedInvFields.map((f) => f.name).join(', ') || 'Semua Field'}), rumus Stock + In - Out = Sisa Stock, plus Total Harga Keseluruhan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {restrictedPlacement ? (
              <span className="rounded-xl border border-[#BFD5F8] bg-white px-3 py-2 text-xs font-bold text-[#1554B5]">
                Field: {restrictedPlacement}
              </span>
            ) : (
              <select
                value={effectiveInventoryFieldFilter}
                onChange={(e) => setInventoryFieldFilter(e.target.value)}
                className="rounded-xl border border-[#D5E2F4] bg-white px-3 py-2 text-xs font-bold text-[#162742]"
              >
                <option value="ALL">Semua Field ({inventoryItems.length} item)</option>
                {sortedInvFields.map((f) => (
                  <option key={f.id} value={f.name}>
                    Field: {f.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onExportInventoryExcel(filteredInvItems, filteredInvTxs)}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#059669] px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Inventory Excel (.xlsx){' '}
            {effectiveInventoryFieldFilter === 'ALL' ? '(Semua Field)' : `(${effectiveInventoryFieldFilter})`}
          </button>
          <button
            type="button"
            onClick={() => onExportInventoryPdf(filteredInvItems, filteredInvTxs)}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-3 text-xs font-bold text-white shadow-sm transition hover:bg-violet-700"
          >
            <FileText className="h-4 w-4" />
            Export Inventory PDF (.pdf){' '}
            {effectiveInventoryFieldFilter === 'ALL' ? '(Semua Field)' : `(${effectiveInventoryFieldFilter})`}
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-[#D5E2F4] bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#162742]">
            <Filter className="h-4 w-4 text-[#1554B5]" />
            Filter Rekap Laporan Aktivitas
          </div>
          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                setFilterTech('');
                setFilterDate('');
                setFilterStatus('');
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#1554B5] hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            value={filterTech}
            onChange={(e) => setFilterTech(e.target.value)}
            className="rounded-xl border border-[#D5E2F4] bg-[#F1F6FD]/60 px-3 py-2 text-xs font-semibold text-[#162742]"
          >
            <option value="">Semua Teknisi / PIC</option>
            {allTechs.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="rounded-xl border border-[#D5E2F4] bg-[#F1F6FD]/60 px-3 py-2 text-xs font-semibold text-[#162742]"
          >
            <option value="">Semua Tanggal</option>
            {allDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-xl border border-[#D5E2F4] bg-[#F1F6FD]/60 px-3 py-2 text-xs font-semibold text-[#162742]"
          >
            <option value="">Semua Status</option>
            <option value="Open">Open</option>
            <option value="In Progress">In Progress / Proses</option>
            <option value="Done">Done / Selesai</option>
          </select>
        </div>
      </div>

      {/* Preview Table 1: EII Work */}
      <div className="rounded-2xl border border-[#D5E2F4] bg-white p-4 shadow-xs">
        <h4 className="mb-2.5 text-sm font-extrabold text-[#162742]">
          1. Rekap EII Work ({filteredWo.length})
        </h4>
        <div className="overflow-x-auto rounded-xl border border-[#D5E2F4]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#1554B5] text-white">
              <tr>
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Kategori</th>
                <th className="px-3 py-2">Equipment / Tag</th>
                <th className="px-3 py-2">PIC</th>
                <th className="px-3 py-2">Tanggal</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF2FC]">
              {filteredWo.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-[#7D90AC]">
                    Tidak ada data EII Work pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredWo.map((w) => (
                  <tr key={w.id || w.woCode} className="hover:bg-[#F1F6FD]/60">
                    <td className="px-3 py-2 font-mono font-bold text-[#1554B5]">{w.woCode}</td>
                    <td className="px-3 py-2">{w.category}</td>
                    <td className="px-3 py-2 font-semibold">{w.equipmentTag}</td>
                    <td className="px-3 py-2">{sanitizePersonNameOnly(w.technician)}</td>
                    <td className="px-3 py-2 font-mono">{w.reportDate}</td>
                    <td className="px-3 py-2 font-bold">{w.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview Table 2: Daily Work Report */}
      <div className="rounded-2xl border border-[#D5E2F4] bg-white p-4 shadow-xs">
        <h4 className="mb-2.5 text-sm font-extrabold text-[#162742]">
          2. Rekap Daily Work Report ({filteredDwr.length})
        </h4>
        <div className="overflow-x-auto rounded-xl border border-[#D5E2F4]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#059669] text-white">
              <tr>
                <th className="px-3 py-2">Waktu &amp; Tgl</th>
                <th className="px-3 py-2">Teknisi</th>
                <th className="px-3 py-2">Equipment &amp; Lokasi</th>
                <th className="px-3 py-2">Aktivitas</th>
                <th className="px-3 py-2">Hasil</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF2FC]">
              {filteredDwr.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-[#7D90AC]">
                    Tidak ada Daily Work Report pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredDwr.map((r) => (
                  <tr key={r.id || r.reportCode} className="hover:bg-[#ECFDF5]/40">
                    <td className="whitespace-nowrap px-3 py-2 font-mono">
                      {formatDailyTimeRange(r)} • {r.workDate}
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      {sanitizePersonNameOnly(r.technicianName)}
                    </td>
                    <td className="px-3 py-2">
                      {r.equipmentName} ({r.workLocation})
                    </td>
                    <td className="px-3 py-2">{r.activityDescription}</td>
                    <td className="px-3 py-2">{r.workResult || '-'}</td>
                    <td className="px-3 py-2 font-bold">{r.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview Table 3: SCM & Logistics */}
      <div className="rounded-2xl border border-[#D5E2F4] bg-white p-4 shadow-xs">
        <h4 className="mb-2.5 text-sm font-extrabold text-[#162742]">
          3. Rekap SCM &amp; Logistik ({filteredScm.length})
        </h4>
        <div className="overflow-x-auto rounded-xl border border-[#D5E2F4]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0E9F8B] text-white">
              <tr>
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Kategori</th>
                <th className="px-3 py-2">Judul &amp; Ref</th>
                <th className="px-3 py-2">PIC</th>
                <th className="px-3 py-2">Vendor / Tujuan</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF2FC]">
              {filteredScm.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-[#7D90AC]">
                    Tidak ada aktivitas SCM pada filter ini.
                  </td>
                </tr>
              ) : (
                filteredScm.map((s) => (
                  <tr key={s.id || s.jobCode} className="hover:bg-[#E6FAF6]/40">
                    <td className="px-3 py-2 font-mono font-bold text-[#0E9F8B]">{s.jobCode}</td>
                    <td className="px-3 py-2">{s.category}</td>
                    <td className="px-3 py-2 font-semibold">
                      {s.title}
                      {s.referenceNumber ? ` (${s.referenceNumber})` : ''}
                    </td>
                    <td className="px-3 py-2">{sanitizePersonNameOnly(s.picName)}</td>
                    <td className="px-3 py-2">{s.destinationOrVendor || '-'}</td>
                    <td className="px-3 py-2 font-bold">{s.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview Table 4: Inventory Sisa Stock */}
      <div className="rounded-2xl border border-[#D5E2F4] bg-white p-4 shadow-xs">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-extrabold text-[#162742]">
            4. Rekap Inventory Sisa Stock ({inventorySummaries.length} item)
          </h4>
          <span className="rounded-xl bg-[#ECFDF5] px-3 py-1 text-xs font-extrabold text-emerald-700">
            Total Harga Keseluruhan: {formatRupiah(totalInventorySisaValue)}
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[#D5E2F4]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0F2C59] text-white">
              <tr>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Nomor Barang</th>
                <th className="px-3 py-2">Nama Barang</th>
                <th className="px-3 py-2 text-right">Jumlah (Sisa)</th>
                <th className="px-3 py-2 text-right">Harga Satuan</th>
                <th className="px-3 py-2 text-right">Total Harga</th>
                <th className="px-3 py-2 text-right">Stock</th>
                <th className="px-3 py-2 text-right">In</th>
                <th className="px-3 py-2 text-right">Out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF2FC]">
              {inventorySummaries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-3 py-4 text-center text-[#7D90AC]">
                    Belum ada data Inventory pada filter Field ini.
                  </td>
                </tr>
              ) : (
                inventorySummaries.map((row) => {
                  const unitLabel = row.item.unit || 'ea';
                  return (
                    <tr key={row.item.id} className="hover:bg-[#F1F6FD]/60">
                      <td className="px-3 py-2 font-bold text-[#1554B5]">{row.fieldName}</td>
                      <td className="px-3 py-2 font-mono font-bold text-[#162742]">{row.itemNumber}</td>
                      <td className="px-3 py-2 font-semibold">{row.itemName}</td>
                      <td className="px-3 py-2 text-right font-extrabold text-[#1554B5]">
                        {row.sisaStock} {unitLabel}
                      </td>
                      <td className="px-3 py-2 text-right">{formatAtUnitPrice(row.unitPrice)}</td>
                      <td className="px-3 py-2 text-right font-extrabold text-emerald-700">
                        Total: {formatTotalCalc(row.sisaStock, row.unitPrice, row.sisaTotalValue)}
                      </td>
                      <td className="px-3 py-2 text-right">{row.stockAwal}</td>
                      <td className="px-3 py-2 text-right text-emerald-700">+{row.totalIn}</td>
                      <td className="px-3 py-2 text-right text-amber-700">-{row.totalOut}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
