import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { subscribeToAuthState } from '../services/authService';
import { ensureWorkspaceSeeded, subscribeUserProfile } from '../services/userProfileService';
import { subscribeTeamMembers } from '../services/teamMemberService';
import { subscribeWorkOrders } from '../services/workOrderService';
import { subscribeWorkStatusLogs } from '../services/workStatusService';
import { subscribeBriefings } from '../services/briefingService';
import { subscribeScmJobs } from '../services/scmJobService';
import { subscribeDailyWorkReports } from '../services/dailyWorkReportService';
import {
  ensureInventoryDefaultsSeeded,
  subscribeInventoryCatalog,
  subscribeInventoryDestinations,
  subscribeInventoryFields,
  subscribeInventoryItems,
  subscribeInventoryTransactions,
} from '../services/inventoryService';
import {
  ensureWorkPlacementsSeeded,
  subscribeWorkPlacements,
} from '../services/workPlacementService';
import {
  buildUnifiedInventoryCatalog,
  canManageWorkPlacements,
  hydrateInventoryItemsWithCatalog,
  type BriefingNotice,
  type DailyWorkReport,
  type InventoryCatalogItem,
  type InventoryDestination,
  type InventoryField,
  type InventoryItem,
  type InventoryTransaction,
  type ScmJob,
  type TeamMember,
  type WorkOrder,
  type WorkPlacement,
  type WorkspaceProfile,
  type WorkStatusLog,
} from '../models/eiModels';

export interface EiWorkspaceState {
  authReady: boolean;
  user: User | null;
  profile: WorkspaceProfile | null;
  profileLoaded: boolean;
  teamMembers: TeamMember[];
  workPlacements: WorkPlacement[];
  workOrders: WorkOrder[];
  workStatusLogs: WorkStatusLog[];
  briefings: BriefingNotice[];
  scmJobs: ScmJob[];
  dailyWorkReports: DailyWorkReport[];
  inventoryFields: InventoryField[];
  inventoryCatalog: InventoryCatalogItem[];
  inventoryItems: InventoryItem[];
  inventoryTransactions: InventoryTransaction[];
  inventoryDestinations: InventoryDestination[];
  isLoadingData: boolean;
  errorMessage: string | null;
}

export function useEiWorkspace(): EiWorkspaceState {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<WorkspaceProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [workPlacements, setWorkPlacements] = useState<WorkPlacement[]>([]);
  const [workPlacementsLoaded, setWorkPlacementsLoaded] = useState(false);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [workStatusLogs, setWorkStatusLogs] = useState<WorkStatusLog[]>([]);
  const [briefings, setBriefings] = useState<BriefingNotice[]>([]);
  const [scmJobs, setScmJobs] = useState<ScmJob[]>([]);
  const [dailyWorkReports, setDailyWorkReports] = useState<DailyWorkReport[]>([]);
  const [inventoryFields, setInventoryFields] = useState<InventoryField[]>([]);
  const [rawInventoryCatalog, setRawInventoryCatalog] = useState<InventoryCatalogItem[]>([]);
  const [rawInventoryItems, setRawInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryTransactions, setInventoryTransactions] = useState<InventoryTransaction[]>([]);
  const [inventoryDestinations, setInventoryDestinations] = useState<InventoryDestination[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const seededUidRef = useRef<string | null>(null);
  const seededPlacementsUidRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToAuthState((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        seededUidRef.current = null;
        seededPlacementsUidRef.current = null;
        setProfile(null);
        setProfileLoaded(false);
        setTeamMembers([]);
        setWorkPlacements([]);
        setWorkPlacementsLoaded(false);
        setWorkOrders([]);
        setWorkStatusLogs([]);
        setBriefings([]);
        setScmJobs([]);
        setDailyWorkReports([]);
        setInventoryFields([]);
        setRawInventoryCatalog([]);
        setRawInventoryItems([]);
        setInventoryTransactions([]);
        setInventoryDestinations([]);
        setErrorMessage(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setIsLoadingData(true);
    setErrorMessage(null);

    if (seededUidRef.current !== user.uid) {
      seededUidRef.current = user.uid;
      const fallbackName = user.displayName || user.email?.split('@')[0] || 'Supervisor Team';
      ensureWorkspaceSeeded(user.uid, fallbackName)
        .then(() => ensureInventoryDefaultsSeeded(user.uid))
        .catch((err) => {
          if (!active) return;
          console.error('Workspace seed error:', err);
        });
    }

    const handleSnapshotError = (err: Error) => {
      if (!active) return;
      setErrorMessage(err.message || 'Gagal menyinkronkan data dari Firebase.');
      setIsLoadingData(false);
    };

    const unsubs: Array<() => void> = [];

    unsubs.push(
      subscribeUserProfile(
        user.uid,
        (nextProfile) => {
          if (!active) return;
          setProfile(nextProfile);
          setProfileLoaded(true);
        },
        handleSnapshotError
      )
    );

    unsubs.push(
      subscribeTeamMembers((items) => {
        if (!active) return;
        setTeamMembers(items);
        setIsLoadingData(false);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeWorkOrders((items) => {
        if (!active) return;
        setWorkOrders(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeWorkStatusLogs((items) => {
        if (!active) return;
        setWorkStatusLogs(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeBriefings((items) => {
        if (!active) return;
        setBriefings(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeScmJobs((items) => {
        if (!active) return;
        setScmJobs(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeDailyWorkReports((items) => {
        if (!active) return;
        setDailyWorkReports(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeInventoryFields((items) => {
        if (!active) return;
        setInventoryFields(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeInventoryCatalog((items) => {
        if (!active) return;
        setRawInventoryCatalog(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeInventoryItems((items) => {
        if (!active) return;
        setRawInventoryItems(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeInventoryTransactions((items) => {
        if (!active) return;
        setInventoryTransactions(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeInventoryDestinations((items) => {
        if (!active) return;
        setInventoryDestinations(items);
      }, handleSnapshotError)
    );

    unsubs.push(
      subscribeWorkPlacements((items) => {
        if (!active) return;
        setWorkPlacements(items);
        setWorkPlacementsLoaded(true);
      }, handleSnapshotError)
    );

    return () => {
      active = false;
      unsubs.forEach((fn) => fn());
    };
  }, [user]);

  useEffect(() => {
    if (!user || !profileLoaded || !workPlacementsLoaded) return;
    if (workPlacements.length > 0) return;
    if (!canManageWorkPlacements(profile?.jobTitle)) return;
    if (seededPlacementsUidRef.current === user.uid) return;
    seededPlacementsUidRef.current = user.uid;
    ensureWorkPlacementsSeeded(user.uid, profile?.jobTitle).catch((err) => {
      console.error('Work placement seed error:', err);
    });
  }, [user, profileLoaded, profile?.jobTitle, workPlacementsLoaded, workPlacements.length]);

  const inventoryCatalog = useMemo(
    () => buildUnifiedInventoryCatalog(rawInventoryCatalog, rawInventoryItems),
    [rawInventoryCatalog, rawInventoryItems]
  );

  const inventoryItems = useMemo(
    () => hydrateInventoryItemsWithCatalog(rawInventoryItems, inventoryCatalog),
    [rawInventoryItems, inventoryCatalog]
  );

  return {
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
  };
}
