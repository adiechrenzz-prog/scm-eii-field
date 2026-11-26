import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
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
  formatIndonesianDate,
  sortInventoryCatalog,
  sortInventoryDestinations,
  sortInventoryFields,
  sortInventoryItems,
  sortInventoryTransactions,
  type InventoryCatalogItem,
  type InventoryDestination,
  type InventoryField,
  type InventoryItem,
  type InventoryTransaction,
} from '../models/eiModels';

function requireUserId(expectedUserId: string): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna harus masuk dengan Google terlebih dahulu.');
  if (uid !== expectedUserId) throw new Error('Sesi akun berubah; operasi dibatalkan.');
  return uid;
}

const fieldsColRef = () =>
  collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'inventory_fields');
const catalogColRef = () =>
  collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'inventory_catalog');
const itemsColRef = () =>
  collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'inventory_items');
const txColRef = () =>
  collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'inventory_transactions');
const destColRef = () =>
  collection(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'inventory_destinations');

export interface ImportBatchProgress {
  phase: 'PREPARING' | 'CATALOG' | 'FIELD_STOCK' | 'TRANSACTIONS' | 'DONE';
  message: string;
  percent: number;
  processed: number;
  total: number;
}

export function subscribeInventoryFields(
  onData: (items: InventoryField[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(fieldsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: InventoryField[] = snapshot.docs.map((d) => {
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
      onData(sortInventoryFields(rows));
    },
    (error) => {
      console.error('inventory_fields snapshot error:', error);
      onError(error);
    }
  );
}

export function subscribeInventoryCatalog(
  onData: (items: InventoryCatalogItem[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(catalogColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: InventoryCatalogItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const itemNumber = typeof data.itemNumber === 'string' ? data.itemNumber : '';
        return {
          id: d.id,
          workspaceId:
            typeof data.workspaceId === 'string'
              ? data.workspaceId
              : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          itemNumber,
          itemName: typeof data.itemName === 'string' ? data.itemName : '',
          unit: typeof data.unit === 'string' && data.unit.trim() ? data.unit : 'ea',
          unitPrice: typeof data.unitPrice === 'number' ? Math.max(0, data.unitPrice) : 0,
          qrCode: typeof data.qrCode === 'string' && data.qrCode.trim() ? data.qrCode : itemNumber,
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(sortInventoryCatalog(rows));
    },
    (error) => {
      console.error('inventory_catalog snapshot error:', error);
      onError(error);
    }
  );
}

export function subscribeInventoryItems(
  onData: (items: InventoryItem[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: InventoryItem[] = snapshot.docs.map((d) => {
        const data = d.data();
        const initialStock = typeof data.initialStock === 'number' ? data.initialStock : 0;
        const unitPrice = typeof data.unitPrice === 'number' ? data.unitPrice : 0;
        const fieldName =
          typeof data.fieldLocation === 'string' && data.fieldLocation.trim()
            ? data.fieldLocation
            : typeof data.fieldName === 'string'
              ? data.fieldName
              : '';
        return {
          id: d.id,
          workspaceId:
            typeof data.workspaceId === 'string'
              ? data.workspaceId
              : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          catalogItemId: typeof data.catalogItemId === 'string' ? data.catalogItemId : undefined,
          fieldId: typeof data.fieldId === 'string' ? data.fieldId : '',
          fieldName,
          fieldLocation: fieldName,
          itemNumber: typeof data.itemNumber === 'string' ? data.itemNumber : '',
          itemName: typeof data.itemName === 'string' ? data.itemName : '',
          initialStock,
          currentStock:
            typeof data.currentStock === 'number' ? data.currentStock : initialStock,
          unitPrice,
          totalPrice:
            typeof data.totalPrice === 'number' ? data.totalPrice : initialStock * unitPrice,
          qrCode: typeof data.qrCode === 'string' ? data.qrCode : '',
          unit: typeof data.unit === 'string' ? data.unit : 'ea',
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(sortInventoryItems(rows));
    },
    (error) => {
      console.error('inventory_items snapshot error:', error);
      onError(error);
    }
  );
}

export function subscribeInventoryTransactions(
  onData: (items: InventoryTransaction[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(txColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: InventoryTransaction[] = snapshot.docs.map((d) => {
        const data = d.data();
        const quantity = typeof data.quantity === 'number' ? data.quantity : 0;
        const unitPrice = typeof data.unitPrice === 'number' ? data.unitPrice : 0;
        return {
          id: d.id,
          workspaceId:
            typeof data.workspaceId === 'string'
              ? data.workspaceId
              : EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: typeof data.userId === 'string' ? data.userId : '',
          txType: data.txType === 'IN' ? 'IN' : 'OUT',
          fieldId: typeof data.fieldId === 'string' ? data.fieldId : '',
          fieldName: typeof data.fieldName === 'string' ? data.fieldName : '',
          itemId: typeof data.itemId === 'string' ? data.itemId : '',
          itemNumber: typeof data.itemNumber === 'string' ? data.itemNumber : '',
          itemName: typeof data.itemName === 'string' ? data.itemName : '',
          quantity,
          unitPrice,
          totalPrice: typeof data.totalPrice === 'number' ? data.totalPrice : quantity * unitPrice,
          destination: typeof data.destination === 'string' ? data.destination : '',
          picName: typeof data.picName === 'string' ? data.picName : '',
          txDate: typeof data.txDate === 'string' ? data.txDate : '',
          dailyReportCode: typeof data.dailyReportCode === 'string' ? data.dailyReportCode : '',
          notes: typeof data.notes === 'string' ? data.notes : '',
          createdAt: data.createdAt ?? null,
          updatedAt: data.updatedAt ?? null,
        };
      });
      onData(sortInventoryTransactions(rows));
    },
    (error) => {
      console.error('inventory_transactions snapshot error:', error);
      onError(error);
    }
  );
}

export function subscribeInventoryDestinations(
  onData: (items: InventoryDestination[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(destColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: InventoryDestination[] = snapshot.docs.map((d) => {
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
      onData(sortInventoryDestinations(rows));
    },
    (error) => {
      console.error('inventory_destinations snapshot error:', error);
      onError(error);
    }
  );
}

export async function ensureInventoryDefaultsSeeded(userId: string): Promise<void> {
  const uid = requireUserId(userId);
  try {
    const [fieldsSnap, destSnap] = await Promise.all([
      getDocs(
        query(fieldsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID), limit(1))
      ),
      getDocs(
        query(destColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID), limit(1))
      ),
    ]);

    if (fieldsSnap.empty || destSnap.empty) {
      const batch = writeBatch(db);
      const now = serverTimestamp();

      if (fieldsSnap.empty) {
        EiSeedDefaults.defaultInventoryFields.forEach((f, idx) => {
          batch.set(doc(fieldsColRef(), `field_seed_${idx + 1}`), {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            name: f.name,
            description: f.description,
            sortOrder: idx,
            createdAt: now,
            updatedAt: now,
          });
        });
      }

      if (destSnap.empty) {
        EiSeedDefaults.defaultInventoryDestinations.forEach((d, idx) => {
          batch.set(doc(destColRef(), `dest_seed_${idx + 1}`), {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            name: d.name,
            description: d.description,
            sortOrder: idx,
            createdAt: now,
            updatedAt: now,
          });
        });
      }

      await batch.commit();
    }
  } catch (error) {
    console.warn('Inventory default seed skipped or failed:', error);
  }
}

async function commitChunkedOperations(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  options?: {
    chunkSize?: number;
    onChunkCommitted?: (completed: number, total: number, batchIdx: number, totalBatches: number) => void;
  }
): Promise<void> {
  if (ops.length === 0) return;
  const CHUNK_SIZE = options?.chunkSize ?? 200;
  const totalBatches = Math.ceil(ops.length / CHUNK_SIZE);
  let batchIdx = 0;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    batchIdx += 1;
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK_SIZE);
    slice.forEach((apply) => apply(batch));
    await batch.commit();
    options?.onChunkCommitted?.(Math.min(i + slice.length, ops.length), ops.length, batchIdx, totalBatches);
  }
}

async function syncFieldItemCurrentStock(itemId: string): Promise<void> {
  if (!itemId) return;
  try {
    const [itemSnap, txSnap] = await Promise.all([
      getDoc(doc(itemsColRef(), itemId)),
      getDocs(query(txColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
    ]);
    if (!itemSnap.exists()) return;
    const itemData = itemSnap.data();
    const initialStock = Math.max(0, Number(itemData.initialStock) || 0);
    let totalIn = 0;
    let totalOut = 0;
    txSnap.docs.forEach((d) => {
      const t = d.data();
      if (t.itemId !== itemId) return;
      const qty = Math.max(0, Number(t.quantity) || 0);
      if (t.txType === 'IN') totalIn += qty;
      else if (t.txType === 'OUT') totalOut += qty;
    });
    await updateDoc(itemSnap.ref, {
      currentStock: initialStock + totalIn - totalOut,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('syncFieldItemCurrentStock skipped:', err);
  }
}

/* ==================== KATALOG MASTER BARANG (DEDUPLICATED) ==================== */

export async function addCatalogItem(
  userId: string,
  params: {
    itemNumber: string;
    itemName: string;
    unit?: string;
    unitPrice: number;
    qrCode?: string;
  }
): Promise<InventoryCatalogItem> {
  const uid = requireUserId(userId);
  const cleanItemNumber = params.itemNumber.trim().slice(0, 80);
  const cleanItemName = params.itemName.trim().slice(0, 140);
  const cleanUnit = (params.unit || 'ea').trim().slice(0, 30) || 'ea';
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const cleanQr = (params.qrCode || cleanItemNumber).trim().slice(0, 200);

  if (!cleanItemNumber) throw new Error('Nomor Barang wajib diisi.');
  if (!cleanItemName) throw new Error('Nama Barang wajib diisi.');

  try {
    const existingSnap = await getDocs(
      query(catalogColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))
    );
    const duplicate = existingSnap.docs.find((d) => {
      const num = typeof d.data().itemNumber === 'string' ? d.data().itemNumber.trim().toLowerCase() : '';
      return num === cleanItemNumber.toLowerCase();
    });
    if (duplicate) {
      throw new Error(`Nomor Barang "${cleanItemNumber}" sudah terdaftar di Katalog Master.`);
    }

    const docRef = doc(catalogColRef());
    await setDoc(docRef, {
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      itemNumber: cleanItemNumber,
      itemName: cleanItemName,
      unit: cleanUnit,
      unitPrice,
      qrCode: cleanQr,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Automatically align lightweight field stock relations across existing fields (initialStock: 0)
    const [fieldsSnap, itemsSnap] = await Promise.all([
      getDocs(query(fieldsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
    ]);

    const existingFieldNums = new Set<string>();
    itemsSnap.docs.forEach((d) => {
      const data = d.data();
      const fn = (typeof data.fieldLocation === 'string' && data.fieldLocation.trim()
        ? data.fieldLocation
        : typeof data.fieldName === 'string'
          ? data.fieldName
          : ''
      )
        .trim()
        .toLowerCase();
      const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim().toLowerCase() : '';
      if (fn && num) existingFieldNums.add(`${fn}::${num}`);
    });

    const now = serverTimestamp();
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    fieldsSnap.docs.forEach((fDoc) => {
      const fName = typeof fDoc.data().name === 'string' ? fDoc.data().name.trim() : '';
      if (!fName) return;
      const key = `${fName.toLowerCase()}::${cleanItemNumber.toLowerCase()}`;
      if (existingFieldNums.has(key)) return;
      existingFieldNums.add(key);
      const itemRef = doc(itemsColRef());
      ops.push((batch) => {
        batch.set(itemRef, {
          workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: uid,
          catalogItemId: docRef.id,
          fieldId: fDoc.id,
          fieldName: fName.slice(0, 100),
          fieldLocation: fName.slice(0, 100),
          itemNumber: cleanItemNumber,
          initialStock: 0,
          currentStock: 0,
          createdAt: now,
          updatedAt: now,
        });
      });
    });
    await commitChunkedOperations(ops);

    return {
      id: docRef.id,
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      itemNumber: cleanItemNumber,
      itemName: cleanItemName,
      unit: cleanUnit,
      unitPrice,
      qrCode: cleanQr,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('sudah terdaftar')) throw error;
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/inventory_catalog`
    );
  }
}

export async function updateCatalogItem(
  userId: string,
  existingCatalog: InventoryCatalogItem,
  params: {
    itemNumber: string;
    itemName: string;
    unit?: string;
    unitPrice: number;
    qrCode?: string;
  }
): Promise<InventoryCatalogItem> {
  const uid = requireUserId(userId);
  const cleanItemNumber = params.itemNumber.trim().slice(0, 80);
  const cleanItemName = params.itemName.trim().slice(0, 140);
  const cleanUnit = (params.unit || existingCatalog.unit || 'ea').trim().slice(0, 30) || 'ea';
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const cleanQr = (params.qrCode ?? existingCatalog.qrCode ?? cleanItemNumber).trim().slice(0, 200);

  if (!cleanItemNumber) throw new Error('Nomor Barang wajib diisi.');
  if (!cleanItemName) throw new Error('Nama Barang wajib diisi.');

  const isLegacyVirtual = !existingCatalog.id || existingCatalog.id.startsWith('legacy_cat_');

  try {
    let resolvedCatalogId = existingCatalog.id;
    if (isLegacyVirtual) {
      const newCatRef = doc(catalogColRef());
      resolvedCatalogId = newCatRef.id;
      await setDoc(newCatRef, {
        workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
        userId: uid,
        itemNumber: cleanItemNumber,
        itemName: cleanItemName,
        unit: cleanUnit,
        unitPrice,
        qrCode: cleanQr,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const catRef = doc(catalogColRef(), existingCatalog.id);
      await updateDoc(catRef, {
        itemNumber: cleanItemNumber,
        itemName: cleanItemName,
        unit: cleanUnit,
        unitPrice,
        qrCode: cleanQr,
        updatedAt: serverTimestamp(),
      });
    }

    // If itemNumber changed (or legacy migration), link matching per-field stock docs by catalogItemId/itemNumber
    if (isLegacyVirtual || existingCatalog.itemNumber.trim() !== cleanItemNumber) {
      const itemsSnap = await getDocs(
        query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))
      );
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const oldLower = existingCatalog.itemNumber.trim().toLowerCase();
      itemsSnap.docs.forEach((d) => {
        const data = d.data();
        const matchesId = data.catalogItemId === existingCatalog.id;
        const matchesNum =
          typeof data.itemNumber === 'string' && data.itemNumber.trim().toLowerCase() === oldLower;
        if (matchesId || matchesNum) {
          ops.push((batch) => {
            batch.update(d.ref, {
              catalogItemId: resolvedCatalogId,
              itemNumber: cleanItemNumber,
              updatedAt: serverTimestamp(),
            });
          });
        }
      });
      await commitChunkedOperations(ops);
    }

    return {
      ...existingCatalog,
      id: resolvedCatalogId,
      itemNumber: cleanItemNumber,
      itemName: cleanItemName,
      unit: cleanUnit,
      unitPrice,
      qrCode: cleanQr,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/inventory_catalog`
    );
  }
}

export async function deleteCatalogItem(userId: string, catalogId: string): Promise<void> {
  requireUserId(userId);
  if (!catalogId || catalogId.startsWith('legacy_cat_')) {
    throw new Error('Item katalog virtual tidak dapat dihapus langsung; hapus dari daftar Stock Field.');
  }
  const docRef = doc(catalogColRef(), catalogId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}

/* ==================== INVENTORY FIELDS ==================== */

export async function addInventoryField(
  userId: string,
  params: { name: string; description?: string; sortOrder?: number }
): Promise<InventoryField> {
  const uid = requireUserId(userId);
  const cleanName = params.name.trim().slice(0, 100);
  const cleanDesc = (params.description || '').trim().slice(0, 300);
  if (!cleanName) throw new Error('Nama Field wajib diisi.');

  const docRef = doc(fieldsColRef());
  const sortOrder = Math.max(0, Math.min(1000, Math.round(params.sortOrder ?? 10)));
  try {
    await setDoc(docRef, {
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      name: cleanName,
      description: cleanDesc,
      sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Populate lightweight relational stock rows (initialStock: 0) from Master Catalog (+ any legacy items)
    const [catalogSnap, existingItemsSnap] = await Promise.all([
      getDocs(query(catalogColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
    ]);

    const uniqueMaster = new Map<string, { catalogItemId?: string; itemNumber: string }>();
    catalogSnap.docs.forEach((d) => {
      const data = d.data();
      const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim() : '';
      if (!num) return;
      uniqueMaster.set(num.toLowerCase(), {
        catalogItemId: d.id,
        itemNumber: num.slice(0, 80),
      });
    });
    existingItemsSnap.docs.forEach((d) => {
      const data = d.data();
      const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim() : '';
      if (!num) return;
      const key = num.toLowerCase();
      if (!uniqueMaster.has(key)) {
        uniqueMaster.set(key, {
          catalogItemId:
            typeof data.catalogItemId === 'string' && data.catalogItemId.trim()
              ? data.catalogItemId.trim()
              : undefined,
          itemNumber: num.slice(0, 80),
        });
      }
    });

    if (uniqueMaster.size > 0) {
      const now = serverTimestamp();
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      uniqueMaster.forEach((master) => {
        const newItemRef = doc(itemsColRef());
        const payload: Record<string, unknown> = {
          workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: uid,
          fieldId: docRef.id,
          fieldName: cleanName,
          fieldLocation: cleanName,
          itemNumber: master.itemNumber,
          initialStock: 0,
          currentStock: 0,
          createdAt: now,
          updatedAt: now,
        };
        if (master.catalogItemId) {
          payload.catalogItemId = master.catalogItemId;
        }
        ops.push((batch) => {
          batch.set(newItemRef, payload);
        });
      });
      await commitChunkedOperations(ops);
    }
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

export async function updateInventoryField(
  userId: string,
  existingField: InventoryField,
  params: { name: string; description?: string }
): Promise<void> {
  requireUserId(userId);
  if (!existingField.id) throw new Error('ID Field tidak valid.');
  const cleanName = params.name.trim().slice(0, 100);
  const cleanDesc = (params.description || '').trim().slice(0, 300);
  if (!cleanName) throw new Error('Nama Field wajib diisi.');

  const docRef = doc(fieldsColRef(), existingField.id);
  try {
    await updateDoc(docRef, {
      name: cleanName,
      description: cleanDesc,
      sortOrder: existingField.sortOrder ?? 0,
      updatedAt: serverTimestamp(),
    });

    if (existingField.name.trim() !== cleanName) {
      const itemsSnap = await getDocs(
        query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))
      );
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      itemsSnap.docs.forEach((d) => {
        const data = d.data();
        if (
          data.fieldId === existingField.id ||
          data.fieldName === existingField.name ||
          data.fieldLocation === existingField.name
        ) {
          ops.push((batch) => {
            batch.update(d.ref, {
              fieldId: existingField.id,
              fieldName: cleanName,
              fieldLocation: cleanName,
              updatedAt: serverTimestamp(),
            });
          });
        }
      });
      await commitChunkedOperations(ops);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function deleteInventoryField(userId: string, fieldId: string): Promise<void> {
  requireUserId(userId);
  if (!fieldId) throw new Error('ID Field tidak valid.');
  const docRef = doc(fieldsColRef(), fieldId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}

/* ==================== INVENTORY DESTINATIONS ==================== */

export async function addInventoryDestination(
  userId: string,
  params: { name: string; description?: string; sortOrder?: number }
): Promise<InventoryDestination> {
  const uid = requireUserId(userId);
  const cleanName = params.name.trim().slice(0, 120);
  const cleanDesc = (params.description || '').trim().slice(0, 300);
  if (!cleanName) throw new Error('Nama Tujuan Pemakaian wajib diisi.');

  const docRef = doc(destColRef());
  const sortOrder = Math.max(0, Math.min(1000, Math.round(params.sortOrder ?? 10)));
  try {
    await setDoc(docRef, {
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      name: cleanName,
      description: cleanDesc,
      sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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

export async function updateInventoryDestination(
  userId: string,
  existingDest: InventoryDestination,
  params: { name: string; description?: string }
): Promise<void> {
  requireUserId(userId);
  if (!existingDest.id) throw new Error('ID Tujuan tidak valid.');
  const cleanName = params.name.trim().slice(0, 120);
  const cleanDesc = (params.description || '').trim().slice(0, 300);
  if (!cleanName) throw new Error('Nama Tujuan Pemakaian wajib diisi.');

  const docRef = doc(destColRef(), existingDest.id);
  try {
    await updateDoc(docRef, {
      name: cleanName,
      description: cleanDesc,
      sortOrder: existingDest.sortOrder ?? 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function deleteInventoryDestination(userId: string, destId: string): Promise<void> {
  requireUserId(userId);
  if (!destId) throw new Error('ID Tujuan tidak valid.');
  const docRef = doc(destColRef(), destId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}

/* ==================== STOK PER FIELD (LIGHTWEIGHT RELATIONAL) ==================== */

export async function addInventoryItem(
  userId: string,
  params: {
    fieldId: string;
    fieldName: string;
    itemNumber: string;
    itemName: string;
    initialStock: number;
    unitPrice: number;
    qrCode?: string;
    unit?: string;
    skipCrossFieldSync?: boolean;
  }
): Promise<InventoryItem> {
  const uid = requireUserId(userId);
  const cleanFieldId = params.fieldId.trim().slice(0, 128) || 'general';
  const cleanFieldName = params.fieldName.trim().slice(0, 100);
  const cleanItemNumber = params.itemNumber.trim().slice(0, 80);
  const cleanItemName = params.itemName.trim().slice(0, 140);
  const initialStock = Math.max(0, Number(params.initialStock) || 0);
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const totalPrice = initialStock * unitPrice;
  const cleanQr = (params.qrCode || cleanItemNumber).trim().slice(0, 200);
  const cleanUnit = (params.unit || 'ea').trim().slice(0, 30) || 'ea';

  if (!cleanFieldName) throw new Error('Field wajib dipilih.');
  if (!cleanItemNumber) throw new Error('Nomor Barang wajib diisi.');
  if (!cleanItemName) throw new Error('Nama Barang wajib diisi.');

  try {
    // 1. Store master catalog entry ONCE in inventory_catalog
    const [catalogSnap, fieldsSnap, itemsSnap] = await Promise.all([
      getDocs(query(catalogColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(fieldsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
    ]);

    const matchedCatDoc = catalogSnap.docs.find((d) => {
      const num = typeof d.data().itemNumber === 'string' ? d.data().itemNumber.trim().toLowerCase() : '';
      return num === cleanItemNumber.toLowerCase();
    });

    let catalogItemId = matchedCatDoc?.id || '';
    if (!catalogItemId) {
      const newCatRef = doc(catalogColRef());
      catalogItemId = newCatRef.id;
      await setDoc(newCatRef, {
        workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
        userId: uid,
        itemNumber: cleanItemNumber,
        itemName: cleanItemName,
        unit: cleanUnit,
        unitPrice,
        qrCode: cleanQr,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 2. Write ONLY lightweight relational stock record in inventory_items (no duplicated text)
    const docRef = doc(itemsColRef());
    await setDoc(docRef, {
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      catalogItemId,
      fieldId: cleanFieldId,
      fieldName: cleanFieldName,
      fieldLocation: cleanFieldName,
      itemNumber: cleanItemNumber,
      initialStock,
      currentStock: initialStock,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Replicate lightweight relational records (initialStock: 0, currentStock: 0) across other Fields
    if (!params.skipCrossFieldSync) {
      const existingKeys = new Set<string>();
      existingKeys.add(`${cleanFieldName.toLowerCase()}::${cleanItemNumber.toLowerCase()}`);
      itemsSnap.docs.forEach((d) => {
        const data = d.data();
        const fn = (typeof data.fieldLocation === 'string' && data.fieldLocation.trim()
          ? data.fieldLocation
          : typeof data.fieldName === 'string'
            ? data.fieldName
            : ''
        )
          .trim()
          .toLowerCase();
        const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim().toLowerCase() : '';
        if (fn && num) existingKeys.add(`${fn}::${num}`);
      });

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const now = serverTimestamp();
      fieldsSnap.docs.forEach((fDoc) => {
        const fData = fDoc.data();
        const otherFieldName = typeof fData.name === 'string' ? fData.name.trim() : '';
        if (!otherFieldName) return;
        const key = `${otherFieldName.toLowerCase()}::${cleanItemNumber.toLowerCase()}`;
        if (existingKeys.has(key)) return;
        existingKeys.add(key);

        const copyRef = doc(itemsColRef());
        ops.push((batch) => {
          batch.set(copyRef, {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            catalogItemId,
            fieldId: fDoc.id,
            fieldName: otherFieldName.slice(0, 100),
            fieldLocation: otherFieldName.slice(0, 100),
            itemNumber: cleanItemNumber,
            initialStock: 0,
            currentStock: 0,
            createdAt: now,
            updatedAt: now,
          });
        });
      });

      await commitChunkedOperations(ops);
    }

    return {
      id: docRef.id,
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      catalogItemId,
      fieldId: cleanFieldId,
      fieldName: cleanFieldName,
      fieldLocation: cleanFieldName,
      itemNumber: cleanItemNumber,
      itemName: cleanItemName,
      initialStock,
      currentStock: initialStock,
      unitPrice,
      totalPrice,
      qrCode: cleanQr,
      unit: cleanUnit,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/inventory_items`
    );
  }
}

export interface ExcelImportStockRow {
  fieldName: string;
  itemNumber: string;
  itemName: string;
  initialStock: number;
  unitPrice: number;
  qrCode?: string;
  unit?: string;
}

export async function importInventoryDatabaseBatch(
  userId: string,
  params: {
    rows: ExcelImportStockRow[];
    syncToAllFields?: boolean;
    onProgress?: (progress: ImportBatchProgress) => void;
  }
): Promise<{ createdCount: number; updatedCount: number; createdFieldsCount: number }> {
  const uid = requireUserId(userId);
  const validRows = params.rows.filter(
    (r) => r.fieldName.trim() && r.itemNumber.trim() && r.itemName.trim()
  );
  if (validRows.length === 0) {
    throw new Error('Tidak ada baris valid (Field, Nomor Barang, Nama Barang) di file Excel.');
  }

  const syncToAllFields = params.syncToAllFields !== false;

  try {
    params.onProgress?.({
      phase: 'PREPARING',
      message: 'Membaca Katalog Master, Field, dan data Stok saat ini...',
      percent: 8,
      processed: 0,
      total: validRows.length,
    });

    const [catalogSnap, fieldsSnap, itemsSnap, txSnap] = await Promise.all([
      getDocs(query(catalogColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(fieldsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(txColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
    ]);

    // Net IN - OUT delta per itemId so currentStock stays accurate when initialStock updates
    const txNetByItemId = new Map<string, number>();
    txSnap.docs.forEach((d) => {
      const t = d.data();
      const id = typeof t.itemId === 'string' ? t.itemId : '';
      const qty = Math.max(0, Number(t.quantity) || 0);
      if (!id || qty <= 0) return;
      const delta = t.txType === 'IN' ? qty : -qty;
      txNetByItemId.set(id, (txNetByItemId.get(id) ?? 0) + delta);
    });

    // 1. Deduplicate unique Master Catalog entries from Excel
    const masterByNumber = new Map<
      string,
      { itemNumber: string; itemName: string; unitPrice: number; qrCode: string; unit: string }
    >();
    for (const row of validRows) {
      const cleanNum = row.itemNumber.trim().slice(0, 80);
      const cleanName = row.itemName.trim().slice(0, 140);
      const unitPrice = Math.max(0, Number(row.unitPrice) || 0);
      const cleanQr = (row.qrCode || cleanNum).trim().slice(0, 200);
      const cleanUnit = (row.unit || 'ea').trim().slice(0, 30) || 'ea';
      masterByNumber.set(cleanNum.toLowerCase(), {
        itemNumber: cleanNum,
        itemName: cleanName,
        unitPrice,
        qrCode: cleanQr,
        unit: cleanUnit,
      });
    }

    // 2. Index existing Catalog & Fields
    const existingCatByNum = new Map<
      string,
      {
        id: string;
        ref: ReturnType<typeof doc>;
        itemName: string;
        unit: string;
        unitPrice: number;
        qrCode: string;
      }
    >();
    catalogSnap.docs.forEach((d) => {
      const data = d.data();
      const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim() : '';
      if (!num) return;
      existingCatByNum.set(num.toLowerCase(), {
        id: d.id,
        ref: d.ref,
        itemName: typeof data.itemName === 'string' ? data.itemName.trim() : '',
        unit: typeof data.unit === 'string' ? data.unit.trim() : 'ea',
        unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : 0,
        qrCode: typeof data.qrCode === 'string' ? data.qrCode.trim() : num,
      });
    });

    const fieldByLowerName = new Map<string, { id: string; name: string; sortOrder: number }>();
    let maxFieldSort = 0;
    fieldsSnap.docs.forEach((d) => {
      const data = d.data();
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      const sortOrder = typeof data.sortOrder === 'number' ? data.sortOrder : 0;
      if (sortOrder > maxFieldSort) maxFieldSort = sortOrder;
      if (name) {
        fieldByLowerName.set(name.toLowerCase(), { id: d.id, name, sortOrder });
      }
    });

    const now = serverTimestamp();
    const stage1Ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let createdFieldsCount = 0;

    // 2a. Ensure Fields exist
    for (const row of validRows) {
      const cleanField = row.fieldName.trim().slice(0, 100);
      const lower = cleanField.toLowerCase();
      if (!fieldByLowerName.has(lower)) {
        const newFieldRef = doc(fieldsColRef());
        maxFieldSort += 1;
        const sortOrder = Math.min(1000, maxFieldSort);
        fieldByLowerName.set(lower, { id: newFieldRef.id, name: cleanField, sortOrder });
        createdFieldsCount += 1;
        stage1Ops.push((batch) => {
          batch.set(newFieldRef, {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            name: cleanField,
            description: 'Dibuat otomatis dari Import Database Excel',
            sortOrder,
            createdAt: now,
            updatedAt: now,
          });
        });
      }
    }

    // 2b. Upsert Master Catalog ONCE per unique itemNumber
    const catalogIdByNum = new Map<string, string>();
    masterByNumber.forEach((master, lowerNum) => {
      const existingCat = existingCatByNum.get(lowerNum);
      if (existingCat) {
        catalogIdByNum.set(lowerNum, existingCat.id);
        const changed =
          existingCat.itemName !== master.itemName ||
          existingCat.unit !== master.unit ||
          existingCat.unitPrice !== master.unitPrice ||
          existingCat.qrCode !== master.qrCode;
        if (changed) {
          stage1Ops.push((batch) => {
            batch.update(existingCat.ref, {
              itemNumber: master.itemNumber,
              itemName: master.itemName,
              unit: master.unit,
              unitPrice: master.unitPrice,
              qrCode: master.qrCode,
              updatedAt: now,
            });
          });
        }
      } else {
        const newCatRef = doc(catalogColRef());
        catalogIdByNum.set(lowerNum, newCatRef.id);
        stage1Ops.push((batch) => {
          batch.set(newCatRef, {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            itemNumber: master.itemNumber,
            itemName: master.itemName,
            unit: master.unit,
            unitPrice: master.unitPrice,
            qrCode: master.qrCode,
            createdAt: now,
            updatedAt: now,
          });
        });
      }
    });

    params.onProgress?.({
      phase: 'CATALOG',
      message: `Memperbarui Katalog Master (${masterByNumber.size} barang unik)...`,
      percent: 18,
      processed: 0,
      total: stage1Ops.length || 1,
    });

    await commitChunkedOperations(stage1Ops, {
      chunkSize: 160,
      onChunkCommitted: (completed, total, batchIdx, totalBatches) => {
        const pct = 18 + Math.round((completed / total) * 27);
        params.onProgress?.({
          phase: 'CATALOG',
          message: `Menyimpan Katalog Master & Field (Batch ${batchIdx}/${totalBatches})...`,
          percent: pct,
          processed: completed,
          total,
        });
      },
    });

    // 3. Index existing per-field stock docs by fieldName::itemNumber
    const existingItemMap = new Map<string, { id: string; ref: ReturnType<typeof doc> }>();
    itemsSnap.docs.forEach((d) => {
      const data = d.data();
      const fn = (typeof data.fieldLocation === 'string' && data.fieldLocation.trim()
        ? data.fieldLocation
        : typeof data.fieldName === 'string'
          ? data.fieldName
          : ''
      )
        .trim()
        .toLowerCase();
      const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim().toLowerCase() : '';
      if (fn && num) {
        existingItemMap.set(`${fn}::${num}`, { id: d.id, ref: d.ref });
      }
    });

    const stage2Ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let createdCount = 0;
    let updatedCount = 0;

    // 3a. Upsert lightweight per-field stock docs from Excel
    for (const row of validRows) {
      const cleanFieldName = row.fieldName.trim().slice(0, 100);
      const fieldObj = fieldByLowerName.get(cleanFieldName.toLowerCase())!;
      const cleanItemNumber = row.itemNumber.trim().slice(0, 80);
      const lowerNum = cleanItemNumber.toLowerCase();
      const catalogItemId = catalogIdByNum.get(lowerNum)!;
      const initialStock = Math.max(0, Number(row.initialStock) || 0);
      const key = `${fieldObj.name.toLowerCase()}::${lowerNum}`;

      const existing = existingItemMap.get(key);
      if (existing) {
        updatedCount += 1;
        const currentStock = initialStock + (txNetByItemId.get(existing.id) ?? 0);
        stage2Ops.push((batch) => {
          batch.update(existing.ref, {
            catalogItemId,
            fieldId: fieldObj.id,
            fieldName: fieldObj.name,
            fieldLocation: fieldObj.name,
            itemNumber: cleanItemNumber,
            initialStock,
            currentStock,
            updatedAt: now,
          });
        });
      } else {
        createdCount += 1;
        const newRef = doc(itemsColRef());
        existingItemMap.set(key, { id: newRef.id, ref: newRef });
        stage2Ops.push((batch) => {
          batch.set(newRef, {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            catalogItemId,
            fieldId: fieldObj.id,
            fieldName: fieldObj.name,
            fieldLocation: fieldObj.name,
            itemNumber: cleanItemNumber,
            initialStock,
            currentStock: initialStock,
            createdAt: now,
            updatedAt: now,
          });
        });
      }
    }

    // 3b. Align missing fields with initialStock: 0 & currentStock: 0
    if (syncToAllFields) {
      fieldByLowerName.forEach((fieldObj) => {
        masterByNumber.forEach((master, lowerNum) => {
          const key = `${fieldObj.name.toLowerCase()}::${lowerNum}`;
          if (existingItemMap.has(key)) return;
          const copyRef = doc(itemsColRef());
          existingItemMap.set(key, { id: copyRef.id, ref: copyRef });
          const catalogItemId = catalogIdByNum.get(lowerNum)!;
          createdCount += 1;
          stage2Ops.push((batch) => {
            batch.set(copyRef, {
              workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
              userId: uid,
              catalogItemId,
              fieldId: fieldObj.id,
              fieldName: fieldObj.name,
              fieldLocation: fieldObj.name,
              itemNumber: master.itemNumber,
              initialStock: 0,
              currentStock: 0,
              createdAt: now,
              updatedAt: now,
            });
          });
        });
      });
    }

    params.onProgress?.({
      phase: 'FIELD_STOCK',
      message: `Menyinkronkan Stok Per Field (${stage2Ops.length} relasi stok)...`,
      percent: 48,
      processed: 0,
      total: stage2Ops.length || 1,
    });

    await commitChunkedOperations(stage2Ops, {
      chunkSize: 160,
      onChunkCommitted: (completed, total, batchIdx, totalBatches) => {
        const pct = 48 + Math.round((completed / total) * 48);
        params.onProgress?.({
          phase: 'FIELD_STOCK',
          message: `Menyinkronkan Stok Per Field (Batch ${batchIdx}/${totalBatches})...`,
          percent: pct,
          processed: completed,
          total,
        });
      },
    });

    params.onProgress?.({
      phase: 'DONE',
      message: 'Import Katalog & Stok Per Field selesai!',
      percent: 100,
      processed: validRows.length,
      total: validRows.length,
    });

    return { createdCount, updatedCount, createdFieldsCount };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/inventory_items`
    );
  }
}

export async function updateInventoryItem(
  userId: string,
  existingItem: InventoryItem,
  params: {
    fieldId: string;
    fieldName: string;
    itemNumber: string;
    itemName: string;
    initialStock: number;
    unitPrice: number;
    qrCode?: string;
    unit?: string;
  }
): Promise<void> {
  const uid = requireUserId(userId);
  if (!existingItem.id) throw new Error('ID Barang tidak valid.');

  const cleanFieldId = params.fieldId.trim().slice(0, 128) || 'general';
  const cleanFieldName = params.fieldName.trim().slice(0, 100);
  const cleanItemNumber = params.itemNumber.trim().slice(0, 80);
  const cleanItemName = params.itemName.trim().slice(0, 140);
  const initialStock = Math.max(0, Number(params.initialStock) || 0);
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const cleanQr = (params.qrCode ?? existingItem.qrCode ?? cleanItemNumber).trim().slice(0, 200);
  const cleanUnit = (params.unit ?? existingItem.unit ?? 'ea').trim().slice(0, 30) || 'ea';

  if (!cleanFieldName) throw new Error('Field wajib dipilih.');
  if (!cleanItemNumber) throw new Error('Nomor Barang wajib diisi.');
  if (!cleanItemName) throw new Error('Nama Barang wajib diisi.');

  const docRef = doc(itemsColRef(), existingItem.id);
  try {
    // 1. Update or create single Master Catalog doc in inventory_catalog
    let catalogItemId = existingItem.catalogItemId || '';
    if (catalogItemId && !catalogItemId.startsWith('legacy_cat_')) {
      const catRef = doc(catalogColRef(), catalogItemId);
      const catSnap = await getDoc(catRef);
      if (catSnap.exists()) {
        await updateDoc(catRef, {
          itemNumber: cleanItemNumber,
          itemName: cleanItemName,
          unit: cleanUnit,
          unitPrice,
          qrCode: cleanQr,
          updatedAt: serverTimestamp(),
        });
      } else {
        catalogItemId = '';
      }
    }

    if (!catalogItemId || catalogItemId.startsWith('legacy_cat_')) {
      const catSnap = await getDocs(
        query(catalogColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))
      );
      const matched = catSnap.docs.find((d) => {
        const num = typeof d.data().itemNumber === 'string' ? d.data().itemNumber.trim().toLowerCase() : '';
        return num === cleanItemNumber.toLowerCase();
      });
      if (matched) {
        catalogItemId = matched.id;
        await updateDoc(matched.ref, {
          itemNumber: cleanItemNumber,
          itemName: cleanItemName,
          unit: cleanUnit,
          unitPrice,
          qrCode: cleanQr,
          updatedAt: serverTimestamp(),
        });
      } else {
        const newCatRef = doc(catalogColRef());
        catalogItemId = newCatRef.id;
        await setDoc(newCatRef, {
          workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
          userId: uid,
          itemNumber: cleanItemNumber,
          itemName: cleanItemName,
          unit: cleanUnit,
          unitPrice,
          qrCode: cleanQr,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 2. Update lightweight relational field-stock doc
    const prevCurrent =
      typeof existingItem.currentStock === 'number'
        ? existingItem.currentStock
        : existingItem.initialStock;
    const stockDelta = initialStock - (Number(existingItem.initialStock) || 0);
    const nextCurrentStock = prevCurrent + stockDelta;

    await updateDoc(docRef, {
      catalogItemId,
      fieldId: cleanFieldId,
      fieldName: cleanFieldName,
      fieldLocation: cleanFieldName,
      itemNumber: cleanItemNumber,
      initialStock,
      currentStock: nextCurrentStock,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function deleteInventoryItem(userId: string, itemId: string): Promise<void> {
  requireUserId(userId);
  if (!itemId) throw new Error('ID Barang tidak valid.');
  const docRef = doc(itemsColRef(), itemId);
  try {
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}

/* ==================== INVENTORY TRANSACTIONS (IN & OUT) ==================== */

export async function addInventoryTransaction(
  userId: string,
  params: {
    txType: 'IN' | 'OUT';
    fieldId: string;
    fieldName: string;
    itemId: string;
    itemNumber: string;
    itemName: string;
    quantity: number;
    unitPrice: number;
    destination: string;
    picName: string;
    txDate?: string;
    dailyReportCode?: string;
    notes?: string;
  }
): Promise<void> {
  const uid = requireUserId(userId);
  const quantity = Number(params.quantity) || 0;
  if (quantity <= 0) throw new Error('Jumlah barang harus lebih dari 0.');
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const totalPrice = quantity * unitPrice;
  const cleanFieldId = (params.fieldId || '').trim().slice(0, 128);
  const cleanFieldName = (params.fieldName || '').trim().slice(0, 100);
  const cleanItemId = (params.itemId || '').trim().slice(0, 128);
  const cleanItemNumber = (params.itemNumber || '').trim().slice(0, 80);
  const cleanItemName = (params.itemName || '').trim().slice(0, 140);
  const cleanDestination = (params.destination || '').trim().slice(0, 120);
  const cleanPic = (params.picName || '').trim().slice(0, 80) || 'Tim E&I';
  const cleanDate = (params.txDate || '').trim().slice(0, 40) || formatIndonesianDate(new Date());

  if (!cleanFieldName) throw new Error('Field barang wajib dipilih.');
  if (!cleanItemId || !cleanItemNumber || !cleanItemName) throw new Error('Barang wajib dipilih.');

  const docRef = doc(txColRef());
  const payload: Record<string, unknown> = {
    workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
    userId: uid,
    txType: params.txType,
    fieldId: cleanFieldId,
    fieldName: cleanFieldName,
    itemId: cleanItemId,
    itemNumber: cleanItemNumber,
    itemName: cleanItemName,
    quantity,
    unitPrice,
    totalPrice,
    destination: cleanDestination,
    picName: cleanPic,
    txDate: cleanDate,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.dailyReportCode?.trim()) {
    payload.dailyReportCode = params.dailyReportCode.trim().slice(0, 30);
  }
  if (params.notes?.trim()) {
    payload.notes = params.notes.trim().slice(0, 300);
  }

  try {
    await setDoc(docRef, payload);
    await syncFieldItemCurrentStock(cleanItemId);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docRef.path);
  }
}

export async function updateInventoryTransaction(
  userId: string,
  existingTx: InventoryTransaction,
  params: {
    txType: 'IN' | 'OUT';
    fieldId: string;
    fieldName: string;
    itemId: string;
    itemNumber: string;
    itemName: string;
    quantity: number;
    unitPrice: number;
    destination: string;
    picName: string;
    txDate: string;
    dailyReportCode?: string;
    notes?: string;
  }
): Promise<void> {
  requireUserId(userId);
  if (!existingTx.id) throw new Error('ID transaksi tidak valid.');
  const quantity = Number(params.quantity) || 0;
  if (quantity <= 0) throw new Error('Jumlah barang harus lebih dari 0.');
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const totalPrice = quantity * unitPrice;

  const docRef = doc(txColRef(), existingTx.id);
  try {
    const cleanItemId = (params.itemId || '').trim().slice(0, 128);
    await updateDoc(docRef, {
      txType: params.txType,
      fieldId: (params.fieldId || '').trim().slice(0, 128),
      fieldName: (params.fieldName || '').trim().slice(0, 100),
      itemId: cleanItemId,
      itemNumber: (params.itemNumber || '').trim().slice(0, 80),
      itemName: (params.itemName || '').trim().slice(0, 140),
      quantity,
      unitPrice,
      totalPrice,
      destination: (params.destination || '').trim().slice(0, 120),
      picName: (params.picName || '').trim().slice(0, 80) || 'Tim E&I',
      txDate: (params.txDate || '').trim().slice(0, 40) || formatIndonesianDate(new Date()),
      dailyReportCode: (params.dailyReportCode ?? existingTx.dailyReportCode ?? '').trim().slice(0, 30),
      notes: (params.notes ?? existingTx.notes ?? '').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    if (existingTx.itemId && existingTx.itemId !== cleanItemId) {
      await syncFieldItemCurrentStock(existingTx.itemId);
    }
    await syncFieldItemCurrentStock(cleanItemId);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docRef.path);
  }
}

export async function deleteInventoryTransaction(userId: string, txId: string): Promise<void> {
  requireUserId(userId);
  if (!txId) throw new Error('ID transaksi tidak valid.');
  const docRef = doc(txColRef(), txId);
  try {
    const snap = await getDoc(docRef);
    const itemId = snap.exists() && typeof snap.data().itemId === 'string' ? snap.data().itemId : '';
    await deleteDoc(docRef);
    if (itemId) {
      await syncFieldItemCurrentStock(itemId);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docRef.path);
  }
}

export interface ExcelImportTransactionRow {
  fieldName: string;
  itemNumber: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  destination: string;
  picName: string;
  txDate: string;
  dailyReportCode?: string;
  notes?: string;
  unit?: string;
}

export async function importInventoryTransactionsBatch(
  userId: string,
  params: {
    txType: 'IN' | 'OUT';
    rows: ExcelImportTransactionRow[];
    defaultPicName: string;
    restrictedPlacement?: string | null;
    onProgress?: (progress: ImportBatchProgress) => void;
  }
): Promise<{
  createdTxCount: number;
  createdItemsCount: number;
  createdFieldsCount: number;
  skippedCount: number;
}> {
  const uid = requireUserId(userId);
  const restricted = params.restrictedPlacement?.trim() || null;

  const normalizedInput = params.rows.map((r) => ({
    ...r,
    fieldName: (r.fieldName || restricted || 'Medco Fariz').trim(),
    itemNumber: (r.itemNumber || '').trim(),
    itemName: (r.itemName || '').trim(),
    quantity: Number(r.quantity) || 0,
    unitPrice: Math.max(0, Number(r.unitPrice) || 0),
    destination: (r.destination || '').trim(),
    picName: (r.picName || '').trim(),
    txDate: (r.txDate || '').trim(),
    dailyReportCode: (r.dailyReportCode || '').trim(),
    notes: (r.notes || '').trim(),
    unit: (r.unit || '').trim(),
  }));

  const validRows = normalizedInput.filter((r) => {
    if (!r.fieldName || !r.itemNumber || !r.itemName || r.quantity <= 0) return false;
    if (restricted && r.fieldName.toLowerCase() !== restricted.toLowerCase()) return false;
    return true;
  });

  const skippedCount = normalizedInput.length - validRows.length;

  if (validRows.length === 0) {
    if (restricted) {
      throw new Error(
        `Tidak ada baris valid untuk penempatan "${restricted}". Pastikan kolom Field sesuai dan Jumlah > 0.`
      );
    }
    throw new Error(
      'Tidak ada baris transaksi valid (Field, Nomor Barang, Nama Barang, dan Jumlah > 0) di file Excel.'
    );
  }

  try {
    params.onProgress?.({
      phase: 'PREPARING',
      message: 'Membaca Katalog Master, Field, dan data Stok...',
      percent: 10,
      processed: 0,
      total: validRows.length,
    });

    const [catalogSnap, fieldsSnap, itemsSnap] = await Promise.all([
      getDocs(query(catalogColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(fieldsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
      getDocs(query(itemsColRef(), where('workspaceId', '==', EiSeedDefaults.SHARED_WORKSPACE_ID))),
    ]);

    const fieldByLowerName = new Map<string, { id: string; name: string; sortOrder: number }>();
    let maxFieldSort = 0;
    fieldsSnap.docs.forEach((d) => {
      const data = d.data();
      const name = typeof data.name === 'string' ? data.name.trim() : '';
      const sortOrder = typeof data.sortOrder === 'number' ? data.sortOrder : 0;
      if (sortOrder > maxFieldSort) maxFieldSort = sortOrder;
      if (name) {
        fieldByLowerName.set(name.toLowerCase(), { id: d.id, name, sortOrder });
      }
    });

    const masterItemByNumber = new Map<
      string,
      { catalogItemId: string; itemNumber: string; itemName: string; unitPrice: number; qrCode: string; unit: string }
    >();
    catalogSnap.docs.forEach((d) => {
      const data = d.data();
      const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim() : '';
      if (!num) return;
      masterItemByNumber.set(num.toLowerCase(), {
        catalogItemId: d.id,
        itemNumber: num,
        itemName: typeof data.itemName === 'string' ? data.itemName.trim() : num,
        unitPrice: typeof data.unitPrice === 'number' ? data.unitPrice : 0,
        qrCode: typeof data.qrCode === 'string' && data.qrCode.trim() ? data.qrCode.trim() : num,
        unit: typeof data.unit === 'string' && data.unit.trim() ? data.unit.trim() : 'ea',
      });
    });

    const existingItemMap = new Map<
      string,
      {
        id: string;
        ref: ReturnType<typeof doc>;
        catalogItemId?: string;
        fieldId: string;
        fieldName: string;
        itemNumber: string;
        itemName: string;
        unitPrice: number;
        unit: string;
        currentStock: number;
      }
    >();

    itemsSnap.docs.forEach((d) => {
      const data = d.data();
      const fn = (typeof data.fieldLocation === 'string' && data.fieldLocation.trim()
        ? data.fieldLocation
        : typeof data.fieldName === 'string'
          ? data.fieldName
          : ''
      ).trim();
      const num = typeof data.itemNumber === 'string' ? data.itemNumber.trim() : '';
      const master = masterItemByNumber.get(num.toLowerCase());
      const name = (master?.itemName || (typeof data.itemName === 'string' ? data.itemName.trim() : num)).trim();
      const unitPrice = master?.unitPrice ?? (typeof data.unitPrice === 'number' ? data.unitPrice : 0);
      const qrCode = master?.qrCode || (typeof data.qrCode === 'string' ? data.qrCode.trim() : num);
      const unit = master?.unit || (typeof data.unit === 'string' ? data.unit.trim() : 'ea');
      const initialStock = Math.max(0, typeof data.initialStock === 'number' ? data.initialStock : 0);
      const currentStock =
        typeof data.currentStock === 'number' ? data.currentStock : initialStock;

      if (fn && num) {
        existingItemMap.set(`${fn.toLowerCase()}::${num.toLowerCase()}`, {
          id: d.id,
          ref: d.ref,
          catalogItemId:
            (typeof data.catalogItemId === 'string' && data.catalogItemId.trim()
              ? data.catalogItemId.trim()
              : master?.catalogItemId) || undefined,
          fieldId: typeof data.fieldId === 'string' ? data.fieldId : 'general',
          fieldName: fn,
          itemNumber: num,
          itemName: name,
          unitPrice,
          unit,
          currentStock,
        });
      }
      if (num && !masterItemByNumber.has(num.toLowerCase())) {
        masterItemByNumber.set(num.toLowerCase(), {
          catalogItemId: '',
          itemNumber: num,
          itemName: name || num,
          unitPrice,
          qrCode: qrCode || num,
          unit: unit || 'ea',
        });
      }
    });

    const now = serverTimestamp();
    const prepOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    let createdFieldsCount = 0;

    // 1. Ensure Fields & new Master Catalog items exist first
    for (const row of validRows) {
      const cleanField = row.fieldName.slice(0, 100);
      const lowerField = cleanField.toLowerCase();
      if (!fieldByLowerName.has(lowerField)) {
        const newFieldRef = doc(fieldsColRef());
        maxFieldSort += 1;
        const sortOrder = Math.min(1000, maxFieldSort);
        fieldByLowerName.set(lowerField, { id: newFieldRef.id, name: cleanField, sortOrder });
        createdFieldsCount += 1;
        prepOps.push((batch) => {
          batch.set(newFieldRef, {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            name: cleanField,
            description: `Dibuat otomatis dari Import Excel ${params.txType}`,
            sortOrder,
            createdAt: now,
            updatedAt: now,
          });
        });
      }

      const cleanItemNumber = row.itemNumber.slice(0, 80);
      const lowerNum = cleanItemNumber.toLowerCase();
      const existingMaster = masterItemByNumber.get(lowerNum);
      if (!existingMaster || !existingMaster.catalogItemId) {
        const newCatRef = doc(catalogColRef());
        const resolvedName = (row.itemName || existingMaster?.itemName || cleanItemNumber).slice(0, 140);
        const resolvedUnit = (row.unit || existingMaster?.unit || 'ea').slice(0, 30) || 'ea';
        const resolvedPrice = row.unitPrice > 0 ? row.unitPrice : existingMaster?.unitPrice ?? 0;
        const resolvedQr = (existingMaster?.qrCode || cleanItemNumber).slice(0, 200);
        masterItemByNumber.set(lowerNum, {
          catalogItemId: newCatRef.id,
          itemNumber: cleanItemNumber,
          itemName: resolvedName,
          unitPrice: resolvedPrice,
          qrCode: resolvedQr,
          unit: resolvedUnit,
        });
        prepOps.push((batch) => {
          batch.set(newCatRef, {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            itemNumber: cleanItemNumber,
            itemName: resolvedName,
            unit: resolvedUnit,
            unitPrice: resolvedPrice,
            qrCode: resolvedQr,
            createdAt: now,
            updatedAt: now,
          });
        });
      }
    }

    if (prepOps.length > 0) {
      params.onProgress?.({
        phase: 'CATALOG',
        message: `Menyiapkan Katalog Master & Field baru...`,
        percent: 24,
        processed: 0,
        total: prepOps.length,
      });
      await commitChunkedOperations(prepOps, {
        chunkSize: 160,
        onChunkCommitted: (completed, total) => {
          const pct = 24 + Math.round((completed / total) * 16);
          params.onProgress?.({
            phase: 'CATALOG',
            message: `Menyimpan Katalog Master (${completed}/${total})...`,
            percent: pct,
            processed: completed,
            total,
          });
        },
      });
    }

    // 2. Build lightweight per-field stock & transactions batch
    let createdItemsCount = 0;
    let createdTxCount = 0;
    const todayFallback = formatIndonesianDate(new Date()).slice(0, 40);
    const defaultPic = (params.defaultPicName || 'Tim E&I').trim().slice(0, 80) || 'Tim E&I';
    const txOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const touchedItemDelta = new Map<string, { ref: ReturnType<typeof doc>; currentStock: number; delta: number; isNew: boolean }>();
    const newlyCreatedMasters = new Set<string>();

    for (const row of validRows) {
      const fieldObj = fieldByLowerName.get(row.fieldName.slice(0, 100).toLowerCase())!;
      const cleanItemNumber = row.itemNumber.slice(0, 80);
      const lowerNum = cleanItemNumber.toLowerCase();
      const master = masterItemByNumber.get(lowerNum)!;
      const key = `${fieldObj.name.toLowerCase()}::${lowerNum}`;
      let targetItem = existingItemMap.get(key);

      if (!targetItem) {
        const newItemRef = doc(itemsColRef());
        createdItemsCount += 1;
        newlyCreatedMasters.add(lowerNum);

        targetItem = {
          id: newItemRef.id,
          ref: newItemRef,
          catalogItemId: master.catalogItemId,
          fieldId: fieldObj.id,
          fieldName: fieldObj.name,
          itemNumber: cleanItemNumber,
          itemName: master.itemName,
          unitPrice: master.unitPrice,
          unit: master.unit,
          currentStock: 0,
        };
        existingItemMap.set(key, targetItem);

        const initialDelta = params.txType === 'IN' ? row.quantity : -row.quantity;
        touchedItemDelta.set(newItemRef.id, {
          ref: newItemRef,
          currentStock: 0,
          delta: initialDelta,
          isNew: true,
        });

        txOps.push((batch) => {
          batch.set(newItemRef, {
            workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
            userId: uid,
            catalogItemId: master.catalogItemId,
            fieldId: fieldObj.id,
            fieldName: fieldObj.name,
            fieldLocation: fieldObj.name,
            itemNumber: cleanItemNumber,
            initialStock: 0,
            currentStock: initialDelta,
            createdAt: now,
            updatedAt: now,
          });
        });
      } else {
        const existingTracker = touchedItemDelta.get(targetItem.id);
        const stepDelta = params.txType === 'IN' ? row.quantity : -row.quantity;
        if (existingTracker) {
          existingTracker.delta += stepDelta;
        } else {
          touchedItemDelta.set(targetItem.id, {
            ref: targetItem.ref,
            currentStock: targetItem.currentStock,
            delta: stepDelta,
            isNew: false,
          });
        }
      }

      const effectiveUnitPrice = row.unitPrice > 0 ? row.unitPrice : targetItem.unitPrice;
      const totalPrice = row.quantity * effectiveUnitPrice;
      const defaultDest = params.txType === 'IN' ? 'Warehouse Pusat' : '';
      const cleanDestination = (row.destination || defaultDest).slice(0, 120);
      const cleanPic = (row.picName || defaultPic).slice(0, 80) || 'Tim E&I';
      const cleanDate = (row.txDate || todayFallback).slice(0, 40) || todayFallback;
      const cleanDailyRef = row.dailyReportCode.slice(0, 30);
      const cleanNotes = row.notes.slice(0, 300);

      const newTxRef = doc(txColRef());
      createdTxCount += 1;
      const payload: Record<string, unknown> = {
        workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
        userId: uid,
        txType: params.txType,
        fieldId: targetItem.fieldId,
        fieldName: targetItem.fieldName,
        itemId: targetItem.id,
        itemNumber: targetItem.itemNumber,
        itemName: targetItem.itemName || row.itemName.slice(0, 140),
        quantity: row.quantity,
        unitPrice: effectiveUnitPrice,
        totalPrice,
        destination: cleanDestination,
        picName: cleanPic,
        txDate: cleanDate,
        createdAt: now,
        updatedAt: now,
      };
      if (cleanDailyRef && cleanDailyRef !== '-') {
        payload.dailyReportCode = cleanDailyRef;
      }
      if (cleanNotes && cleanNotes !== '-') {
        payload.notes = cleanNotes;
      }

      txOps.push((batch) => {
        batch.set(newTxRef, payload);
      });
    }

    // Update currentStock on pre-existing touched per-field stock docs
    touchedItemDelta.forEach((entry) => {
      if (entry.isNew) return;
      txOps.push((batch) => {
        batch.update(entry.ref, {
          currentStock: entry.currentStock + entry.delta,
          updatedAt: now,
        });
      });
    });

    // Align newly discovered catalog items across other Fields with initialStock: 0
    if (newlyCreatedMasters.size > 0) {
      fieldByLowerName.forEach((fieldObj) => {
        newlyCreatedMasters.forEach((lowerNum) => {
          const key = `${fieldObj.name.toLowerCase()}::${lowerNum}`;
          if (existingItemMap.has(key)) return;
          const master = masterItemByNumber.get(lowerNum);
          if (!master) return;
          const copyRef = doc(itemsColRef());
          createdItemsCount += 1;
          txOps.push((batch) => {
            batch.set(copyRef, {
              workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
              userId: uid,
              catalogItemId: master.catalogItemId,
              fieldId: fieldObj.id,
              fieldName: fieldObj.name,
              fieldLocation: fieldObj.name,
              itemNumber: master.itemNumber,
              initialStock: 0,
              currentStock: 0,
              createdAt: now,
              updatedAt: now,
            });
          });
        });
      });
    }

    params.onProgress?.({
      phase: 'TRANSACTIONS',
      message: `Mencatat ${createdTxCount} transaksi ${params.txType} & menyinkronkan stok field...`,
      percent: 45,
      processed: 0,
      total: txOps.length || 1,
    });

    await commitChunkedOperations(txOps, {
      chunkSize: 160,
      onChunkCommitted: (completed, total, batchIdx, totalBatches) => {
        const pct = 45 + Math.round((completed / total) * 52);
        params.onProgress?.({
          phase: 'TRANSACTIONS',
          message: `Menyimpan Transaksi ${params.txType} & Stok Field (Batch ${batchIdx}/${totalBatches})...`,
          percent: pct,
          processed: completed,
          total,
        });
      },
    });

    params.onProgress?.({
      phase: 'DONE',
      message: `Import transaksi ${params.txType} selesai!`,
      percent: 100,
      processed: validRows.length,
      total: validRows.length,
    });

    return { createdTxCount, createdItemsCount, createdFieldsCount, skippedCount };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/inventory_transactions`
    );
  }
}
