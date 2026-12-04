import { giftMedia, giftPresentation } from '../services/giftMedia';
import { giftCategory } from '../services/giftCategory';
import { RoomPinDialog } from '../components/RoomPinDialog';
import type { RankingPeriod } from '../services/liveRankings';
import { activeVipTier, hasVipEntrance } from '../utils/vipPerks';
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { imageUrl } from '../services/imageUrl';
import { startAuthenticatedPushRegistration } from '../services/nativePushBridge';
import {
  UserProfile,
  VoiceRoom,
  GiftItem,
  DirectConversation,
  Agency,
  Transaction,
  MicSeat,
  ChatMessage,
} from '../types';
import { sounds } from '../utils/audio';
import { connectRoomVoice } from '../services/roomVoice';
import { stagingBackend, fetchRealRooms, fetchMyProfile, fetchMyWallet, fetchRoomMembers, initializeNativeAuthLinks, getMyAvatarUrl } from '../services/stagingBackend';
import { mapRoomToUi } from '../services/mapRoomToUi';
import { saveProfileChanges } from '../services/profileWrites';
import { fetchMyLedger } from '../services/ledgerReads';
import { fetchRealRoomMessages } from '../services/roomMessageReads';
import { fetchRoomVisualMembers, type RoomVisualMember } from '../services/roomVisualMembers';
import { reserveSeat, joinRoomMembership, leaveRoomMembership, sendRealRoomMessage, setMyRoomMute, releaseMySeat } from '../services/roomMembershipRpc';
import { Language, Translations, translations } from '../i18n/translations';
import { BagItem, getStorageAsset, getStorageCategory } from '../data/storageItems';

interface GiftAnimationPayload {
  gift: GiftItem;
  sender: string;
  receiver: string;
  count: number;
  senderAvatar?: string;
  receiverAvatar?: string;
  muteSound?: boolean;
}

interface AppContextType {
  currentUser: UserProfile;
  updateUserProfile: (updates: Partial<UserProfile>) => void;
  activeTab: 'home' | 'messages' | 'profile';
  setActiveTab: (tab: 'home' | 'messages' | 'profile') => void;
  homeSubTab: 'party' | 'royal' | 'discover';
  setHomeSubTab: (subTab: 'party' | 'royal' | 'discover') => void;
  rooms: VoiceRoom[];
  activeRoom: VoiceRoom | null;
  enterRoom: (roomId: string, newlyCreatedRoom?: VoiceRoom) => void;
  leaveRoom: () => void;
  isRoomMinimized: boolean;
  setIsRoomMinimized: (min: boolean) => void;
  takeSeat: (seatNumber: number) => void;
  leaveSeat: (seatNumber: number) => void;
  toggleLockSeat: (seatNumber: number) => void;
  toggleMuteSeat: (seatNumber: number) => void;
  myMicMuted: boolean;
  toggleMyMic: () => void;
  roomMessages: Record<string, ChatMessage[]>;
  sendRoomMessage: (roomId: string, text: string) => void;
  selectedCountry: string;
  homeRoomsStatus: 'loading' | 'ready' | 'error';
  refreshHomeRooms: () => void;
  setSelectedCountry: (c: string) => void;
  conversations: DirectConversation[];
  sendDirectMessage: (convId: string, text: string) => void;
  openChatThread: DirectConversation | null;
  setOpenChatThread: (conv: DirectConversation | null) => void;
  unreadCount: number;
  gifts: GiftItem[];
  sendGift: (gift: GiftItem, receiver: { id: string; name: string; avatar?: string }, count?: number, requestId?: string) => Promise<boolean>;
  sendGiftToRoom: (gift: GiftItem, receivers: Array<{ id: string; name: string; avatar?: string }>, count: number, requestId: string) => Promise<boolean>;
  activeGiftAnimation: GiftAnimationPayload | null;
  clearGiftAnimation: () => void;
  agencies: Agency[];
  joinAgency: (agencyId: string) => void;
  createAgency: (name: string, description: string) => void;
  transactions: Transaction[];
  rechargeCoins: (amount: number) => void;
  convertDiamondsToCoins: (diamondsAmount: number) => boolean;
  followedRoomHosts: Set<string>;
  toggleFollowHost: (hostId: string, desired?: boolean) => boolean;
  createVoiceRoom: (title: string, tag: string, coverDataUrl?: string) => Promise<VoiceRoom>;
  updateRoom: (roomId: string, updates: Partial<VoiceRoom>) => Promise<void>;
  changeRoomBackground: (roomId: string, backgroundUrl: string) => Promise<boolean>;
  // Modals state
  openGiftStore: boolean;
  setOpenGiftStore: (open: boolean) => void;
  openRechargeModal: boolean;
  setOpenRechargeModal: (open: boolean) => void;
  openLevelsModal: boolean;
  setOpenLevelsModal: (open: boolean) => void;
  levelsModalTab: 'wealth' | 'charm' | 'games' | 'room';
  setLevelsModalTab: (tab: 'wealth' | 'charm' | 'games' | 'room') => void;
  addGameExp: (amount: number) => void;
  openVipModal: boolean;
  setOpenVipModal: (open: boolean) => void;
  vipModalInitialPopup: 'badge' | 'headframe' | 'mic' | 'nickname' | null;
  setVipModalInitialPopup: (popup: 'badge' | 'headframe' | 'mic' | 'nickname' | null) => void;
  openAgencyModal: boolean;
  setOpenAgencyModal: (open: boolean) => void;
  openEditProfileModal: boolean;
  setOpenEditProfileModal: (open: boolean) => void;
  openSearchModal: boolean;
  setOpenSearchModal: (open: boolean) => void;
  openStorageModal: boolean;
  setOpenStorageModal: (open: boolean) => void;
  storageTab: 'store' | 'bag';
  setStorageTab: (tab: 'store' | 'bag') => void;
  bagItems: BagItem[];
  equippedFrame: string;
  equippedBubble: string;
  equippedEntrance: string;
  equippedMount: string;
  equipBagItem: (item: BagItem) => Promise<boolean>;
  unequipBagItem: (item: BagItem) => Promise<boolean>;
  openHonorModal: boolean;
  setOpenHonorModal: (open: boolean) => void;
  openSettingsModal: boolean;
  setOpenSettingsModal: (open: boolean) => void;
  openCreateRoomModal: boolean;
  setOpenCreateRoomModal: (open: boolean) => void;
  openReportModal: boolean;
  setOpenReportModal: (open: boolean) => void;
  openLanguageModal: boolean;
  setOpenLanguageModal: (open: boolean) => void;
  openInviteModal: boolean;
  setOpenInviteModal: (open: boolean) => void;
  openInternalProfileModal: boolean;
  setOpenInternalProfileModal: (open: boolean) => void;
  openWealthLeaderboardModal: boolean;
  setOpenWealthLeaderboardModal: (open: boolean) => void;
  leaderboardTab: 'wealth' | 'charm' | 'room';
  leaderboardPeriod: RankingPeriod;
  setLeaderboardPeriod: (period: RankingPeriod) => void;
  setLeaderboardTab: (tab: 'wealth' | 'charm' | 'room') => void;
  internalProfileUser: UserProfile | null;
  setInternalProfileUser: (user: UserProfile | null) => void;
  selectedGiftReceiver: { id: string; name: string; avatar?: string } | null;
  setSelectedGiftReceiver: (receiver: { id: string; name: string; avatar?: string } | null) => void;
  openProfileForUser: (user: Partial<UserProfile> | { id: string; name: string; avatar?: string }) => void;
  deleteRoom: (roomId: string) => void;
  isLoggedIn: boolean;
  setIsLoggedIn: (logged: boolean) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  t: Translations;
  isRtl: boolean;
  agencyMemberCount: number;
  setAgencyMemberCount: React.Dispatch<React.SetStateAction<number>>;
}

