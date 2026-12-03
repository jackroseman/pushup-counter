import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useBackend } from './BackendProvider';
import { PENDING_DISPLAY_NAME_KEY } from './auth';
import { supabase } from './supabase';
import { fetchProfile, Profile, syncProfileTimeZone } from './profile';
import { profileStatus, unknownProfile, type ProfileStatus } from './profileStatus';
import {
  deleteAccount as deleteAccountApi,
  getPushPermission,
  PushPermission,
  registerDevice,
  registerPushToken,
  sendTestPush,
  setInChallenge,
  unregisterPushToken,
} from './identity';
import { notificationTurnOn } from '../notifications/prompt';
import { notifyServerSetsChanged } from './syncEvents';
import { outbox, enqueueSetDelete, onOutboxRun, retryOutboxNow, startOutbox } from '../outbox/runner';
import { dismissRejection, fetchRejections, type SetRejection } from '../outbox/rejections';
import { deleteSet as deleteSetFlow, type DeleteSetResult } from './setDelete';
import type { SessionRecord } from '../storage/history';
import { historyStore } from '../storage/historyStore';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export interface IdentityState {
  profile: ProfileStatus;
  profileError: string | null;
  setProfile: (p: Profile) => void;
  refreshProfile: () => void;
  deviceId: string | null;
  sync: {
    /** Null until the outbox has been read. `failed` is how many sets the server refused and the person has not dismissed. */
    status: { waiting: number; failed: number } | null;
    running: boolean;
    /** The server's stored reasons for refused sets, newest first. */
    rejections: SetRejection[];
    syncNow: () => Promise<void>;
    dismissRejections: (clientSetIds: string[]) => Promise<void>;
  };
  push: {
    permission: PushPermission;
    checked: boolean;
    registered: boolean;
    enable: () => Promise<{ ok: boolean; message?: string }>;
    sendTest: () => Promise<{ ok: boolean; message: string }>;
  };
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; message?: string }>;
  deleteSet: (record: SessionRecord) => Promise<DeleteSetResult>;
}

const noop = async () => {};
const IdentityContext = createContext<IdentityState>({
  profile: unknownProfile,
  profileError: null,
  setProfile: () => {},
  refreshProfile: () => {},
  deviceId: null,
  sync: { status: null, running: false, rejections: [], syncNow: noop, dismissRejections: noop },
  push: {
    permission: 'undetermined',
    checked: false,
    registered: false,
    enable: async () => ({ ok: false }),
    sendTest: async () => ({ ok: false, message: '' }),
  },
  signOut: noop,
  deleteAccount: async () => ({ ok: false }),
  deleteSet: async () => ({ ok: true }),
});