const safeStorage = {
  getItem: (key: string): string | null => {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch {
      // ignore
    }
  },
  removeItem: (key: string): void => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // ignore
    }
  },
};

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // UI placeholder only until the verified user's profile/wallet is loaded.
  // Never hydrate privileged balances or identity from localStorage.
  const makeEmptyUser = (): UserProfile => ({
    id: '',
    name: '',
    nickname: '',
    avatar: '',
    country: '',
    countryCode: '',
    countryFlag: '',
    vipLevel: 0,
    vipExpiry: '',
    wealthLevel: 0,
    wealthExp: 0,
    charmLevel: 0,
    charmExp: 0,
    coins: 0,
    diamonds: 0,
    hearts: 0,
    friendsCount: 0,
    followersCount: 0,
    followingCount: 0,
    fansCount: 0,
    visitorsCount: 0,
    gender: '',
    birthdate: '',
    bio: '',
    album: [],
    permissions: [],
    isSuperAdmin: false,
    isRechargeAgent: false,
    isHost: false,
    isSpecialId: false,
    hasWelcomeBanner: false,
    isBanned: false,
    isNameBanned: false,
    isAvatarBanned: false,
  });
  const [currentUser, setCurrentUser] = useState<UserProfile>(makeEmptyUser);
  const roomCreationPendingRef = useRef(false);

  // Only a verified Supabase auth session may unlock the app.
  const [isLoggedIn, setIsLoggedInState] = useState(false);
  const pushCleanupRef = useRef<Promise<() => Promise<void>> | null>(null);
  const pushSignOutPendingRef = useRef(false);
  const setIsLoggedIn = (logged: boolean) => {
    if (!logged && !pushSignOutPendingRef.current) {
      pushSignOutPendingRef.current = true;
      void (async () => {
        try {
          // Unregister before Supabase revokes the JWT, otherwise RLS blocks deletion.
          const cleanup = await pushCleanupRef.current;
          await cleanup?.();
        } catch (error) {
          console.warn('Push token cleanup failed before sign-out', error);
        } finally {
          pushCleanupRef.current = null;
          try {
            await stagingBackend?.auth.signOut();
          } finally {
            setIsLoggedInState(false);
            pushSignOutPendingRef.current = false;
          }
        }
      })().catch(error => console.warn('Sign-out unavailable', error));
    }
    // Ignore client-side attempts to mark a user authenticated.
  };

  useEffect(() => {
    if (!stagingBackend) return;
    let active = true;
    const { data: { subscription } } = stagingBackend.auth.onAuthStateChange(
      (_event, session) => {
        if (active) setIsLoggedInState(Boolean(session?.user));
      },
    );
    void stagingBackend.auth.getSession().then(({ data, error }) => {
      if (active) setIsLoggedInState(!error && Boolean(data.session?.user));
    }).catch(() => {
      if (active) setIsLoggedInState(false);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void initializeNativeAuthLinks().then(cleanup => {
      if (cancelled) cleanup();
      else dispose = cleanup;
    }).catch(error => console.error('Native auth callback listener failed:', error));
    return () => { cancelled = true; dispose?.(); };
  }, []);

  // Push registration is tied to the verified auth state, never UI login flags.
  // On logout the listener is disposed and the device token is removed where
  // an authenticated session is still available. The native bridge is inert
  // until the matching Capacitor plugin is installed in the staging APK.
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) return;
    let disposed = false;
    let stop: (() => Promise<void>) | undefined;
    const pending = startAuthenticatedPushRegistration();
    pushCleanupRef.current = pending;
    void pending.then(cleanup => {
      if (disposed) {
        void cleanup().catch(() => console.warn('Push cleanup unavailable'));
      } else {
        stop = cleanup;
      }
    }).catch(() => console.warn('Push registration unavailable'));
    return () => {
      disposed = true;
      if (stop) void stop().catch(() => console.warn('Push cleanup unavailable'));
    };
  }, [isLoggedIn]);

  // Gift totals are server-owned. Listen only for rows where this signed-in user
  // is a sender or recipient; the gift_events participant RLS policy enforces
  // that boundary, and totals are re-read through authenticated RPCs.
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend || !currentUser.id) return;
    let active = true;
    let inFlight = false;
    let refreshAgain = false;
    const refreshGiftTotals = async () => {
      if (inFlight) { refreshAgain = true; return; }
      inFlight = true;
      try {
        do {
          refreshAgain = false;
          const [wealth, charm] = await Promise.all([
            stagingBackend!.rpc('staging_my_wealth_exp'),
            stagingBackend!.rpc('staging_my_charm_exp'),
          ]);
          if (wealth.error) throw wealth.error;
          if (charm.error) throw charm.error;
          const wealthExp = Number(wealth.data);
          const charmExp = Number(charm.data);
          if (active && Number.isSafeInteger(wealthExp) && wealthExp >= 0 &&
              Number.isSafeInteger(charmExp) && charmExp >= 0) {
            setCurrentUser(prev => ({ ...prev, wealthExp, charmExp }));
          }
        } while (active && refreshAgain);
      } catch (error) {
        console.error('Verified gift totals refresh failed:', error);
      } finally {
        inFlight = false;
      }
    };
    const userFilter = currentUser.id;
    const channel = stagingBackend.channel('staging-my-gift-totals-' + userFilter)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'gift_events', filter: 'sender_id=eq.' + userFilter,
      }, () => { void refreshGiftTotals(); })
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'gift_events', filter: 'recipient_id=eq.' + userFilter,
      }, () => { void refreshGiftTotals(); })
      .subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.error('Gift totals realtime subscription:', status);
        }
      });
    const onConfirmedGift = () => { void refreshGiftTotals(); };
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshGiftTotals(); };
    window.addEventListener('totichat:room-gift-confirmed', onConfirmedGift);
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      window.removeEventListener('totichat:room-gift-confirmed', onConfirmedGift);
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      void stagingBackend!.removeChannel(channel);
    };
  }, [isLoggedIn, currentUser.id]);

  // Keep the authenticated profile synchronized without requiring app restart.
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) return;
    let active = true;
    let loading = false;
    let pending = false;
    const refreshProfile = async () => {
      if (loading) { pending = true; return; }
      loading = true;
      try {
        do {
          pending = false;
          const profile = await fetchMyProfile();
          if (!active || !profile) return;
          // New Google accounts may not yet have an uploaded profile avatar.
          // Display the verified OAuth provider photo until the user chooses an in-app avatar.
          const { data: { user: authUser } } = await stagingBackend!.auth.getUser();
          const metadata = authUser?.id === profile.id ? authUser.user_metadata : null;
          const googlePhoto = typeof metadata?.avatar_url === 'string' ? metadata.avatar_url
            : typeof metadata?.picture === 'string' ? metadata.picture : '';
          const avatar = profile.avatar_url ? await getMyAvatarUrl(profile.avatar_url) : googlePhoto;
          if (!active) return;
          setCurrentUser(prev => ({
            ...prev, id: profile.id, name: profile.display_name,
            nickname: profile.display_name, bio: profile.bio ?? '', avatar,
            country: profile.country ?? prev.country,
            gender: (profile.gender === 'ذكر' || profile.gender === 'أنثى') ? profile.gender : prev.gender,
            age: profile.age ?? prev.age,
          }));
        } while (active && pending);
      } catch (error) {
        console.error('Failed to synchronize staging profile:', error);
      } finally { loading = false; }
    };
    void refreshProfile();
    const onChanged = () => { if (active) void refreshProfile(); };
    const onVisible = () => { if (document.visibilityState === 'visible') onChanged(); };
    window.addEventListener('totichat:profile-changed', onChanged);
    window.addEventListener('focus', onChanged);
    document.addEventListener('visibilitychange', onVisible);
    const client = stagingBackend;
    const channel = client.channel('staging-my-profile-refresh')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' },
        payload => { if ((payload.new as {id?:string})?.id === currentUser.id ||
          (payload.old as {id?:string})?.id === currentUser.id) onChanged(); })
      .subscribe();
    return () => {
      active = false;
      window.removeEventListener('totichat:profile-changed', onChanged);
      window.removeEventListener('focus', onChanged);
      document.removeEventListener('visibilitychange', onVisible);
      void client.removeChannel(channel);
    };
  }, [isLoggedIn, currentUser.id]);

  useEffect(() => {
    if (!isLoggedIn) {
      setCurrentUser(makeEmptyUser());
      return;
    }
    let active = true;
    let inFlight = false;
    let refreshAgain = false;
    const refreshWallet = async () => {
      if (inFlight) { refreshAgain = true; return; }
      inFlight = true;
      try {
        do {
          refreshAgain = false;
          const wallet = await fetchMyWallet();
          if (active) setCurrentUser(prev => ({
            ...prev, coins: wallet.coins, diamonds: wallet.diamonds,
          }));
        } while (active && refreshAgain);
      } catch (error) {
        // Never replace the last verified wallet balance with a fabricated zero.
        console.error('Failed to refresh authenticated staging wallet:', error);
      } finally { inFlight = false; }
    };
    void refreshWallet();
    const onFocus = () => { if (active) void refreshWallet(); };
    const onVisible = () => { if (document.visibilityState === 'visible') onFocus(); };
    const onWalletChanged = () => { if (active) void refreshWallet(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('totichat:wallet-changed', onWalletChanged);
    const client = stagingBackend;
    const channel = client?.channel('staging-my-wallet-refresh')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, () => { void refreshWallet(); })
      .subscribe();
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('totichat:wallet-changed', onWalletChanged);
      if (channel && client) void client.removeChannel(channel);
    };
  }, [isLoggedIn]);

  // Rehydrate verified wealth EXP on login and when returning to the app.
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) return;
    let active = true;
    const refreshWealth = async () => {
      const { data, error } = await stagingBackend!.rpc('staging_my_wealth_exp');
      if (error) throw error;
      const exp = Number(data);
      if (active && Number.isSafeInteger(exp) && exp >= 0) {
        setCurrentUser(prev => ({
          ...prev,
          wealthExp: exp,
        }));
      }
    };
    const refreshCharm = async () => {
      const { data, error } = await stagingBackend!.rpc('staging_my_charm_exp');
      if (error) throw error;
      const exp = Number(data);
      if (active && Number.isSafeInteger(exp) && exp >= 0) {
        setCurrentUser(prev => ({ ...prev, charmExp: exp }));
      }
    };
    const onFocus = () => {
      void refreshWealth().catch(error => console.error('Wealth refresh failed:', error));
      void refreshCharm().catch(error => console.error('Charm refresh failed:', error));
    };
    const onVisible = () => { if (document.visibilityState === 'visible') onFocus(); };
    onFocus();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('totichat:wallet-changed', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('totichat:wallet-changed', onFocus);
    };
  }, [isLoggedIn]);

  // VIP entitlements are read from the server, never changed through profile writes.
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) return;
    let active = true;
    let expiryTimer: number | undefined;
    let request = 0;
    const refreshVip = async () => {
      const currentRequest = ++request;
      const { data: auth, error: authError } = await stagingBackend!.auth.getUser();
      if (authError || !auth.user) return;
      const { data, error } = await stagingBackend!.rpc('my_effective_vip').maybeSingle<{tier: number; expires_at: string | null}>();
      if (error) throw error;
      if (!active || currentRequest !== request) return;
      window.clearTimeout(expiryTimer);
      const expiresIn = data?.expires_at ? Date.parse(data.expires_at) - Date.now() : Infinity;
      const tier = expiresIn > 0 ? activeVipTier(Number(data?.tier)) : 0;
      setCurrentUser(prev => ({ ...prev, vipLevel: tier, vipExpiry: data?.expires_at ?? '' }));
      if (tier && Number.isFinite(expiresIn)) {
        expiryTimer = window.setTimeout(() => {
          if (!active) return;
          if (data?.expires_at && Date.now() >= Date.parse(data.expires_at)) {
            setCurrentUser(prev => prev.vipExpiry === data!.expires_at ? { ...prev, vipLevel: 0 } : prev);
          }
          onChanged();
        }, Math.min(expiresIn + 10, 2147483647));
      }
    };
    void refreshVip().catch(error => console.error('VIP entitlement refresh failed:', error));
    const onChanged = () => { void refreshVip().catch(error => console.error('VIP refresh failed:', error)); };
    window.addEventListener('totichat:vip-changed', onChanged);
    window.addEventListener('focus', onChanged);
    const onVisible = () => { if (document.visibilityState === 'visible') onChanged(); };
    document.addEventListener('visibilitychange', onVisible);
    const vipPoll = window.setInterval(onVisible, 30000);
    const vipClient = stagingBackend!;
    const vipChannel = vipClient.channel('staging-my-vip-refresh')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vip_entitlements' },
        () => { if (active) onChanged(); })
      .subscribe();
    return () => {
      active = false;
      window.clearTimeout(expiryTimer);
      window.clearInterval(vipPoll);
      window.removeEventListener('totichat:vip-changed', onChanged);
      window.removeEventListener('focus', onChanged);
      document.removeEventListener('visibilitychange', onVisible);
      void vipClient.removeChannel(vipChannel);
    };
  }, [isLoggedIn]);

  const [activeTab, setActiveTab] = useState<'home' | 'messages' | 'profile'>('home');
  const [homeSubTab, setHomeSubTab] = useState<'party' | 'royal' | 'discover'>('party');
  const [pinEntry, setPinEntry] = useState<{room: VoiceRoom; busy?: boolean; error?: string}>();
  const [rooms, setRooms] = useState<VoiceRoom[]>([]);
  const [homeRoomsStatus, setHomeRoomsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const homeRoomsRefresh = useRef<() => void>(() => {});
  const refreshHomeRooms = () => { setHomeRoomsStatus('loading'); homeRoomsRefresh.current(); };
  useEffect(() => {
    if (!isLoggedIn) { setRooms([]); setHomeRoomsStatus('loading'); return; }
    let active = true;
    let refreshInFlight = false;
    let refreshPending = false;
    const refreshRooms = async () => {
      if (refreshInFlight) { refreshPending = true; return; }
      refreshInFlight = true;
      try {
        do {
          refreshPending = false;
          const rows = await fetchRealRooms(true);
          if (active) { setRooms(rows.map(mapRoomToUi)); setHomeRoomsStatus('ready'); }
        } while (active && refreshPending);
      } catch (error) {
        console.error('Failed to refresh real staging rooms:', error);
        if (active) setHomeRoomsStatus('error');
      } finally {
        refreshInFlight = false;
      }
    };
    homeRoomsRefresh.current = refreshRooms;
    void refreshRooms();
    const refreshVisible = () => { if (!document.hidden) void refreshRooms(); };
    const updateRoomLock = (id: string, locked: boolean) => {
      setRooms(previous => previous.map(room => room.id===id ? { ...room, accessLocked:locked } : room));
    };
    const onLocalLock = (event: Event) => {
      const { roomId, locked } = (event as CustomEvent<{roomId:string;locked:boolean}>).detail;
      updateRoomLock(roomId,locked);
      void refreshRooms();
    };
    window.addEventListener('focus', refreshVisible);
    window.addEventListener('online', refreshVisible);
    window.addEventListener('totichat:room-lock-changed', onLocalLock);
    const fallback = window.setInterval(refreshVisible, 30000);
    const client = stagingBackend;
    const channel = client?.channel('staging-public-rooms')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, payload => {
        if (payload.eventType==='UPDATE' && typeof payload.new.id==='string' && typeof payload.new.access_locked==='boolean') {
          updateRoomLock(payload.new.id,payload.new.access_locked);
        }
        void refreshRooms();
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') void refreshRooms();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Rooms realtime subscription:', status);
        }
      });
    return () => {
      active = false;
      homeRoomsRefresh.current = () => {};
      window.clearInterval(fallback);
      window.removeEventListener('focus', refreshVisible);
      window.removeEventListener('totichat:room-lock-changed', onLocalLock);
      window.removeEventListener('online', refreshVisible);
      if (channel && client) void client.removeChannel(channel);
    };
  }, [isLoggedIn]);
  const [activeRoom, setActiveRoom] = useState<VoiceRoom | null>(null);
  const [isRoomMinimized, setIsRoomMinimized] = useState(false);
  const [myMicMuted, setMyMicMuted] = useState(false);
  const seatReservationVersion = useRef(0);
  const voiceRoomId = activeRoom?.id ?? null;
  const voiceSeat = activeRoom?.seats.some(seat => seat.user?.id === currentUser.id) ?? false;
  const voiceShouldPublish = isLoggedIn && voiceSeat && !myMicMuted;
  const voiceIntentRef = useRef({ roomId: voiceRoomId, publish: voiceShouldPublish });
  voiceIntentRef.current = { roomId: voiceRoomId, publish: voiceShouldPublish };
  const voiceLifecycleRef = useRef<Promise<void>>(Promise.resolve());
  const voiceConnectionRef = useRef<{
    roomId: string;
    connection: Awaited<ReturnType<typeof connectRoomVoice>>;
  } | null>(null);

  useEffect(() => {
    if (!isLoggedIn || !voiceRoomId) return;
    return () => {
      voiceLifecycleRef.current = voiceLifecycleRef.current.catch(() => {}).then(async () => {
        const current = voiceConnectionRef.current;
        if (current?.roomId !== voiceRoomId) return;
        voiceConnectionRef.current = null;
        await current.connection.close();
      });
    };
  }, [isLoggedIn, voiceRoomId]);

  useEffect(() => {
    if (!isLoggedIn || !voiceRoomId) return;
    let cancelled = false;
    voiceLifecycleRef.current = voiceLifecycleRef.current.catch(() => {}).then(async () => {
      if (cancelled) return;
      const shouldPublish = () => voiceIntentRef.current.roomId === voiceRoomId && voiceIntentRef.current.publish;
      const reportVoiceStatus = (message: string) => {
        if (voiceIntentRef.current.roomId !== voiceRoomId) return;
        console.warn('Room voice:', message);
        window.dispatchEvent(new CustomEvent('totichat:room-voice-status', { detail: { roomId: voiceRoomId, message } }));
      };
      const current = voiceConnectionRef.current;
      try {
        if (current?.roomId === voiceRoomId) {
          const hasGrant = current.connection.canPublish;
          if ((voiceShouldPublish && !hasGrant) || (!voiceSeat && hasGrant)) {
            voiceConnectionRef.current = null;
            await current.connection.close();
          } else {
            await current.connection.sync();
            return;
          }
        }
        if (cancelled) return;
        const connection = await connectRoomVoice(voiceRoomId, shouldPublish, reportVoiceStatus);
        voiceConnectionRef.current = { roomId: voiceRoomId, connection };
      } catch (error) {
        if (cancelled) return;
        console.error('Voice connection or microphone sync failed:', error);
        if (!voiceConnectionRef.current) reportVoiceStatus('تعذّر الاتصال بصوت الغرفة. اطلع من الغرفة وادخل مرة ثانية.');
      }
    });
    return () => { cancelled = true; };
  }, [isLoggedIn, voiceRoomId, voiceSeat, voiceShouldPublish]);

  useEffect(() => {
    if (isLoggedIn) return;
    setActiveRoom(null);
    setIsRoomMinimized(false);
    setMyMicMuted(false);
  }, [isLoggedIn]);
  const [selectedCountry, setSelectedCountry] = useState<string>('all');
  const [realGifts, setRealGifts] = useState<GiftItem[]>([]);
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) {
      setRealGifts([]);
      return;
    }
    const client = stagingBackend;
    let active = true;
    let sequence = 0;
    const refreshGifts = async () => {
      const request = ++sequence;
      try {
        const [catalog, categoryResponse] = await Promise.all([client.from('gift_catalog')
          .select('id,name,price,icon,category_id,animation_type,rarity,preview_url,animation_url,sort_order,display_mode,sound_enabled,audio_url')
          .eq('is_active', true).order('sort_order', { nullsFirst: true }).order('price', { ascending: true }),
          client.from('gift_categories').select('id,label,sort_order').eq('enabled', true).order('sort_order'),
        ]);
        if (catalog.error) throw catalog.error;
        const labels = new Map((categoryResponse.data ?? []).map(category => [category.id, category.label]));
        const allowedAnimation = new Set<GiftItem['animationType']>([
          'lion', 'mosque', 'sword', 'samurai', 'crown', 'car', 'diamond', 'rose',
        ]);
        const gifts = (catalog.data ?? []).map(g => ({
          id: String(g.id), name: String(g.name), price: Number(g.price),
          icon: String(g.icon),
          // Keep animation assets optional: existing gifts continue using their current renderer.
          ...giftMedia(g.preview_url, g.animation_url),
          ...giftPresentation(g),
          category: labels.get(g.category_id) ?? giftCategory(g.category_id),
          animationType: (allowedAnimation.has(g.animation_type as GiftItem['animationType'])
            ? g.animation_type : 'rose') as GiftItem['animationType'],
          rarity: (['legendary','epic','rare','common'].includes(g.rarity ?? '')
            ? g.rarity : 'common') as GiftItem['rarity'],
        }));
        if (active && request === sequence) setRealGifts(gifts);
      } catch (error) {
        console.error('Gift catalog refresh failed:', error);
        // Preserve last valid catalog if the network drops.
      }
    };
    void refreshGifts();
    const onOpen = () => { void refreshGifts(); };
    window.addEventListener('totichat:gift-store-opened', onOpen);
    const channel = client.channel('staging-gift-catalog')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gift_catalog' }, () => {
        void refreshGifts();
      }).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'gift_catalog_revision' }, () => {
        void refreshGifts();
      }).subscribe();
    return () => {
      active = false;
      window.removeEventListener('totichat:gift-store-opened', onOpen);
      void client.removeChannel(channel);
    };
  }, [isLoggedIn]);

  // Every authorized member of the active room receives the server-confirmed
  // gift event. Senders use their immediate confirmed RPC result above, so they
  // ignore their own Realtime row to avoid playing the same effect twice.
  const receivedRoomGiftIds = useRef(new Set<string>());
  const roomGiftAudioKeys = useRef(new Set<string>());
  const rememberGiftEvent = (ids: Set<string>, id: string) => {
    if (ids.has(id)) return false;
    ids.add(id);
    if (ids.size > 500) {
      for (const previous of ids) {
        if (ids.size <= 250) break;
        ids.delete(previous);
      }
    }
    return true;
  };
  useEffect(() => {
    const client = stagingBackend;
    const roomId = activeRoom?.id;
    if (!isLoggedIn || !client || !roomId || !currentUser.id) return;
    let active = true;
    const showRoomGift = async (row: Record<string, unknown>) => {
      const eventId = typeof row.id === 'string' ? row.id : '';
      const senderId = typeof row.sender_id === 'string' ? row.sender_id : '';
      const recipientId = typeof row.recipient_id === 'string' ? row.recipient_id : '';
      const giftId = typeof row.gift_id === 'string' ? row.gift_id : '';
      const quantity = Number(row.quantity);
      if (!eventId || !senderId || !recipientId || !giftId || row.room_id !== roomId ||
          senderId === currentUser.id || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 777 ||
          !rememberGiftEvent(receivedRoomGiftIds.current, eventId)) return;
      try {
        const [giftResult, profileResult] = await Promise.all([
          realGifts.some(item => item.id === giftId)
            ? Promise.resolve({ data: null, error: null })
            : client.from('gift_catalog').select('id,name,price,icon,category_id,animation_type,rarity,preview_url,animation_url,sort_order,display_mode,sound_enabled,audio_url').eq('id', giftId).maybeSingle(),
          client.from('profiles').select('id,display_name,avatar_url').in('id', [senderId, recipientId]),
        ]);
        if (!active) return;
        if (profileResult.error) throw profileResult.error;
        const serverGift = giftResult.data;
        const catalogGift = realGifts.find(item => item.id === giftId) ?? (serverGift ? {
          id: String(serverGift.id), name: String(serverGift.name), price: Number(serverGift.price),
          icon: String(serverGift.icon),
          ...giftMedia(serverGift.preview_url, serverGift.animation_url),
          ...giftPresentation(serverGift),
          category: giftCategory(serverGift.category_id),
          animationType: (['lion', 'mosque', 'sword', 'samurai', 'crown', 'car', 'diamond', 'rose'].includes(String(serverGift.animation_type))
            ? serverGift.animation_type : 'rose') as GiftItem['animationType'],
          rarity: (['legendary', 'epic', 'rare', 'common'].includes(String(serverGift.rarity))
            ? serverGift.rarity : 'common') as GiftItem['rarity'],
        } as GiftItem : null);
        const profiles = profileResult.data ?? [];
        const sender = profiles.find(profile => profile.id === senderId);
        const receiver = profiles.find(profile => profile.id === recipientId);
        const confirmedMode = (row.chat_presentation as { displayMode?: string } | null)?.displayMode;
        if (!catalogGift || (confirmedMode ?? catalogGift.displayMode) === 'chat' || !sender?.display_name || !receiver?.display_name) return;
        const publicAvatar = (path: string | null) => path && /^https?:\/\//i.test(path)
          ? path : path ? client.storage.from('profile-avatars').getPublicUrl(path).data.publicUrl : undefined;
        const animation: GiftAnimationPayload = {
          gift: catalogGift,
          sender: sender.display_name,
          receiver: receiver.display_name,
          count: quantity,
          senderAvatar: publicAvatar(sender.avatar_url),
          receiverAvatar: publicAvatar(receiver.avatar_url),
          // Group child events share the originating transaction's timestamp.
          muteSound: typeof row.created_at === 'string' && !rememberGiftEvent(roomGiftAudioKeys.current,
            JSON.stringify([roomId, senderId, giftId, row.created_at])),
        };
        if (activeGiftAnimationRef.current) {
          if (pendingGiftAnimations.current.length < 24) pendingGiftAnimations.current.push(animation);
        }
        else {
          activeGiftAnimationRef.current = animation;
          setActiveGiftAnimation(animation);
        }
      } catch (error) {
        console.error('Room gift animation could not be loaded:', error);
      }
    };
    const channel = client.channel(`staging-room-gifts-${roomId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'gift_events', filter: `room_id=eq.${roomId}`,
      }, payload => { void showRoomGift(payload.new as Record<string, unknown>); })
      .subscribe(status => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.error('Room gift realtime subscription:', status);
        }
      });
    return () => { active = false; void client.removeChannel(channel); };
  }, [isLoggedIn, activeRoom?.id, currentUser.id, realGifts]);

  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [openChatThread, setOpenChatThreadState] = useState<DirectConversation | null>(null);
  const setOpenChatThread = (thread: DirectConversation | null) => {
    setOpenChatThreadState(thread);
    if (thread && !thread.isSystem && !thread.isOfficial && stagingBackend) {
      const peerId = thread.userId;
      void Promise.resolve(stagingBackend.rpc('staging_dm_mark_read', { p_peer: peerId }))
        .then(({ error }) => {
          if (error) throw error;
          setConversations(prev => prev.map(c => c.userId === peerId ? { ...c, unreadCount: 0 } : c));
        }).catch(error => console.error('Mark DM read failed:', error));
    }
  };
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) return;
    const ping = () => {
      void Promise.resolve(stagingBackend!.rpc('staging_presence_ping'))
        .then(({ error }) => { if (error) throw error; })
        .catch(error => console.error('Presence heartbeat failed:', error));
    };
    ping();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') ping(); }, 30000);
    const visible = () => { if (document.visibilityState === 'visible') ping(); };
    document.addEventListener('visibilitychange', visible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, [isLoggedIn]);
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend || !currentUser.id) {
      setConversations([]);
      return;
    }
    const client = stagingBackend;
    let active = true;
    const loadDirectMessages = async () => {
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError || auth.user?.id !== currentUser.id) return;
      const { data, error } = await client.from('direct_messages')
        .select('id,sender_id,recipient_id,body,created_at,read_at,decoration_bubble_url')
        .or(`sender_id.eq.${auth.user.id},recipient_id.eq.${auth.user.id}`)
        .order('created_at', { ascending: false }).limit(200);
      if (error) throw error;
      const messages = data ?? [];
      const ids = [...new Set(messages.map(m => m.sender_id === auth.user!.id ? m.recipient_id : m.sender_id))];
      const { data: profiles, error: profilesError } = ids.length
        ? await client.from('profiles').select('id,display_name,avatar_url').in('id', ids)
        : { data: [], error: null };
      if (profilesError) throw profilesError;
      const names = new Map((profiles ?? []).map(p => [p.id, p]));
      const threads = new Map<string, DirectConversation>();
      for (const m of messages) {
        const peerId = m.sender_id === auth.user.id ? m.recipient_id : m.sender_id;
        const peer = names.get(peerId);
        if (!threads.has(peerId)) threads.set(peerId, {
          id: peerId, userId: peerId, userName: peer?.display_name ?? 'مستخدم',
          userAvatar: peer?.avatar_url ? (imageUrl(peer.avatar_url,'profile-avatars')) : '', isOnline: false, lastMessage: m.body,
          lastTime: m.created_at, unreadCount: 0, messages: [],
        });
        const thread = threads.get(peerId)!;
        thread.messages.unshift({
          id: String(m.id), text: m.body,
          bubbleAsset: getStorageAsset('', m.decoration_bubble_url),
          sender: m.sender_id === auth.user.id ? 'me' : 'them',
          timestamp: m.created_at,
        });
        if (m.recipient_id === auth.user.id && !m.read_at) thread.unreadCount++;
      }
      if (active) {
        const refreshed = [...threads.values()];
        const openPeer = openChatThread?.userId;
        if (openPeer) {
          void Promise.resolve(client.rpc('staging_dm_mark_read', { p_peer: openPeer })).then(({ error }) => {
            if (error) throw error;
            setConversations(prev => prev.map(c => c.userId === openPeer ? { ...c, unreadCount: 0 } : c));
          }).catch(error => console.error('Read sync failed:', error));
        }
        setConversations(refreshed);
        setOpenChatThreadState(previous => {
          if (!previous) return null;
          return refreshed.find(thread => thread.userId === previous.userId) ?? previous;
        });
      }
    };
    void loadDirectMessages().catch(error => console.error('DM history load failed:', error));
    const channel = client.channel('staging-my-direct-messages')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, payload => {
        const incoming = payload.new as { sender_id?: string; recipient_id?: string; id?: number };
        if (incoming.recipient_id === currentUser.id && incoming.sender_id !== currentUser.id) {
          window.dispatchEvent(new CustomEvent('totichat:dm-received', {
            detail: { senderId: incoming.sender_id, messageId: incoming.id },
          }));
        }
        void loadDirectMessages().catch(error => console.error('DM refresh failed:', error));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages' }, () => {
        void loadDirectMessages().catch(error => console.error('DM read-status refresh failed:', error));
      }).subscribe();
    const refreshOnReturn = () => {
      if (!document.hidden && navigator.onLine) {
        void loadDirectMessages().catch(error => console.error('DM resume refresh failed:', error));
      }
    };
    window.addEventListener('totichat:dm-refresh', refreshOnReturn);
    window.addEventListener('focus', refreshOnReturn);
    window.addEventListener('online', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    window.addEventListener('totichat:personal-blocks-changed', refreshOnReturn);
    return () => {
      active = false;
      window.removeEventListener('totichat:dm-refresh', refreshOnReturn);
      window.removeEventListener('focus', refreshOnReturn);
      window.removeEventListener('online', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('totichat:personal-blocks-changed', refreshOnReturn);
      void client.removeChannel(channel);
    };
  }, [isLoggedIn, currentUser.id]);

  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) return;
    const check = async () => {
      const peers = [...new Set(conversations.map(c => c.userId))];
      if (openChatThread?.userId && !peers.includes(openChatThread.userId)) peers.push(openChatThread.userId);
      const results = await Promise.all(peers.map(async id => {
        const { data, error } = await stagingBackend!.rpc('staging_presence_online', { p_peer: id });
        return [id, !error && data === true] as const;
      }));
      const statuses = new Map(results);
      setConversations(prev => prev.map(c => ({ ...c, isOnline: statuses.get(c.userId) ?? false })));
      setOpenChatThreadState(prev => prev ? { ...prev, isOnline: statuses.get(prev.userId) ?? false } : null);
    };
    void check();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void check(); }, 20000);
    return () => window.clearInterval(timer);
  }, [isLoggedIn, conversations.length, openChatThread?.userId]);

  const [agencies, setAgencies] = useState<Agency[]>([]);
  // The directory is backed by approved, active agencies from the staging server.
  useEffect(() => {
    if (!isLoggedIn || !stagingBackend) { setAgencies([]); return; }
    let active = true;
    const load = async () => {
      const { data, error } = await stagingBackend!.rpc('phase4_agency_state');
      if (error) throw error;
      if (!active) return;
      const rows = Array.isArray(data?.agencies) ? data.agencies : [];
      setAgencies(rows.filter((a: any) => a.is_active).map((a: any) => ({
        id: String(a.id), agencyId: String(a.public_id ?? ''),
        name: String(a.name || ''), logo: '', rank: 0,
        leaderName: '', leaderAvatar: '', country: '', countryFlag: '',
        memberCount: 0, totalIncome: '0', monthlyScore: '0',
        description: a.kind === 'recharge' ? 'وكالة شحن معتمدة' : 'وكالة مضيفين معتمدة',
        members: [],
      })));
    };
    void load().catch(error => console.error('Agency directory unavailable:', error));
    const onFocus = () => { void load().catch(error => console.error('Agency refresh failed:', error)); };
    document.addEventListener('visibilitychange', onFocus);
    return () => { active = false; document.removeEventListener('visibilitychange', onFocus); };
  }, [isLoggedIn]);
  const [followedRoomHosts, setFollowedRoomHosts] = useState<Set<string>>(new Set());
  const followPendingRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    safeStorage.removeItem('toti_followed_room_hosts_v2');
    followPendingRef.current.clear();
    if (!isLoggedIn || !stagingBackend) {
      setFollowedRoomHosts(new Set());
      return;
    }
    const backend = stagingBackend;
    let active = true;
    const refreshFollows = async () => {
      try {
        const { data, error } = await backend.rpc('staging_my_followed_ids');
        if (error) throw error;
        if (!Array.isArray(data) || !data.every(id => typeof id === 'string')) throw new Error('Invalid follow list');
        // Do not overwrite a follow toggle still being confirmed by the server.
        if (active && followPendingRef.current.size === 0) setFollowedRoomHosts(new Set(data));
      } catch (error) {
        console.error('Failed to load follows:', error);
      }
    };
    void refreshFollows();
    const onVisible = () => { if (document.visibilityState === 'visible') void refreshFollows(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('totichat:follows-changed', refreshFollows);
    return () => { active = false; document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('totichat:follows-changed', refreshFollows); };
  }, [isLoggedIn, currentUser.id]);
  // Financial history must originate from the server ledger, not localStorage.
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  useEffect(() => {
    safeStorage.removeItem('toti_transactions');
    safeStorage.removeItem('toti_transactions_v2');
    if (!isLoggedIn) setTransactions([]);
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) return;
    let active = true;
    let requestId = 0;
    const refreshLedger = async () => {
      const currentRequest = ++requestId;
      try {
        const entries = await fetchMyLedger();
        if (active && currentRequest === requestId) setTransactions(entries);
      } catch (error) {
        console.error('Failed to fetch real wallet ledger:', error);
        // Keep the last verified ledger on transient network errors.
      }
    };
    void refreshLedger();
    window.addEventListener('totichat:wallet-changed', refreshLedger);
    const onFocus = () => { void refreshLedger(); };
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('totichat:wallet-changed', refreshLedger);
      window.removeEventListener('focus', onFocus);
    };
  }, [isLoggedIn]);

  const [activeGiftAnimation, setActiveGiftAnimation] = useState<GiftAnimationPayload | null>(null);
  const pendingGiftAnimations = useRef<GiftAnimationPayload[]>([]);
  const activeGiftAnimationRef = useRef<GiftAnimationPayload | null>(null);

  // Modals
  const [openGiftStore, setOpenGiftStore] = useState(false);
  const [openRechargeModal, setOpenRechargeModal] = useState(false);
  const [openLevelsModal, setOpenLevelsModal] = useState(false);
  const [levelsModalTab, setLevelsModalTab] = useState<'wealth' | 'charm' | 'games' | 'room'>('wealth');
  const [openVipModal, setOpenVipModal] = useState(false);
  const [vipModalInitialPopup, setVipModalInitialPopup] = useState<'badge' | 'headframe' | 'mic' | 'nickname' | null>(null);
  const [openAgencyModal, setOpenAgencyModal] = useState(false);
  const [openEditProfileModal, setOpenEditProfileModal] = useState(false);
  const [openSearchModal, setOpenSearchModal] = useState(false);
  const [openStorageModal, setOpenStorageModal] = useState(false);
  const [storageTab, setStorageTab] = useState<'store' | 'bag'>('store');
  // Ownership comes exclusively from Supabase, not device-local sample data.
  const [bagItems, setBagItems] = useState<BagItem[]>([]);
  const [equippedFrame, setEquippedFrame] = useState<string>('');
  const [equippedBubble, setEquippedBubble] = useState<string>('');
  const [equippedEntrance, setEquippedEntrance] = useState<string>('');
  const [equippedMount, setEquippedMount] = useState<string>('');

  useEffect(() => {
    const client = stagingBackend;
    setBagItems([]);
    setEquippedFrame('');
    setEquippedBubble('');
    setEquippedEntrance('');
    setEquippedMount('');
    if (!client || !currentUser.id) return;
    let live = true;
    let latestRequest = 0;
    const refreshBag = async () => {
      const request = ++latestRequest;
      const { data, error } = await client
        .from('store_ownership')
        .select('item_id,equipped,expires_at,store_catalog(name,category,preview_url,presentation)')
        .eq('user_id', currentUser.id);
      if (error) { console.warn('Store inventory refresh failed', error); return; }
      if (!live || request !== latestRequest) return;
      const rows: BagItem[] = (data ?? []).flatMap(row => {
        if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return [];
        const catalog = Array.isArray(row.store_catalog) ? row.store_catalog[0] : row.store_catalog;
        const category = catalog && getStorageCategory(catalog.category);
        if (!category || (category === 'cards' && catalog.presentation?.kind !== 'cp_invitation')) return [];
        return [{
          id: row.item_id,
          name: catalog.name,
          category,
          assetUrl: getStorageAsset(row.item_id, catalog.preview_url),
          expiry: row.expires_at ? new Date(row.expires_at).toLocaleDateString('ar-IQ-u-nu-latn') : 'دائم',
          isEquipped: Boolean(row.equipped),
        }];
      });
      setBagItems(rows);
      setEquippedFrame(rows.find(i => i.category === 'frames' && i.isEquipped)?.id || '');
      setEquippedBubble(rows.find(i => i.category === 'bubbles' && i.isEquipped)?.id || '');
      setEquippedEntrance(rows.find(i => i.category === 'entrances' && i.isEquipped)?.id || '');
      setEquippedMount(rows.find(i => i.category === 'mounts' && i.isEquipped)?.id || '');
    };
    void refreshBag();
    const onRefresh = () => { void refreshBag(); };
    const expiryRefresh = window.setInterval(onRefresh, 30000);
    window.addEventListener('totichat:inventory-changed', onRefresh);
    const channel = client.channel('inventory-' + currentUser.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_ownership', filter: 'user_id=eq.' + currentUser.id }, onRefresh)
      .subscribe();
    return () => {
      live = false;
      window.clearInterval(expiryRefresh);
      window.removeEventListener('totichat:inventory-changed', onRefresh);
      void client.removeChannel(channel);
    };
  }, [currentUser.id]);

  const changeEquippedItem = async (item: BagItem, equipped: boolean) => {
    if (!stagingBackend || !currentUser.id || !bagItems.some(i => i.id === item.id)) return false;
    const { error } = await stagingBackend.rpc('phase3_equip_store', {
      p_item_id: item.id,
      p_equipped: equipped,
    });
    if (error) {
      console.error('Server equip rejected', error);
      return false;
    }
    window.dispatchEvent(new Event('totichat:inventory-changed'));
    return true;
  };
  const equipBagItem = (item: BagItem) => changeEquippedItem(item, true);
  const unequipBagItem = (item: BagItem) => changeEquippedItem(item, false);
  const [openHonorModal, setOpenHonorModal] = useState(false);
  const [openSettingsModal, setOpenSettingsModal] = useState(false);
  const [openCreateRoomModal, setOpenCreateRoomModal] = useState(false);
  const [openReportModal, setOpenReportModal] = useState(false);
  const [openLanguageModal, setOpenLanguageModal] = useState(false);
  const [language, setLanguageState] = useState<Language>(() => {
    return (safeStorage.getItem('toti_language') as Language) || 'ar';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    safeStorage.setItem('toti_language', lang);
    if (typeof document !== 'undefined') {
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      document.documentElement.lang = lang;
      if (document.body) {
        document.body.dir = lang === 'ar' ? 'rtl' : 'ltr';
      }
    }
  };

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
      document.documentElement.lang = language;
      if (document.body) {
        document.body.dir = language === 'ar' ? 'rtl' : 'ltr';
      }
    }
  }, [language]);

  const t = translations[language] || translations.ar;
  const isRtl = language === 'ar';

  const [agencyMemberCount, setAgencyMemberCount] = useState<number>(() => {
    const saved = safeStorage.getItem('toti_agency_member_count');
    if (saved !== null) {
      const num = parseInt(saved, 10);
      if (!isNaN(num) && num >= 0) return num;
    }
    return 4; // default initial agency members
  });

  useEffect(() => {
    safeStorage.setItem('toti_agency_member_count', String(agencyMemberCount));
  }, [agencyMemberCount]);

  const [openInviteModal, setOpenInviteModal] = useState(false);
  const [openInternalProfileModal, setOpenInternalProfileModal] = useState(false);
  const [openWealthLeaderboardModal, setOpenWealthLeaderboardModal] = useState(false);
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<RankingPeriod>('daily');
  const [leaderboardTab, setLeaderboardTab] = useState<'wealth' | 'charm' | 'room'>('wealth');
  const [internalProfileUser, setInternalProfileUser] = useState<UserProfile | null>(null);
  const [selectedGiftReceiver, setSelectedGiftReceiver] = useState<{ id: string; name: string; avatar?: string } | null>(null);

  const openProfileForUser = (user: Partial<UserProfile> | { id: string; name: string; avatar?: string }) => {
    sounds.playClick();
    if (user.id === currentUser.id || user.id === '1') {
      setInternalProfileUser(currentUser);
      setOpenInternalProfileModal(true);
      return;
    }
    if (!user.id) {
      alert('تعذر فتح الملف الشخصي لأن معرّف الحساب غير متاح.');
      return;
    }
    const fullUser: UserProfile = {
      id: user.id,
      name: user.name || 'مستخدم توتي',
      nickname: (user as UserProfile).nickname || user.name || 'مستخدم توتي',
      avatar: user.avatar || '',
      country: (user as UserProfile).country || '',
      countryCode: (user as UserProfile).countryCode || '',
      countryFlag: (user as UserProfile).countryFlag || '',
      vipLevel: (user as UserProfile).vipLevel ?? 0,
      vipExpiry: (user as UserProfile).vipExpiry || '',
      wealthLevel: (user as UserProfile).wealthLevel ?? 0,
      wealthExp: (user as UserProfile).wealthExp ?? 0,
      charmLevel: (user as UserProfile).charmLevel ?? 0,
      charmExp: (user as UserProfile).charmExp ?? 0,
      coins: (user as UserProfile).coins ?? 0,
      diamonds: (user as UserProfile).diamonds ?? 0,
      hearts: (user as UserProfile).hearts ?? 0,
      friendsCount: (user as UserProfile).friendsCount ?? 0,
      followersCount: (user as UserProfile).followersCount ?? 0,
      followingCount: (user as UserProfile).followingCount ?? 0,
      fansCount: (user as UserProfile).fansCount ?? 0,
      visitorsCount: (user as UserProfile).visitorsCount ?? 0,
      gender: (user as UserProfile).gender || '',
      birthdate: (user as UserProfile).birthdate || '',
      bio: (user as UserProfile).bio || '',
      album: (user as UserProfile).album || [
        ...(user.avatar ? [user.avatar] : []),
      ],
      agencyName: (user as UserProfile).agencyName || '',
      agencyRole: (user as UserProfile).agencyRole || '',
    };

    setInternalProfileUser(fullUser);
    setOpenInternalProfileModal(true);
  };

  // Each room entry starts a fresh visible chat session. Do not erase shared server history.
  const chatSessionRef = useRef<{roomId:string;since:string}|null>(null);
  if (!activeRoom) {
    chatSessionRef.current = null;
  } else if (chatSessionRef.current?.roomId !== activeRoom.id) {
    chatSessionRef.current = {roomId:activeRoom.id,since:new Date().toISOString()};
  }
  // Live room messages stream
  const [roomMessages, setRoomMessages] = useState<Record<string, ChatMessage[]>>({});
  useEffect(() => {
    if (!isLoggedIn || !activeRoom) {
      setRoomMessages({});
      return;
    }
    // Clear the previous room immediately; the subscription effect owns all reads.
    setRoomMessages({ [activeRoom.id]: [] });
  }, [isLoggedIn, activeRoom?.id]);

  useEffect(() => {
    if (!isLoggedIn || !activeRoom || !stagingBackend) return;
    const roomId = activeRoom.id;
    let active = true;
    let refreshing = false;
    let refreshAgain = false;
    const refresh = async () => {
      if (refreshing) {
        refreshAgain = true;
        return;
      }
      refreshing = true;
      try {
        do {
          refreshAgain = false;
          try {
            const messages = await fetchRealRoomMessages(roomId, chatSessionRef.current?.roomId === roomId ? chatSessionRef.current.since : new Date().toISOString());
            if (active) setRoomMessages(prev => ({ ...prev, [roomId]: messages }));
          } catch (error) {
            if (active) console.error('Room message refresh failed:', error);
          }
        } while (active && refreshAgain);
      } finally {
        refreshing = false;
      }
    };
    // Use the same serialized refresh path for initial load and live updates.
    void refresh();
    const client = stagingBackend;
    let recoveryTimer: number | undefined;
    const stopRecovery = () => {
      if (recoveryTimer !== undefined) window.clearInterval(recoveryTimer);
      recoveryTimer = undefined;
    };
    const startRecovery = () => {
      if (!active || recoveryTimer !== undefined) return;
      void refresh();
      recoveryTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine) void refresh();
      }, 15000);
    };
    const channel = client.channel('room-messages-' + roomId)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'gift_events', filter: 'room_id=eq.' + roomId,
      }, () => { void refresh(); })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'room_messages',
        filter: 'room_id=eq.' + roomId,
      }, () => { void refresh(); })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          stopRecovery();
          void refresh();
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.error('Room message realtime subscription:', status);
          startRecovery();
        }
      });
    const refreshOnForeground = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const refreshOnReconnect = () => { void refresh(); };
    const refreshAfterSend = (event: Event) => {
      if ((event as CustomEvent<string>).detail === roomId) void refresh();
    };
    window.addEventListener('totichat:room-gift-confirmed', refreshAfterSend);
    window.addEventListener('totichat:room-message-sent', refreshAfterSend);
    window.addEventListener('totichat:room-message-refresh', refreshAfterSend);
    window.addEventListener('focus', refreshOnForeground);
    window.addEventListener('online', refreshOnReconnect);
    document.addEventListener('visibilitychange', refreshOnForeground);
    return () => {
      active = false;
      stopRecovery();
      window.removeEventListener('totichat:room-gift-confirmed', refreshAfterSend);
      window.removeEventListener('totichat:room-message-sent', refreshAfterSend);
      window.removeEventListener('totichat:room-message-refresh', refreshAfterSend);
      window.removeEventListener('focus', refreshOnForeground);
      window.removeEventListener('online', refreshOnReconnect);
      document.removeEventListener('visibilitychange', refreshOnForeground);
      void client.removeChannel(channel);
    };
  }, [isLoggedIn, activeRoom?.id]);

  const resolveRoomAvatars = async <T extends {avatar_url?:string|null}>(members:T[]):Promise<(T & {resolvedAvatar:string})[]> =>
    members.map(member=>({...member,resolvedAvatar:imageUrl(member.avatar_url,'profile-avatars')}));
  useEffect(() => {
    if (!isLoggedIn || !activeRoom || !stagingBackend) return;
    const roomId = activeRoom.id;
    const roomClient = stagingBackend;
    const hostId = activeRoom.hostId;
    let alive = true;
    let loading = false;
    let pending = false;
    let confirmedMember = false;
    let previousVipRoomMemberIds: Set<string> | null = null;
    const refreshRoster = async () => {
      if (loading) { pending = true; return; }
      loading = true;
      try {
        do {
          pending = false;
          const reservationVersion = seatReservationVersion.current;
          const members = await resolveRoomAvatars(await fetchRoomVisualMembers(roomId));
          const hostMember = members.find(member => member.user_id === hostId);
          const { data: hostProfile } = !hostMember && hostId
            ? await roomClient.from('profiles').select('display_name,avatar_url').eq('id', hostId).maybeSingle()
            : { data: null };
          const hostName = hostMember?.display_name ?? hostProfile?.display_name;
          const hostAvatar = hostMember?.resolvedAvatar ?? (hostProfile ? imageUrl(hostProfile.avatar_url) : undefined);
          const rawMembers = await fetchRoomMembers(roomId);
          const moderatorMutedIds = new Set(rawMembers.filter(m => m.moderation_muted).map(m => m.user_id));
          const { data: moderatorIds, error: moderatorsError } = await roomClient.rpc('totichat_room_moderator_ids', { p_room_id: roomId });
          if (!alive) return;
          if (reservationVersion !== seatReservationVersion.current) {
            pending = true;
            continue;
          }
          const currentVipRoomMemberIds = new Set(members.map(member => member.user_id));
          for (const member of members) {
            const newArrival = previousVipRoomMemberIds
              ? member.user_id !== currentUser.id && !previousVipRoomMemberIds.has(member.user_id)
              : member.user_id === currentUser.id;
            const vipLevel = Number(member.vip_level);
            if (newArrival && hasVipEntrance(vipLevel)) {
              window.dispatchEvent(new CustomEvent('totichat:vip-room-entry', {
                detail: { roomId, userId: member.user_id, name: member.display_name, vipLevel },
              }));
            }
          }
          previousVipRoomMemberIds = currentVipRoomMemberIds;
          if (moderatorsError) console.error('Room moderator roster refresh failed:', moderatorsError);
          const mine = members.find(m => m.user_id === currentUser.id);
          if (!mine && confirmedMember) {
            // The server removed this participant (kick/ban), including while
            // the room is minimized. Invalidate any pending room transition so
            // an older join response cannot reopen the removed room.
            ++roomTransitionVersion.current;
            pendingGiftAnimations.current = [];
            activeGiftAnimationRef.current = null;
            setActiveGiftAnimation(null);
            setActiveRoom(prev => prev?.id === roomId ? null : prev);
            setIsRoomMinimized(false);
            setMyMicMuted(false);
            break;
          }
          if (mine) {
            confirmedMember = true;
            setMyMicMuted(mine.is_muted);
          }
          setActiveRoom(prev => {
            if (!prev || prev.id !== roomId) return prev;
            return {
              ...prev,
              hostName: hostName ?? prev.hostName,
              hostAvatar: hostAvatar ?? prev.hostAvatar,
              listenersCount: members.length,
              moderatorIds: !moderatorsError && Array.isArray(moderatorIds) ? moderatorIds : prev.moderatorIds,
              memberAvatars: members.map(m => m.resolvedAvatar || (m.user_id === currentUser.id ? currentUser.avatar : '')).filter((avatar): avatar is string => Boolean(avatar)),
              activeMicCount: members.filter(m => m.seat_no != null).length,
              seats: prev.seats.map(seat => {
                const member = members.find(m => m.seat_no === seat.seatNumber);
                return {
                  ...seat,
                  user: member ? {
                    ...(member.user_id === currentUser.id ? currentUser : makeEmptyUser()),
                    id: member.user_id,
                    name: member.display_name,
                    nickname: member.display_name,
                    vipLevel: member.vip_level ?? 0,
                    avatar: member.resolvedAvatar || (member.user_id === currentUser.id ? currentUser.avatar : '') || '',
                  } : null,
                  isMuted: member?.is_muted ?? true,
                  isModeratorMuted: member ? moderatorMutedIds.has(member.user_id) : false,
                  isSpeaking: false,
                };
              }),
            };
          });
        } while (alive && pending);
      } catch (error) {
        console.error('Room roster realtime refresh failed:', error);
      } finally { loading = false; }
    };
    // Seat locks are stored separately from room_members. Read a server-authoritative
    // snapshot so every participant sees the same lock state, including after reconnect.
    let lockRefreshInFlight = false;
    const refreshSeatLocks = async () => {
      if (!alive || lockRefreshInFlight) return;
      lockRefreshInFlight = true;
      try {
        const { data, error } = await roomClient.rpc('totichat_room_locked_seats', { p_room_id: roomId });
        if (error) throw error;
        if (!alive || !Array.isArray(data)) return;
        const locked = new Set<number>(data.filter((value: unknown): value is number =>
          typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 15));
        setActiveRoom(prev => prev?.id !== roomId ? prev : {
          ...prev,
          seats: prev.seats.map(seat => ({ ...seat, isLocked: locked.has(seat.seatNumber) })),
        });
      } catch (error) {
        console.error('Room seat locks refresh failed:', error);
      } finally { lockRefreshInFlight = false; }
    };
    void refreshSeatLocks();
    const seatLockTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void refreshSeatLocks();
    }, 5000);
    const client = stagingBackend;
    let recoveryTimer: number | undefined;
    const stopRecovery = () => {
      if (recoveryTimer !== undefined) window.clearInterval(recoveryTimer);
      recoveryTimer = undefined;
    };
    const startRecovery = () => {
      if (recoveryTimer !== undefined || !alive) return;
      void refreshRoster();
      recoveryTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine) void refreshRoster();
      }, 15000);
    };
    const channel = client.channel('room-roster-' + roomId)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'room_members',
        filter: 'room_id=eq.' + roomId,
      }, () => { void refreshRoster(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_seat_locks', filter: 'room_id=eq.' + roomId }, () => { void refreshSeatLocks(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' },
        () => { void refreshRoster(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vip_entitlements' },
        () => { void refreshRoster(); })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          stopRecovery();
          void refreshRoster();
          void refreshSeatLocks();
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.error('Room roster realtime subscription:', status);
          startRecovery();
        }
      });
    const refreshOnForeground = () => {
      if (document.visibilityState === 'visible') { void refreshRoster(); void refreshSeatLocks(); }
    };
    const refreshOnReconnect = () => { void refreshRoster(); void refreshSeatLocks(); };
    const refreshAfterSeatChange = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== roomId) return;
      void refreshRoster();
      void refreshSeatLocks();
    };
    // Moderator role changes may not be part of the published realtime tables.
    const roleRefreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void refreshRoster();
    }, 5000);
    const refreshAfterModeration = (event: Event) => {
      if ((event as CustomEvent<string>).detail === roomId) void refreshRoster();
    };
    window.addEventListener('totichat:room-moderators-changed', refreshAfterModeration);
    window.addEventListener('totichat:room-seat-changed', refreshAfterSeatChange);
    window.addEventListener('focus', refreshOnForeground);
    window.addEventListener('online', refreshOnReconnect);
    document.addEventListener('visibilitychange', refreshOnForeground);
    return () => {
      alive = false;
      stopRecovery();
      window.clearInterval(seatLockTimer);
      window.clearInterval(roleRefreshTimer);
      window.removeEventListener('totichat:room-moderators-changed', refreshAfterModeration);
      window.removeEventListener('totichat:room-seat-changed', refreshAfterSeatChange);
      window.removeEventListener('focus', refreshOnForeground);
      window.removeEventListener('online', refreshOnReconnect);
      document.removeEventListener('visibilitychange', refreshOnForeground);
      void client.removeChannel(channel);
    };
  }, [isLoggedIn, activeRoom?.id, currentUser.id]);

  // Never persist a mutable copy of balances, roles or identity in localStorage.
  useEffect(() => {
    safeStorage.removeItem('toti_user_v6_313');
  }, []);

  const updateUserProfile = (updates: Partial<UserProfile>): void => {
    const allowed = new Set(['name', 'nickname', 'bio', 'avatar']);
    if (Object.keys(updates).some(key => !allowed.has(key))) {
      alert('هذه البيانات لا يمكن تعديلها من التطبيق.');
      return;
    }
    // Avatar URLs are temporary signed display URLs, never persistent storage paths.
    // Upload handlers already saved the canonical path via uploadMyAvatar().
    // Applying a signed URL to the profile row breaks the image on reload.
    if (updates.avatar !== undefined) {
      setCurrentUser(prev => ({ ...prev, ...updates }));
      window.dispatchEvent(new Event('totichat:profile-changed'));
      return;
    }
    const fields: { display_name?: string; bio?: string; avatar_url?: string | null } = {};
    if (updates.name !== undefined || updates.nickname !== undefined) {
      fields.display_name = updates.name ?? updates.nickname;
    }
    if (updates.bio !== undefined) fields.bio = updates.bio;
    if (updates.avatar !== undefined) fields.avatar_url = updates.avatar || null;
    void saveProfileChanges(fields).then(async profile => {
      const { data, error } = await stagingBackend!.auth.getUser();
      if (error || data.user?.id !== profile.id) return;
      const avatar = profile.avatar_url ? await getMyAvatarUrl(profile.avatar_url) : '';
      setCurrentUser(prev => {
        if (prev.id && prev.id !== profile.id) return prev;
        return {
          ...prev,
          id: profile.id,
          name: profile.display_name,
          nickname: profile.display_name,
          bio: profile.bio,
          avatar,
        };
      });
      window.dispatchEvent(new Event('totichat:profile-changed'));
    }).catch(error => {
      console.error('Profile update rejected:', error);
      alert('تعذر حفظ الملف الشخصي. تحقق من البيانات والاتصال.');
    });
  };

  const roomTransitionVersion = useRef(0);
  // Serialize membership writes: an old join/leave must not finish after a newer
  // room transition and silently change server membership behind the current UI.
  const membershipTransitionQueue = useRef<Promise<void>>(Promise.resolve());
  const queueMembershipTransition = (operation: () => Promise<void>): Promise<void> => {
    const next = membershipTransitionQueue.current.catch(() => {}).then(operation);
    membershipTransitionQueue.current = next.catch(() => {});
    return next;
  };
  const enterRoom = (roomId: string, newlyCreatedRoom?: VoiceRoom, pin?: string): void => {
    const room = newlyCreatedRoom?.id === roomId ? newlyCreatedRoom : rooms.find(r => r.id === roomId);
    if (!room) return;
    if (pin === undefined) setPinEntry(undefined);
    else setPinEntry({ room, busy: true });
    const transition = ++roomTransitionVersion.current;
    void queueMembershipTransition(async () => {
      if (transition !== roomTransitionVersion.current) return;
      // Switch membership transactionally: retain the current room when the target
      // rejects entry, and never activate two room audio sessions in the UI.
      const previousRoomId = activeRoom?.id;
      if (previousRoomId === roomId) return;
      await joinRoomMembership(roomId, pin);
      if (previousRoomId && previousRoomId !== roomId) {
        try {
          await leaveRoomMembership(previousRoomId);
        } catch (error) {
          // Roll back the newly joined room if leaving the old one fails.
          try { await leaveRoomMembership(roomId); } catch (rollbackError) {
            console.error('Room switch rollback failed:', rollbackError);
          }
          throw error;
        }
      }
    }).then(async () => {
      if (transition !== roomTransitionVersion.current) return;
      setPinEntry(undefined);
      setActiveRoom(room);
      setIsRoomMinimized(false);
      setMyMicMuted(true);
      let members: (RoomVisualMember & { resolvedAvatar: string })[];
      try {
        members = await resolveRoomAvatars(await fetchRoomVisualMembers(roomId));
      } catch (firstError) {
        if (transition !== roomTransitionVersion.current) return;
        console.warn('Retrying room member visuals after transient failure:', firstError);
        try {
          members = await resolveRoomAvatars(await fetchRoomVisualMembers(roomId));
        } catch (error) {
          if (transition === roomTransitionVersion.current) {
            console.error('Room membership visuals unavailable after retry:', error);
            alert('تم دخول الغرفة، لكن تعذر تحديث المقاعد والأعضاء. حاول تحديث الغرفة.');
          }
          return;
        }
      }
      if (transition !== roomTransitionVersion.current) return;
      const mine = members.find(m => m.user_id === currentUser.id);
      if (mine) setMyMicMuted(mine.is_muted);
      setActiveRoom(prev => {
        if (prev?.id !== roomId) return prev;
        return {
          ...prev,
          listenersCount: members.length,
          memberAvatars: members.map(m => m.resolvedAvatar || (m.user_id === currentUser.id ? currentUser.avatar : '')).filter((avatar): avatar is string => Boolean(avatar)),
          activeMicCount: members.filter(m => m.seat_no !== null).length,
          seats: prev.seats.map(seat => {
            const member = members.find(m => m.seat_no === seat.seatNumber);
            return {
              ...seat,
              user: member ? {
                ...(member.user_id === currentUser.id ? currentUser : makeEmptyUser()),
                id: member.user_id,
                name: member.display_name,
                nickname: member.display_name,
                    vipLevel: member.vip_level ?? 0,
                avatar: member.resolvedAvatar || (member.user_id === currentUser.id ? currentUser.avatar : '') || '',
                coins: 0,
                diamonds: 0,
                isSuperAdmin: false,
                isRechargeAgent: false,
                permissions: [],
              } : null,
              isMuted: member?.is_muted ?? true,
              isSpeaking: false,
            };
          }),
        };
      });
    }).catch(error => {
      if (transition !== roomTransitionVersion.current) return;
      const joinError = error as { code?: string; message?: string; wait?: number } | null;
      const reason = joinError?.message ?? '';
      if (reason.includes('ROOM_PIN_REQUIRED')) { setPinEntry({room}); return; }
      if (reason === 'ROOM_PIN_WRONG' || reason === 'ROOM_PIN_WAIT') {
        const wait = joinError?.wait ? ' انتظر ' + joinError.wait + ' ثانية.' : '';
        setPinEntry({ room, error: (reason === 'ROOM_PIN_WRONG' ? 'رمز الدخول غير صحيح.' : 'محاولات كثيرة.') + wait });
        return;
      }
      if (pin !== undefined) {
        setPinEntry(undefined);
      }
      console.error('Room join or membership fetch failed:', error);
      const banned = joinError?.message?.includes('ROOM_BANNED') === true;
      if (banned) {
        const wantsAppeal = window.confirm('أنت محظور من هذه الغرفة. هل تريد تقديم اعتراض إلى مالك الغرفة؟');
        if (wantsAppeal) {
          const appealReason = window.prompt('اكتب سبب الاعتراض (10 أحرف على الأقل):');
          if (!appealReason || appealReason.trim().length < 10 || appealReason.trim().length > 1500) {
            alert('لم يُرسل الاعتراض. يجب أن يكون السبب بين 10 و1500 حرف.');
          } else if (!stagingBackend) {
            alert('الخادم غير متصل؛ تعذر إرسال الاعتراض.');
          } else {
            void (async () => {
              try {
                const { data, error: appealError } = await stagingBackend.rpc('phase2_room_ban_appeal_action', {
                  p_action: 'submit', p_room_id: roomId, p_reason: appealReason.trim(),
                  p_request_id: crypto.randomUUID(),
                });
                if (appealError) throw appealError;
                const appeal = data as { appealId?: string; status?: string } | null;
                const appealId = appeal?.appealId;
                if (!appealId) throw new Error('لم يؤكد الخادم رقم الاعتراض');
                if (appeal.status === 'owner_rejected' && window.confirm('رفض مالك الغرفة الاعتراض. هل تريد تصعيده إلى إدارة TotiChat؟')) {
                  const { data: escalation, error: escalationError } = await stagingBackend.rpc('phase2_room_ban_appeal_action', {
                    p_action: 'escalate', p_appeal_id: appealId, p_request_id: crypto.randomUUID(),
                  });
                  if (escalationError) throw escalationError;
                  if ((escalation as { status?: string } | null)?.status !== 'escalated') throw new Error('لم يؤكد الخادم التصعيد');
                  alert(`تم تصعيد الاعتراض إلى إدارة TotiChat. رقم الاعتراض: ${appealId}`);
                  return;
                }
                if (appeal.status === 'owner_rejected') {
                  alert(`رفض مالك الغرفة الاعتراض. أعد محاولة الدخول إلى الغرفة لاحقاً لتصعيده. الرقم: ${appealId}`);
                  return;
                }
                alert(`تم تسجيل الاعتراض وإحالته إلى مالك الغرفة. رقم الاعتراض: ${appealId}`);
              } catch (appealError) {
                console.error('Room ban appeal failed:', appealError);
                alert('تعذر تسجيل الاعتراض. تأكد من أنك تستخدم الحساب المحظور في هذه الغرفة.');
              }
            })();
          }
        }
      } else if (joinError?.message === 'room is private') {
        alert('هذه الغرفة مغلقة. تأكد من وجود صلاحية دخول أو اشتراك VIP12 فعّال.');
      } else if (joinError?.message === 'ROOM_ACCESS_DENIED') {
        alert('لا يمكن الدخول إلى هذه الغرفة بسبب قيود الوصول الحالية.');
      } else {
        alert('تعذر تأكيد دخول الغرفة من الخادم.');
      }
    });
  };

  const leaveRoom = (): void => {
    if (!activeRoom) return;
    const roomId = activeRoom.id;
    const transition = ++roomTransitionVersion.current;
    void queueMembershipTransition(async () => {
      if (transition !== roomTransitionVersion.current) return;
      await leaveRoomMembership(roomId);
    }).then(() => {
      if (transition !== roomTransitionVersion.current) return;
      pendingGiftAnimations.current = [];
      activeGiftAnimationRef.current = null;
      setActiveGiftAnimation(null);
      setActiveRoom(prev => prev?.id === roomId ? null : prev);
      setIsRoomMinimized(false);
      setMyMicMuted(false);
    }).catch(error => {
      if (transition !== roomTransitionVersion.current) return;
      console.error('Room leave failed:', error);
      alert('تعذر تأكيد مغادرة الغرفة.');
    });
  };

  // Seat reservations and moderation require authenticated server operations.
  const seatReservationPendingRef = useRef(false);
  const seatReleasePendingRef = useRef(false);
  const takeSeat = (seatNumber: number): void => {
    if (!activeRoom || seatReservationPendingRef.current || seatReleasePendingRef.current || micUpdatePendingRef.current) return;
    seatReservationPendingRef.current = true;
    const roomId = activeRoom.id;
    const transitionAtStart = roomTransitionVersion.current;
    void reserveSeat(roomId, seatNumber).catch(async error => {
      // Membership can expire while a room remains open; rejoin once and retry.
      const reason = error instanceof Error ? error.message.toLowerCase() : '';
      if (!reason.includes('join room first') && !reason.includes('not a room member')) throw error;
      if (activeRoom?.id !== roomId || roomTransitionVersion.current !== transitionAtStart) throw new Error('Room changed during seat reservation');
      await queueMembershipTransition(async () => {
        if (roomTransitionVersion.current !== transitionAtStart) return;
        await joinRoomMembership(roomId);
      });
      if (roomTransitionVersion.current !== transitionAtStart) throw new Error('Room changed during seat reservation');
      return reserveSeat(roomId, seatNumber);
    }).then(() => {
      if (roomTransitionVersion.current !== transitionAtStart) return;
      seatReservationVersion.current += 1;
      setMyMicMuted(true);
      window.dispatchEvent(new CustomEvent('totichat:room-seat-changed', { detail: roomId }));
      setActiveRoom(prev => {
        if (prev?.id !== roomId) return prev;
        return {
          ...prev,
          seats: prev.seats.map(seat => ({
            ...seat,
            // A reservation response may race with roster refresh. Never keep
            // this account on its previous seat after the confirmed move.
            user: seat.seatNumber === seatNumber ? currentUser :
              seat.user?.id === currentUser.id ? null : seat.user,
            isMuted: seat.seatNumber === seatNumber || seat.user?.id === currentUser.id
              ? true : seat.isMuted,
            // A move does not remove an administrative mute. The roster refresh
            // remains authoritative for moderation restrictions.
            isModeratorMuted: seat.seatNumber === seatNumber
              ? prev.seats.some(previous => previous.user?.id === currentUser.id && previous.isModeratorMuted)
              : seat.user?.id === currentUser.id ? false : seat.isModeratorMuted,
            isSpeaking: false,
          })),
        };
      });
    }).catch(error => {
      if (roomTransitionVersion.current !== transitionAtStart) return;
      console.error('Seat reservation failed:', error);
      const reason = error instanceof Error ? error.message.toLowerCase() : '';
      alert(reason.includes('seat locked') ? 'هذا المقعد مقفول من إدارة الغرفة.' :
        reason.includes('occupied') ? 'هذا المقعد مشغول، اختر مقعداً آخر.' :
        reason.includes('join room first') ? 'عضويتك بالغرفة غير متزامنة. اخرج وادخل الغرفة مجدداً.' :
        'تعذر حجز المقعد من الخادم. ' + (error instanceof Error ? error.message : ''));
    }).finally(() => {
      seatReservationPendingRef.current = false;
      // A timeout does not prove the server rejected the seat write. Re-read
      // authoritative membership after success or failure, including reconnects.
      if (roomTransitionVersion.current === transitionAtStart && navigator.onLine) {
        window.dispatchEvent(new CustomEvent('totichat:room-seat-changed', { detail: roomId }));
      }
    });
  };

  const leaveSeat = (_seatNumber: number): void => {
    if (!activeRoom || seatReservationPendingRef.current || seatReleasePendingRef.current) return;
    seatReleasePendingRef.current = true;
    const roomId = activeRoom.id;
    const transitionAtStart = roomTransitionVersion.current;
    void releaseMySeat(roomId).then(() => {
      if (roomTransitionVersion.current !== transitionAtStart) return;
      window.dispatchEvent(new CustomEvent('totichat:room-seat-changed', { detail: roomId }));
      setActiveRoom(prev => prev?.id === roomId ? {
        ...prev,
        seats: prev.seats.map(seat => seat.user?.id === currentUser.id
          ? { ...seat, user: null, isSpeaking: false } : seat),
      } : prev);
      setMyMicMuted(true);
    }).catch(error => {
      if (roomTransitionVersion.current !== transitionAtStart) return;
      console.error('Seat release failed:', error);
      alert('تعذر مغادرة المقعد. حاول مجدداً.');
    }).finally(() => {
      seatReleasePendingRef.current = false;
      // The release may have committed despite a lost response; reconcile
      // with the server instead of trusting the local seat state.
      if (roomTransitionVersion.current === transitionAtStart && navigator.onLine) {
        window.dispatchEvent(new CustomEvent('totichat:room-seat-changed', { detail: roomId }));
      }
    });
  };

  const pendingSeatLocksRef = useRef<Set<string>>(new Set());
  const toggleLockSeat = (seatNumber: number): void => {
    if (!activeRoom || !stagingBackend || !Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > 15) return;
    const roomId = activeRoom.id;
    if (activeRoom.hostId !== currentUser.id && !activeRoom.moderatorIds?.includes(currentUser.id)) {
      alert('قفل المقاعد متاح لمالك الغرفة والمشرف فقط.');
      return;
    }
    const requestKey = roomId + ':' + seatNumber;
    if (pendingSeatLocksRef.current.has(requestKey)) return;
    pendingSeatLocksRef.current.add(requestKey);
    void (async () => {
      if (activeRoom.hostId !== currentUser.id) {
        const { data: moderators, error: roleError } = await stagingBackend.rpc('totichat_room_moderator_ids', { p_room_id: roomId });
        if (roleError || !Array.isArray(moderators) || !moderators.includes(currentUser.id)) {
          window.dispatchEvent(new CustomEvent('totichat:room-moderators-changed', { detail: roomId }));
          throw new Error('ROOM_MODERATOR_PERMISSION_REVOKED');
        }
      }
      return stagingBackend.rpc('phase2_room_toggle_seat_lock', {
        p_room_id: roomId, p_seat: seatNumber,
      });
    })().then(({ data, error }) => {
      if (error || typeof data !== 'boolean') throw error ?? new Error('Lock not confirmed');
      window.dispatchEvent(new CustomEvent('totichat:room-seat-changed', { detail: roomId }));
      setActiveRoom(prev => prev?.id !== roomId ? prev : ({
        ...prev,
        seats: prev.seats.map(seat => seat.seatNumber === seatNumber
          ? { ...seat, isLocked: data } : seat),
      }));
    }).catch(error => {
      console.error('Seat lock failed:', error);
      const reason = error instanceof Error ? error.message : '';
      alert(reason.includes('ROOM_MODERATOR_PERMISSION_REVOKED') || reason.includes('permission required')
        ? 'تم سحب صلاحية الإشراف. لم يتم تغيير قفل المقعد.'
        : 'تعذر تغيير قفل المقعد. تحقق من صلاحية المالك أو المشرف.');
    }).finally(() => {
      pendingSeatLocksRef.current.delete(requestKey);
    });
  };

  const toggleMuteSeat = (seatNumber: number): void => {
    if (!activeRoom || !stagingBackend) return;
    const roomId = activeRoom.id;
    const seat = activeRoom.seats.find(item => item.seatNumber === seatNumber);
    const target = seat?.user?.id;
    if (!target || target === currentUser.id) return;
    if (activeRoom.hostId !== currentUser.id && !activeRoom.moderatorIds?.includes(currentUser.id)) {
      alert('تم سحب صلاحية الإشراف أو لا تملك صلاحية إدارة المايك.');
      return;
    }
    const action = seat.isModeratorMuted ? 'allow_mic' : 'mute';
    void (async () => {
      if (activeRoom.hostId !== currentUser.id) {
        const { data: moderators, error: roleError } = await stagingBackend.rpc('totichat_room_moderator_ids', { p_room_id: roomId });
        if (roleError || !Array.isArray(moderators) || !moderators.includes(currentUser.id)) {
          window.dispatchEvent(new CustomEvent('totichat:room-moderators-changed', { detail: roomId }));
          throw new Error('ROOM_MODERATOR_PERMISSION_REVOKED');
        }
      }
      return stagingBackend.rpc('staging_moderate_room_microphone', {
      p_room_id: roomId,
      p_target: target,
      p_action: action,
      p_request_id: crypto.randomUUID(),
      });
    })().then(({ data, error }) => {
      if (error || !data || (typeof data === 'object' && 'success' in data && data.success !== true)) {
        throw error ?? new Error('Moderation not confirmed');
      }
      setActiveRoom(prev => prev?.id !== roomId ? prev : ({
        ...prev,
        seats: prev.seats.map(item => item.user?.id === target
          ? { ...item, isMuted: true, isModeratorMuted: action === 'mute', isSpeaking: false } : item),
      }));
      window.dispatchEvent(new CustomEvent('totichat:room-moderators-changed', { detail: roomId }));
    }).catch(error => {
      console.error('Room microphone moderation failed:', error);
      const reason = error instanceof Error ? error.message : '';
      const ownerMute = reason.includes('Owner mute') || reason.includes('owner-enforced mute');
      const revoked = reason.includes('ROOM_MODERATOR_PERMISSION_REVOKED') || reason.includes('permission required');
      alert(revoked ? 'تم سحب صلاحية الإشراف. لم يُنفّذ أمر المايك.' : ownerMute
        ? 'هذا المستخدم مكتوم بقرار مالك الغرفة، ولا يستطيع المشرف تغيير الكتم.'
        : 'تعذر تنفيذ أمر المايك. تأكد من صلاحية المشرف ووجود العضو في الغرفة.');
    });
  };

  const micUpdatePendingRef = useRef(false);
  const toggleMyMic = (): void => {
    if (!activeRoom || micUpdatePendingRef.current || seatReservationPendingRef.current || seatReleasePendingRef.current) return;
    if (!activeRoom.seats.some(seat => seat.user?.id === currentUser.id)) return;
    const roomId = activeRoom.id;
    const transitionAtStart = roomTransitionVersion.current;
    const nextMuted = !myMicMuted;
    const mySeat = activeRoom.seats.find(seat => seat.user?.id === currentUser.id);
    if (!nextMuted && mySeat?.isModeratorMuted) {
      alert('المايك مكتوم من إدارة الغرفة. لا يمكنك تشغيله حتى يرفع المشرف الكتم.');
      return;
    }
    micUpdatePendingRef.current = true;
    void setMyRoomMute(roomId, nextMuted).then(confirmed => {
      if (transitionAtStart !== roomTransitionVersion.current) return;
      setMyMicMuted(confirmed);
      setActiveRoom(prev => prev?.id !== roomId ? prev : ({
        ...prev,
        seats: prev.seats.map(seat => seat.user?.id === currentUser.id
          ? { ...seat, isMuted: confirmed, isSpeaking: false } : seat),
      }));
    }).catch(error => {
      console.error('Server mic mute update failed:', error);
      if (transitionAtStart === roomTransitionVersion.current) {
        const moderatorMuted = error instanceof Error && error.message.includes('ROOM_MODERATOR_MUTED');
        alert(moderatorMuted
          ? 'المايك مكتوم من إدارة الغرفة. لا يمكنك تشغيله حتى يرفع المشرف الكتم.'
          : 'تعذر تأكيد حالة المايك. ستتم مزامنتها من الخادم.');
      }
    }).finally(() => {
      micUpdatePendingRef.current = false;
      if (transitionAtStart === roomTransitionVersion.current && navigator.onLine) {
        window.dispatchEvent(new CustomEvent('totichat:room-seat-changed', { detail: roomId }));
      }
    });
  };

  const sendRoomMessage = (roomId: string, text: string): void => {
    if (!text.trim() || !activeRoom || activeRoom.id !== roomId) return;
    const transition = roomTransitionVersion.current;
    void sendRealRoomMessage(roomId, text).then(() => {
      if (transition !== roomTransitionVersion.current) return;
      window.dispatchEvent(new CustomEvent('totichat:room-message-sent', { detail: roomId }));
    }).catch(error => {
      console.error('Room message rejected:', error);
      // A late failure must not restore a draft or show an alert in another room.
      if (transition !== roomTransitionVersion.current) return;
      window.dispatchEvent(new CustomEvent('totichat:room-message-failed', {
        detail: { roomId, text },
      }));
      alert('تعذر إرسال الرسالة من الخادم. تم الاحتفاظ بالنص لإعادة المحاولة.');
    });
  };

  const sendDirectMessage = (convId: string, text: string): void => {
    const body = text.trim();
    if (!body || body.length > 2000 || !stagingBackend) {
      alert('تعذر إرسال الرسالة: تحقق من النص والاتصال.');
      return;
    }
    const peer = conversations.find(c => c.id === convId || c.userId === convId);
    const recipientId = peer?.userId ?? (openChatThread?.id === convId ? openChatThread.userId : null);
    if (!recipientId || recipientId === currentUser.id) {
      alert('المستلم غير صالح.');
      return;
    }
    if (!navigator.onLine) {
      window.dispatchEvent(new CustomEvent('totichat:dm-send-failed', { detail: { recipientId, text: body } }));
      alert('لا يوجد اتصال بالإنترنت. احتفظنا بالنص لإعادة المحاولة.');
      return;
    }
    const requestId: string = crypto.randomUUID();
    const dmClient = stagingBackend;
    void Promise.resolve(dmClient.rpc('staging_send_dm', {
      p_to: recipientId, p_text: body, p_nonce: requestId,
    })).then(async ({ data, error }) => {
      if (error || !data) throw error ?? new Error('Message not confirmed');
      // Push is best-effort and must never delay or roll back a confirmed DM.
      // The server revalidates the sender and message; no Firebase secrets
      // are ever present in the client. The endpoint remains disabled until
      // its server-side credentials and deployment are verified.
      if (import.meta.env.VITE_ENABLE_DM_PUSH === 'true') {
        void dmClient.functions.invoke('send-direct-message-push', {
          body: { messageId: String(data) },
        }).then(({ error: pushError }) => {
          if (pushError) console.warn('DM push delivery unavailable');
        }).catch(() => console.warn('DM push delivery unavailable'));
      }

      const sentAt = new Date().toISOString();
      setOpenChatThreadState((prev: DirectConversation | null) => prev?.userId === recipientId ? {
        ...prev,
        lastMessage: body,
        lastTime: sentAt,
        messages: prev.messages.some(m => m.id === String(data)) ? prev.messages : [...prev.messages, {
          id: String(data), text: body, sender: 'me' as const, timestamp: sentAt,
        }],
      } : prev);
      setConversations(prev => {
        const existing = prev.find(c => c.userId === recipientId);
        if (!existing) {
          const name = openChatThread?.userId === recipientId ? openChatThread.userName : 'مستخدم';
          return [{
            id: recipientId, userId: recipientId, userName: name,
            userAvatar: '', isOnline: false, lastMessage: body,
            lastTime: sentAt, unreadCount: 0,
            messages: [{ id: String(data), text: body, sender: 'me' as const, timestamp: sentAt }],
          }, ...prev];
        }
        return prev.map(c => c.userId === recipientId ? {
          ...c, lastMessage: body, lastTime: sentAt,
          messages: c.messages.some(m => m.id === String(data))
            ? c.messages : [...c.messages, {
              id: String(data), text: body, sender: 'me' as const, timestamp: sentAt,
            }],
        } : c);
      });
    }).catch(error => {
      console.error('Direct message send failed:', error);
      window.dispatchEvent(new CustomEvent('totichat:dm-send-failed', { detail: { recipientId, text: body } }));
      const message = error instanceof Error ? error.message : String(error ?? '');
      alert(/blocked|dm_block/i.test(message)
        ? 'لا يمكن إرسال رسالة خاصة بسبب وجود حظر بين الحسابين.'
        : /DAILY_DM_LIMIT_REACHED/i.test(message)
          ? 'وصلت إلى الحد اليومي: 3 رسائل لهذا المستخدم. يمكنك مراسلته مجدداً بعد تجدد الحد بتوقيت UTC.'
        : 'تعذر إرسال الرسالة من الخادم.');
    });
  };

  const giftDeliveryError = (error: unknown): string => {
    const detail = String((error as { message?: string } | null)?.message ?? '');
    if (/insufficient.*(coins|balance|funds)|insufficient_balance/i.test(detail)) return 'رصيدك غير كافٍ لإرسال الهدية.';
    if (/price.*chang|price_mismatch/i.test(detail)) {
      window.dispatchEvent(new Event('totichat:gift-store-opened'));
      return 'تغيّر سعر الهدية. راجع السعر المحدّث قبل الإرسال.';
    }
    if (/recipient|room member|room seats/i.test(detail)) return 'أحد المستلمين غير متاح. راجع قائمة المستلمين.';
    return 'تعذر تأكيد الإرسال. تحقق من الاتصال وأعد المحاولة بنفس الهدية والكمية والمستلمين.';
  };

  const giftBalanceRefresh = useRef(0);
  const refreshGiftBalances = (client: NonNullable<typeof stagingBackend>) => {
    const refresh = ++giftBalanceRefresh.current;
    const userId = currentUser.id;
    void fetchMyWallet().then(wallet => {
      if (refresh !== giftBalanceRefresh.current) return;
      setCurrentUser(prev => prev.id === userId ? { ...prev, coins: wallet.coins, diamonds: wallet.diamonds } : prev);
      window.dispatchEvent(new Event('totichat:wallet-changed'));
    }).catch(console.error);
    void client.rpc('staging_my_wealth_exp').abortSignal(AbortSignal.timeout(10000))
      .then(({ data, error }) => {
        if (refresh === giftBalanceRefresh.current && !error && typeof data === 'number' && Number.isSafeInteger(data)) {
          setCurrentUser(prev => prev.id === userId ? { ...prev, wealthExp: data } : prev);
        }
      });
  };

  // The server performs atomic balance deduction and idempotent gift delivery.
  const sendGift = async (
    gift: GiftItem,
    receiver: { id: string; name: string; avatar?: string },
    count: number = 1,
    requestId: string = crypto.randomUUID()
  ): Promise<boolean> => {
    if (!stagingBackend || !activeRoom || !gift || !receiver?.id ||
        ![1, 7, 17, 77, 777].includes(count) || !Number.isSafeInteger(gift.price) || gift.price < 0) {
      alert('الهدية أو المستلم أو الغرفة غير صالح.');
      return false;
    }
    try {
      const isSelfSupport = receiver.id === currentUser.id;
      const { data, error } = isSelfSupport
        ? await stagingBackend.rpc('staging_self_support_gift', {
            p_room_id: activeRoom.id,
            p_gift_id: gift.id,
            p_quantity: count,
            p_request_id: requestId,
            p_expected_price: gift.price,
          }).abortSignal(AbortSignal.timeout(20000))
        : await stagingBackend.rpc('phase3_send_gift', {
            p_room_id: activeRoom.id,
            p_recipient_id: receiver.id,
            p_gift_id: gift.id,
            p_quantity: count,
            p_request_id: requestId,
            p_expected_price: gift.price,
          }).abortSignal(AbortSignal.timeout(20000));
      if (error) throw error;
      if (!data?.id) throw new Error('Gift event not confirmed');
      // Refresh room trophy totals only after the server confirms the gift event.
      window.dispatchEvent(new CustomEvent('totichat:room-gift-confirmed', { detail: activeRoom.id }));
      const confirmedAnimation: GiftAnimationPayload = { gift, sender: currentUser.name, receiver: receiver.name, count, senderAvatar: currentUser.avatar, receiverAvatar: receiver.avatar };
      if (rememberGiftEvent(receivedRoomGiftIds.current, String(data.id)) && gift.displayMode !== 'chat') {
        if (activeGiftAnimationRef.current) {
          if (pendingGiftAnimations.current.length < 24) pendingGiftAnimations.current.push(confirmedAnimation);
        } else {
          activeGiftAnimationRef.current = confirmedAnimation;
          setActiveGiftAnimation(confirmedAnimation);
        }
      }
      if (data.luckyResult?.currency === 'LUCKY_POINTS_NON_REDEEMABLE') {
        const multiplier = Number(data.luckyResult.multiplier);
        const points = Number(data.luckyResult.bonusPoints);
        const cashback = Number(data.cashbackCoins ?? 0);
        if (Number.isInteger(multiplier) && multiplier >= 1 && multiplier <= 100 && Number.isSafeInteger(points) && points >= 0 && Number.isSafeInteger(cashback) && cashback >= 0) {
          window.dispatchEvent(new CustomEvent('totichat:lucky-gift-result', { detail: { multiplier, points, cashback } }));
        }
      }
      refreshGiftBalances(stagingBackend);
      return true;
    } catch (error) {
      console.error('Gift delivery failed:', error);
      alert(giftDeliveryError(error));
      return false;
    }
  };

  // The server wraps all room-recipient gift operations in one atomic transaction.
  const sendGiftToRoom = async (
    gift: GiftItem,
    receivers: Array<{ id: string; name: string; avatar?: string }>,
    count: number,
    requestId: string
  ): Promise<boolean> => {
    const recipientIds = receivers.map(receiver => receiver.id);
    const totalCost = gift?.price * count * receivers.length;
    if (!stagingBackend || !activeRoom || !gift || !receivers.length || receivers.length > 14 ||
        recipientIds.some(id => !id || id === currentUser.id) || new Set(recipientIds).size !== recipientIds.length ||
        ![1, 7, 17, 77, 777].includes(count) || !Number.isSafeInteger(totalCost) || totalCost <= 0 ||
        !requestId) {
      alert('الهدية أو قائمة المستلمين أو الغرفة غير صالحة.');
      return false;
    }
    try {
      const { data, error } = await stagingBackend.rpc('phase3_send_gift_to_room', {
        p_room_id: activeRoom.id,
        p_recipient_ids: recipientIds,
        p_gift_id: gift.id,
        p_quantity: count,
        p_request_id: requestId,
        p_expected_price: gift.price,
      }).abortSignal(AbortSignal.timeout(20000));
      if (error) throw error;
      if (!data?.id || !Array.isArray(data.results) || data.results.length !== receivers.length) {
        throw new Error('Atomic group gift was not confirmed');
      }
      const confirmedIds = new Set<string>(data.results.map((item: { recipient_id?: unknown }) =>
        typeof item?.recipient_id === 'string' ? item.recipient_id : ''
      ));
      if (confirmedIds.size !== receivers.length || receivers.some(receiver => !confirmedIds.has(receiver.id))) {
        throw new Error('Group gift recipient confirmation mismatch');
      }

      const firstGroupConfirmation = rememberGiftEvent(receivedRoomGiftIds.current, `batch:${data.id}`);
      for (const [index, receiver] of receivers.entries()) {
        if (!firstGroupConfirmation || gift.displayMode === 'chat') break;
        const animation: GiftAnimationPayload = {
          gift,
          sender: currentUser.name,
          receiver: receiver.name,
          count,
          senderAvatar: currentUser.avatar,
          receiverAvatar: receiver.avatar,
          muteSound: index > 0,
        };
        if (activeGiftAnimationRef.current) {
          if (pendingGiftAnimations.current.length < 24) pendingGiftAnimations.current.push(animation);
        }
        else {
          activeGiftAnimationRef.current = animation;
          setActiveGiftAnimation(animation);
        }
      }
      window.dispatchEvent(new CustomEvent('totichat:room-gift-confirmed', { detail: activeRoom.id }));
      const luckyResults = data.results
        .map((item: { result?: { luckyResult?: { currency?: string; bonusPoints?: unknown }; cashbackCoins?: unknown } }) => item.result)
        .filter((item: { luckyResult?: { currency?: string } } | undefined) => item?.luckyResult?.currency === 'LUCKY_POINTS_NON_REDEEMABLE');
      if (luckyResults.length > 0) {
        const points = luckyResults.reduce((sum: number, item: { luckyResult?: { bonusPoints?: unknown } }) => sum + Number(item.luckyResult?.bonusPoints), 0);
        const cashback = luckyResults.reduce((sum: number, item: { cashbackCoins?: unknown }) => sum + Number(item.cashbackCoins ?? 0), 0);
        if (Number.isSafeInteger(points) && points >= 0 && Number.isSafeInteger(cashback) && cashback >= 0) {
          window.dispatchEvent(new CustomEvent('totichat:lucky-gift-result', { detail: { multiplier: null, points, cashback } }));
        }
      }
      refreshGiftBalances(stagingBackend);
      return true;
    } catch (error) {
      console.error('Atomic group gift delivery failed:', error);
      alert(giftDeliveryError(error));
      return false;
    }
  };

  const clearGiftAnimation = () => {
    const next = pendingGiftAnimations.current.shift() ?? null;
    activeGiftAnimationRef.current = next;
    setActiveGiftAnimation(next);
  };

  // Charging is performed by authorized agents through audited server operations only.
  const rechargeCoins = (_amount: number): void => {
    alert('الشحن المباشر من التطبيق غير متاح. يرجى التواصل مع وكيل شحن معتمد.');
  };

  // Conversion requires an atomic server transaction, not local wallet mutation.
  const convertDiamondsToCoins = (_diamondsAmount: number): boolean => {
    alert('تحويل الألماس غير متاح حتى اكتمال الربط الآمن بالخادم.');
    return false;
  };

  const toggleFollowHost = (hostId: string, desired?: boolean): boolean => {
    if (!stagingBackend || !hostId || hostId === currentUser.id || followPendingRef.current.has(hostId)) return false;
    followPendingRef.current.add(hostId);
    const request = desired === undefined
      ? stagingBackend.rpc('staging_toggle_follow', { p_followed_id: hostId })
      : stagingBackend.rpc('phase5_social_follow', {
        p_target: hostId, p_follow: desired, p_request_id: crypto.randomUUID(),
      });
    void Promise.resolve(request)
      .then(({ data, error }) => {
        const followed = desired === undefined ? data : data?.followed;
        if (error || typeof followed !== 'boolean' || (desired !== undefined && followed !== desired)) {
          throw error ?? new Error('Follow not confirmed');
        }
        setFollowedRoomHosts(prev => {
          const next = new Set(prev);
          if (followed) next.add(hostId);
          else next.delete(hostId);
          return next;
        });
        sounds.playClick();
      }).catch(error => {
        console.error('Follow update rejected:', error);
        alert('تعذر تحديث المتابعة من الخادم.');
      }).finally(() => { followPendingRef.current.delete(hostId); window.dispatchEvent(new Event('totichat:follows-changed')); });
    return true;
  };

  const joinAgency = (agencyId: string): void => {
    if (!stagingBackend || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(agencyId)) {
      alert('اختر وكالة مضيفين حقيقية قبل إرسال الطلب.');
      return;
    }
    void Promise.resolve(stagingBackend.rpc('phase4_agency_action', {
      p_action: 'join',
      p_data: { agency_id: agencyId, reason: 'طلب انضمام إلى وكالة مضيفين من التطبيق' },
      p_request_id: crypto.randomUUID(),
    })).then(({ data, error }) => {
      if (error || !data?.id) throw error ?? new Error('Agency join not confirmed');
      alert('تم تسجيل طلب الانضمام، وينتظر موافقة الوكالة.');
    }).catch(error => {
      console.error('Agency join failed:', error);
      alert('تعذر تسجيل طلب الانضمام. تحقق من حالة الوكالة وعضويتك.');
    });
  };

  const createAgency = (name: string, description: string): void => {
    if (!stagingBackend || name.trim().length < 2 || name.trim().length > 80 ||
        description.trim().length < 3 || description.trim().length > 500) {
      alert('أدخل اسم الوكالة وسبب الطلب بصورة صحيحة.');
      return;
    }
    void Promise.resolve(stagingBackend.rpc('phase4_agency_action', {
      p_action: 'register',
      p_data: { kind: 'host', name: name.trim(), contact: 'in-app', reason: description.trim() },
      p_request_id: crypto.randomUUID(),
    })).then(({ data, error }) => {
      if (error || !data?.id) throw error ?? new Error('Agency registration not confirmed');
      alert('تم تقديم طلب فتح وكالة مضيفين، بانتظار موافقة الإدارة.');
    }).catch(error => {
      console.error('Agency registration failed:', error);
      alert('تعذر تقديم طلب الوكالة. تحقق من البيانات وحالة الطلبات السابقة.');
    });
  };

  const createVoiceRoom = async (title: string, _tag: string, coverDataUrl?: string): Promise<VoiceRoom> => {
    if (roomCreationPendingRef.current) throw new Error('إنشاء الغرفة جارٍ بالفعل. انتظر لحظة.');
    roomCreationPendingRef.current = true;
    try {
      const trimmed = title.trim();
      if (trimmed.length < 2 || trimmed.length > 60) throw new Error('اسم الغرفة يجب أن يكون بين حرفين و60 حرفاً.');
      if (!stagingBackend || !currentUser.id) throw new Error('يجب تسجيل الدخول قبل إنشاء غرفة.');

      // Refresh the authenticated server list before creating. This also routes
      // owners who already have a room directly back into their official room.
      const existingRows = await fetchRealRooms();
      const existingRoom = existingRows.find(room => room.owner_id === currentUser.id);
      if (existingRoom) {
        const mappedRooms = existingRows.map(mapRoomToUi);
        setRooms(mappedRooms);
        const roomForEntry = mappedRooms.find(room => room.id === existingRoom.id);
        if (!roomForEntry) throw new Error('تعذر تحميل غرفتك الحالية.');
        return roomForEntry;
      }

      const { data, error } = await stagingBackend.rpc('staging_create_my_room', { p_title: trimmed });
      if (error || typeof data !== 'string') throw error ?? new Error('Room creation not confirmed');
      const roomId = data;
      if (coverDataUrl?.startsWith('data:image/')) {
        const response = await fetch(coverDataUrl);
        const blob = await response.blob();
        if (!blob.type.startsWith('image/') || blob.size > 5 * 1024 * 1024) throw new Error('صورة الغرفة غير مدعومة.');
        const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
        const path = roomId + '/cover-' + Date.now() + '.' + extension;
        const { error: uploadError } = await stagingBackend.storage.from('totichat-room-images')
          .upload(path, blob, { contentType: blob.type, upsert: false });
        if (uploadError) throw new Error('تم إنشاء الغرفة لكن تعذر رفع صورتها: ' + uploadError.message);
        const { data: saved, error: saveError } = await stagingBackend.rpc('phase2_room_customize', {
          p_room_id: roomId, p_cover_path: path,
        });
        if (saveError || saved !== true) throw new Error('تم إنشاء الغرفة لكن تعذر حفظ صورتها بالخادم.');
      }
      const rows = await fetchRealRooms();
      const createdRoom = rows.find(room => room.id === roomId);
      if (!createdRoom) throw new Error('تم إنشاء الغرفة لكن تعذر العثور عليها في قائمة الغرف.');
      const mappedRooms = rows.map(mapRoomToUi);
      const roomForEntry = mappedRooms.find(room => room.id === roomId);
      if (!roomForEntry) throw new Error('تعذر تحميل الغرفة الجديدة.');
      setRooms(mappedRooms);
      return roomForEntry;
    } finally {
      roomCreationPendingRef.current = false;
    }
  };

  const updateRoom = (roomId: string, updates: Partial<VoiceRoom>): Promise<void> => {
    if (!stagingBackend) {
      throw new Error('الاتصال بالخادم غير مهيأ.');
    }
    const existing = rooms.find(room => room.id === roomId) ?? (activeRoom?.id === roomId ? activeRoom : null);
    if (!existing || existing.hostId !== currentUser.id) {
      throw new Error('لا تملك صلاحية تعديل هذه الغرفة.');
    }
    const title = (updates.title ?? existing.title).trim();
    const welcome = updates.announcement ?? existing.announcement ?? '';
    const tag = (updates.tag ?? existing.tag ?? '').trim();
    if (title.length < 2 || title.length > 60 || welcome.length > 500 || tag.length > 80) {
      throw new Error('اسم الغرفة يجب أن يكون من حرفين إلى 60 حرفاً، والإعلان بحد أقصى 500 حرف.');
    }
    return (async () => {
      const { data, error } = await stagingBackend.rpc('staging_update_my_room', {
        p_room_id: roomId, p_title: title, p_welcome_message: welcome, p_tag: tag,
      });
      if (error || data !== true) throw error ?? new Error('Room update not confirmed');
      const rows = await fetchRealRooms();
      const saved = rows.find(room => room.id === roomId);
      if (!saved || saved.title !== title || saved.welcome_message !== welcome || saved.tag !== tag) {
        throw new Error('Saved room information did not match requested changes');
      }
      const mapped = rows.map(mapRoomToUi);
      setRooms(mapped);
      setActiveRoom(prev => prev?.id === roomId ? {
        ...prev, title: saved.title, announcement: saved.welcome_message ?? '', tag: saved.tag ?? '',
      } : prev);

    })();
  };

  const changeRoomBackground = async (roomId: string, backgroundUrl: string): Promise<boolean> => {
    if (!stagingBackend || !activeRoom || activeRoom.id !== roomId || activeRoom.hostId !== currentUser.id) {
      throw new Error('يجب أن تكون مالك الغرفة ومسجلاً للدخول لتغيير الخلفية.');
    }
    const response = await fetch(backgroundUrl);
    if (!response.ok) throw new Error('تعذر قراءة الصورة المحددة.');
    const blob = await response.blob();
    if (!blob.type.startsWith('image/') || blob.size > 5 * 1024 * 1024) {
      throw new Error('الصورة غير مدعومة أو حجمها أكبر من 5 ميجابايت.');
    }
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('تعذر معالجة الصورة على الجهاز.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const webp = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(file => file ? resolve(file) : reject(new Error('تعذر تحويل الصورة إلى WEBP')), 'image/webp', 0.82));
    const path = roomId + '/background.webp';
    const { error: uploadError } = await stagingBackend.storage.from('totichat-room-images')
      .upload(path, webp, { upsert: true, contentType: 'image/webp', cacheControl: '60' });
    if (uploadError) throw uploadError;
    const { data, error } = await stagingBackend.rpc('phase2_room_customize', {
      p_room_id: roomId, p_background_path: path,
    });
    if (error || data !== true) throw error ?? new Error('لم يؤكد الخادم حفظ الخلفية.');
    const { data: signed, error: signError } = await stagingBackend.storage.from('totichat-room-images')
      .createSignedUrl(path, 3600);
    if (signError || !signed?.signedUrl) throw signError ?? new Error('تعذر عرض الخلفية المحفوظة.');
    const verifiedUrl = signed.signedUrl + (signed.signedUrl.includes('?') ? '&' : '?') + 'v=' + Date.now();
    setActiveRoom(prev => prev?.id === roomId ? { ...prev, backgroundUrl: verifiedUrl } : prev);
    setRooms(prev => prev.map(room => room.id === roomId ? { ...room, backgroundUrl: verifiedUrl } : room));
    return true;
  };

  const deleteRoom = (_roomId: string): void => {
    alert('حذف الغرف غير متاح حتى اكتمال التحقق من صلاحيات المالك بالخادم.');
  };

  const addGameExp = (_amount: number): void => {
    // Experience must be awarded and verified by the backend.
    console.warn('Local game experience mutation is disabled.');
  };

  const unreadCount = conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0);

  return (
    <AppContext.Provider
      value={{
        currentUser,
        updateUserProfile,
        activeTab,
        setActiveTab,
        homeSubTab,
        setHomeSubTab,
        rooms,
        activeRoom,
        enterRoom,
        leaveRoom,
        isRoomMinimized,
        setIsRoomMinimized,
        takeSeat,
        leaveSeat,
        toggleLockSeat,
        toggleMuteSeat,
        myMicMuted,
        toggleMyMic,
        roomMessages,
        sendRoomMessage,
        selectedCountry,
        homeRoomsStatus,
        refreshHomeRooms,
        setSelectedCountry,
        conversations,
        sendDirectMessage,
        openChatThread,
        setOpenChatThread,
        unreadCount,
        gifts: realGifts,
        sendGift,
        sendGiftToRoom,
        activeGiftAnimation,
        clearGiftAnimation,
        agencies,
        joinAgency,
        createAgency,
        transactions,
        rechargeCoins,
        convertDiamondsToCoins,
        followedRoomHosts,
        toggleFollowHost,
        createVoiceRoom,
        updateRoom,
        changeRoomBackground,
        // Modals
        openGiftStore,
        setOpenGiftStore,
        openRechargeModal,
        setOpenRechargeModal,
        openLevelsModal,
        setOpenLevelsModal,
        levelsModalTab,
        setLevelsModalTab,
        addGameExp,
        openVipModal,
        setOpenVipModal,
        vipModalInitialPopup,
        setVipModalInitialPopup,
        openAgencyModal,
        setOpenAgencyModal,
        openEditProfileModal,
        setOpenEditProfileModal,
        openSearchModal,
        setOpenSearchModal,
        openStorageModal,
        setOpenStorageModal,
        storageTab,
        setStorageTab,
        bagItems,
        equippedFrame,
        equippedBubble,
        equippedEntrance,
        equippedMount,
        equipBagItem,
        unequipBagItem,
        openHonorModal,
        setOpenHonorModal,
        openSettingsModal,
        setOpenSettingsModal,
        openCreateRoomModal,
        setOpenCreateRoomModal,
        openReportModal,
        setOpenReportModal,
        openLanguageModal,
        setOpenLanguageModal,
        openInviteModal,
        setOpenInviteModal,
        openInternalProfileModal,
        setOpenInternalProfileModal,
        openWealthLeaderboardModal,
        setOpenWealthLeaderboardModal,
        leaderboardTab,
        leaderboardPeriod,
        setLeaderboardPeriod,
        setLeaderboardTab,
        internalProfileUser,
        setInternalProfileUser,
        selectedGiftReceiver,
        setSelectedGiftReceiver,
        openProfileForUser,
        deleteRoom,
        isLoggedIn,
        setIsLoggedIn,
        language,
        setLanguage,
        t,
        isRtl,
        agencyMemberCount,
        setAgencyMemberCount,
      }}
    >
      {children}
      {isLoggedIn && pinEntry && <RoomPinDialog key={pinEntry.room.id} roomId={pinEntry.room.id} entryError={pinEntry.error}
        entryBusy={pinEntry.busy} onClose={()=>setPinEntry(undefined)}
        onEnter={pin=>enterRoom(pinEntry.room.id,pinEntry.room,pin)} />}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