export function IdentityProvider({ children }: { children: React.ReactNode }) {
  const { session } = useBackend();
  const userId = session?.user.id ?? null;
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileNonce, setProfileNonce] = useState(0);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [permission, setPermission] = useState<PushPermission>('undetermined');
  const [permissionChecked, setPermissionChecked] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [waiting, setWaiting] = useState<number | null>(null);
  const [rejections, setRejections] = useState<SetRejection[]>([]);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    setProfile(undefined);
    setProfileError(null);
    setDeviceId(null);
    setRegistered(false);
    setPermissionChecked(false);
    if (!supabase || !userId) return;
    const client = supabase;
    let alive = true;
    fetchProfile(client, userId).then(
      async (p) => {
        if (!alive) return;
        if (!p) {
          setProfile(null);
          return;
        }
        const next = await syncProfileTimeZone(client, p).catch(() => p);
        if (alive) setProfile(next);
      },
      (e: Error) => alive && setProfileError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [userId, profileNonce]);

  const hasProfile = !!profile && profile.id === userId;
  const profileRef = useRef(profile);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  // The phone zone follows the person. A zone change does not move sets already recorded.
  useEffect(() => {
    if (!supabase || !userId || !hasProfile) return;
    const client = supabase;
    let alive = true;
    const syncZone = () => {
      const current = profileRef.current;
      if (!current || current.id !== userId) return;
      syncProfileTimeZone(client, current)
        .then((next) => {
          if (alive && next.timeZone !== current.timeZone) setProfile(next);
        })
        .catch(() => {});
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncZone();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [userId, hasProfile]);

  useEffect(() => {
    if (!supabase || !userId || !hasProfile) return;
    let alive = true;
    const client = supabase;
    (async () => {
      const id = await registerDevice(client);
      if (!alive) return;
      setDeviceId(id);
      setPermission(await getPushPermission());
      setPermissionChecked(true);
      const r = await registerPushToken(client, id, false);
      if (alive) setRegistered(r.ok);
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId, hasProfile]);

  // A granted permission whose token save failed is tried again on the next
  // foreground. A save that already succeeded no-ops until the native token changes.
  useEffect(() => {
    if (!supabase || !deviceId) return;
    const client = supabase;
    let alive = true;
    const registerIfGranted = () => {
      void (async () => {
        const next = await getPushPermission();
        if (!alive) return;
        setPermission(next);
        setPermissionChecked(true);
        if (next !== 'granted') {
          setRegistered(false);
          return;
        }
        const r = await registerPushToken(client, deviceId, false);
        if (alive) setRegistered(r.ok);
      })();
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') registerIfGranted();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [deviceId]);

  // Expo can rotate the native token. Pass that token through; fetching a new
  // device token from inside the listener emits the listener again.
  useEffect(() => {
    if (!supabase || !deviceId) return;
    const client = supabase;
    const sub = Notifications.addPushTokenListener((deviceToken) => {
      registerPushToken(client, deviceId, false, deviceToken).then((r) => setRegistered(r.ok));
    });
    return () => sub.remove();
  }, [deviceId]);

  const deviceIdRef = useRef<string | null>(null);
  useEffect(() => {
    deviceIdRef.current = deviceId;
  }, [deviceId]);

  // Sets wait in the outbox until the server answers; the Settings row reads what is left and what was refused.
  const refreshWaiting = useCallback(async () => {
    if (!userId) return setWaiting(null);
    const { entries } = await outbox.snapshot();
    setWaiting(entries.filter((e) => e.kind === 'set' && (e.userId === null || e.userId === userId)).length);
  }, [userId]);
  const refreshRejections = useCallback(async () => {
    if (!supabase || !userId) return setRejections([]);
    setRejections(await fetchRejections(supabase));
  }, [userId]);

  useEffect(() => {
    if (!supabase || !userId || !hasProfile) return;
    const stop = startOutbox(userId, () => deviceIdRef.current);
    void refreshWaiting().catch(() => {});
    void refreshRejections().catch(() => {});
    const offChange = outbox.onChange(() => void refreshWaiting().catch(() => {}));
    const offRun = onOutboxRun(({ reason, result }) => {
      if (reason === 'launch' || reason === 'foreground' || reason === 'manual' || result.rejected.length > 0) {
        void refreshRejections().catch(() => {});
      }
    });
    return () => {
      stop();
      offChange();
      offRun();
      setWaiting(null);
      setRejections([]);
    };
  }, [userId, hasProfile, refreshWaiting, refreshRejections]);

  const syncNow = useCallback(async () => {
    setRunning(true);
    try {
      await retryOutboxNow();
    } finally {
      setRunning(false);
    }
  }, []);

  const dismissRejections = useCallback(
    async (ids: string[]) => {
      if (!supabase) return;
      for (const id of ids) await dismissRejection(supabase, id);
      await refreshRejections();
    },
    [refreshRejections],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    if (deviceId) await unregisterPushToken(supabase, deviceId).catch(() => {});
    await supabase.auth.signOut().catch(() => supabase?.auth.signOut({ scope: 'local' }));
  }, [deviceId]);

  const value = useMemo<IdentityState>(
    () => ({
      profile: profileStatus(userId, profile),
      profileError,
      setProfile: (p) => setProfile(p),
      refreshProfile: () => setProfileNonce((n) => n + 1),
      deviceId,
      sync: {
        status: waiting === null ? null : { waiting, failed: rejections.length },
        running,
        rejections,
        syncNow,
        dismissRejections,
      },
      push: {
        permission,
        checked: permissionChecked,
        registered,
        enable: async () => {
          if (!supabase || !deviceId) return { ok: false, message: 'Finish setting up your account first.' };
          const current = await getPushPermission();
          if (notificationTurnOn(current) === 'settings') {
            setPermission('denied');
            await Linking.openSettings().catch(() => {});
            return { ok: false, message: 'Notifications are off for this app. Turn them on in iOS Settings.' };
          }
          const r = await registerPushToken(supabase, deviceId, true);
          setPermission(r.ok ? 'granted' : r.permission);
          setRegistered(r.ok);
          if (r.ok) return { ok: true };
          if (r.permission === 'denied') return { ok: false, message: 'Notifications are off for this app. Turn them on in iOS Settings.' };
          return { ok: false, message: 'message' in r ? r.message : undefined };
        },
        sendTest: () => (supabase ? sendTestPush(supabase) : Promise.resolve({ ok: false, message: 'Not available.' })),
      },
      signOut,
      deleteAccount: async () => {
        if (!supabase) return { ok: false, message: 'Not available.' };
        const r = await deleteAccountApi(supabase);
        if (r.ok) await AsyncStorage.removeItem(PENDING_DISPLAY_NAME_KEY).catch(() => {});
        return r;
      },
      deleteSet: async (record) => {
        const client = supabase;
        const r = await deleteSetFlow({
          record,
          userId,
          queueDelete: enqueueSetDelete,
          removeLocal: (id) => historyStore.remove(id),
          inChallenge: client ? (uid, id) => setInChallenge(client, uid, id) : null,
        });
        if (r.ok) notifyServerSetsChanged();
        return r;
      },
    }),
    [userId, profile, profileError, deviceId, waiting, rejections, running, syncNow, dismissRejections, permission, permissionChecked, registered, signOut],
  );

  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export const useIdentity = () => useContext(IdentityContext);

export { isReadyProfile, profileStatus, readyProfile, unknownProfile, type ProfileStatus } from './profileStatus';
