Warning: truncated output (original token count: 54987)
Total output lines: 3768

import { RoomPinDialog } from './RoomPinDialog';
import { LockOpen } from 'lucide-react';
import { latinDigits } from '../utils/digits';
import { activeVipTier, hasVipEntrance } from '../utils/vipPerks';
import { RoomShareDialog } from './RoomShareDialog';
import { RoomOptionsDialog } from './RoomOptionsDialog';
import { GameCenter } from '../features/games/GameCenter';
import { RoomProfileCard, RoomProfileAvatarFrame } from './RoomProfileCard';
import { ProfileReportForm } from './ProfileReportForm';
import { imageUrl } from '../services/imageUrl';
import { Flag, Ban } from 'lucide-react';
import './roomHeader.css';
import { RoomTheater } from './RoomTheater';
import { RoomTapHearts } from './RoomTapHearts';
import { StorageItemVisual } from './StorageItemVisual';
import { useRoomDecorations } from '../services/roomDecorations';
import { CpFrameForUser } from './CpFrameForUser';
import { VipMessageFrame } from './VipMessageFrame';
import { WealthBadge, CharmBadge } from './LevelBadgeIcons';
import { fetchIdentityBadgeKind, stagingBackend, type IdentityBadgeKind } from '../services/stagingBackend';
import { IdentityBadge } from './IdentityBadge';
import { RoomMembersDialog } from './RoomMembersDialog';
import { RoomManagementPanel } from './RoomManagementPanel';
import { App as CapacitorApp } from '@capacitor/app';
import { playRoomMusic, pauseRoomMusic, resumeRoomMusic, stopRoomMusic, getRoomMusicProgress, seekRoomMusic, setRoomMusicVolume } from '../services/isolatedRoomMusic';
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { RoyalGiftIcon } from './RoyalGiftIcon';
import { RoyalSeatIcon } from './RoyalSeatIcon';
import { RoyalGamepadIcon } from './RoyalGamepadIcon';
import {
  Mic,
  CircleUserRound,
  MicOff,
  Copy,
  Send,
  X,
  Lock,
  Unlock,
  Maximize2,
  ExternalLink,
  Power,
  Volume2,
  Smile,
  Mail,
  LayoutGrid,
  Radio,
  Sliders,
  Coins,
  Trophy,
  Flame,
  Music,
  Calendar,
  Gamepad2,
  Rocket,
  Heart,
  Check,
  Sparkles,
  Users,
  Volume1,
  MessageCircle,
  ShieldCheck,
  UserCheck,
  Palette,
  UploadCloud,
  Settings,
  Shield,
  BarChart3,
  UserPlus,
  UserMinus,
  Eye,
  EyeOff,
  Brush,
  Crown,
  QrCode,
  Download,
  Smartphone,
  Trash2,
  Plus,
  ArrowRightLeft,
  LogOut,
  Gift,
  SkipBack, SkipForward, Shuffle, Repeat, FolderOpen, Play, Pause,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MicSeat, UserProfile } from '../types';
import { sounds } from '../utils/audio';
import { VipName } from './VipName';
import { VipBadge } from './VipBadge';
import { ProfileCpCard } from './ProfileCpCard';
import { RoomLevelUpWatcher } from './RoomLevelUpBanner';
import { RoyalLevelEmblem } from './RoyalLevelEmblem';
import { royalProgress } from '../utils/royalLevels';


const PRESET_BACKGROUNDS = [
  {
    id: 'galaxy',
    name: 'المجرة الكونية (الافتراضية)',
    url: '/galaxy-room-bg.jpg',
  },
  {
    id: 'forest',
    name: 'الغابة الساحرة الخضراء',
    url: '/enchanted-forest-bg.jpg',
  },
  {
    id: 'tropical',
    name: 'النخيل الاستوائي الذهبي',
    url: '/tropical-palms-bg.jpg',
  },
  {
    id: 'lions',
    name: 'قصر الأسود الملكي',
    url: '/src/assets/images/wealth_lions_bg_1790538325613.jpg',
  },
  {
    id: 'cp_room',
    name: 'غرفة العشاق الرومانسية',
    url: '/src/assets/images/royal_cp_room_1790176778043.jpg',
  },
];

function RoomMessageAvatar({ name, src, alternateSrc }: { name: string; src: string; alternateSrc?: string }) {
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const avatar = [src, alternateSrc].find(url => url && !failedUrls.includes(url));

  return (
    <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-amber-300/70 bg-emerald-950 shadow-sm" role="img" aria-label={`صورة ${name}`}>
      {avatar ? (
        <img src={avatar} alt="" className="h-full w-full object-cover" loading="lazy"
          onError={() => setFailedUrls(previous => [...previous, avatar])} />
      ) : (
        <span aria-hidden="true" className="flex h-full w-full items-center justify-center text-xs font-bold text-white">{name.trim().charAt(0) || '؟'}</span>
      )}
    </div>
  );
}

export const VoiceRoomModal: React.FC = () => {
  const {
    activeRoom,
    rooms,
    leaveRoom,
    isRoomMinimized,
    setIsRoomMinimized,
    takeSeat,
    leaveSeat,
    toggleLockSeat,
    toggleMuteSeat,
    myMicMuted,
    toggleMyMic,
    currentUser,
    followedRoomHosts,
    toggleFollowHost,
    setOpenGiftStore,
    setSelectedGiftReceiver,
    roomMessages,
    sendRoomMessage,
    setOpenStorageModal,
    setOpenRechargeModal,
    setOpenAgencyModal,
    setOpenChatThread,
    conversations,
    setInternalProfileUser,
    setOpenInternalProfileModal,
    changeRoomBackground,
    updateRoom,
    isRtl,
    setOpenVipModal,
    setLevelsModalTab,
    setOpenLevelsModal,
  } = useApp();

  // Role detection: Owner vs Moderator vs Visitor
  const { backgroundUrl: storeBackgroundUrl, arrival: storeArrival } = useRoomDecorations(activeRoom?.id, currentUser.id);
  const isOwner = Boolean(activeRoom && activeRoom.hostId === currentUser.id);
  // Room moderation is authorized by room ownership or room_moderators on the server.
  // Global super-admin status alone does not grant the room-moderation RPC permission.
  const isModerator = Boolean(activeRoom && (activeRoom.moderatorIds || []).includes(currentUser.id));
  const isVisitor = !isOwner && !isModerator;
  const previousModeratorRoleRef = useRef<{ roomId: string; wasModerator: boolean } | null>(null);
  useEffect(() => {
    const roomId = activeRoom?.id;
    if (!roomId) {
      previousModeratorRoleRef.current = null;
      return;
    }
    const previous = previousModeratorRoleRef.current;
    if (previous?.roomId === roomId && previous.wasModerator && !isModerator && !isOwner) {
      setShowSeatLayouts(false);
      setRoomManagementSection(null);
      showToast('تم سحب صلاحية الإشراف. أُغلقت أدوات الإدارة.');
    } else if (previous?.roomId === roomId && !previous.wasModerator && isModerator && !isOwner) {
      showToast('تم منحك صلاحية الإشراف. أدوات الإدارة متاحة الآن.');
    }
    previousModeratorRoleRef.current = { roomId, wasModerator: isModerator };
  }, [activeRoom?.id, isModerator, isOwner]);

  // Local interactive states
  const [showChatInput, setShowChatInput] = useState(false);
  const [chatMessage, setChatMessage] = useState('');
  // Android may dismiss its IME without dispatching a WebView back event.
  // Track the visual viewport so hiding the keyboard also closes the composer.
  useEffect(() => {
    if (!showChatInput) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const baseline = Math.max(window.innerHeight, viewport.height);
    let keyboardWasVisible = false;
    const onViewportResize = () => {
      const keyboardVisible = baseline - viewport.height > 140;
      if (keyboardVisible) keyboardWasVisible = true;
      else if (keyboardWasVisible) {
        keyboardWasVisible = false;
        setShowChatInput(false);
        setShowEmojiPicker(false);
      }
    };
    viewport.addEventListener('resize', onViewportResize);
    onViewportResize();
    return () => viewport.removeEventListener('resize', onViewportResize);
  }, [showChatInput]);

  const [unreadRoomMessages, setUnreadRoomMessages] = useState(0);
  const [copiedId, setCopiedId] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [bubblePosition, setBubblePosition] = useState<{ x: number; y: number }>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('totichat_room_bubble_position') || 'null');
      if (stored && Number.isFinite(stored.x) && Number.isFinite(stored.y)) return stored;
    } catch { /* use default */ }
    return { x: 16, y: 110 };
  });
  const bubbleDragRef = useRef<{ pointerId: number; startX: number; startY: number; x: number; y: number; moved: boolean } | null>(null);
  const [bubbleDragging, setBubbleDragging] = useState(false);
  const onBubblePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    bubbleDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: bubblePosition.x, y: bubblePosition.y, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onBubblePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = bubbleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 7) drag.moved = true;
    if (!drag.moved) return;
    setBubbleDragging(true);
    setBubblePosition({
      x: Math.max(0, Math.min(window.innerWidth - 150, drag.x + dx)),
      y: Math.max(0, Math.min(window.innerHeight - 72, drag.y - dy)),
    });
  };
  const onBubblePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = bubbleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    bubbleDragRef.current = null;
    if (drag.moved) {
      setBubblePosition(position => {
        const clamped = { x: Math.max(0, Math.min(window.innerWidth - 150, position.x)), y: Math.max(0, Math.min(window.innerHeight - 72, position.y)) };
        localStorage.setItem('totichat_room_bubble_position', JSON.stringify(clamped));
        return clamped;
      });
      window.setTimeout(() => setBubbleDragging(false), 100);
    } else {
      setIsRoomMinimized(false);
    }
  };
  // Screen clearance mode (مسح الشاشة للمشاهدة النقية)
  const [clearScreen, setClearScreen] = useState(false);

  // Owner & Management Modals
  const [showRoomInfoModal, setShowRoomInfoModal] = useState(false);
  const [showSeatLayouts, setShowSeatLayouts] = useState(false);
  const [roomManagementSection,setRoomManagementSection]=useState<'rules'|'auto_message'|'announcement'|'history'|null>(null);
  const [seatLayout, setSeatLayout] = useState<'grid'|'classic'|'circle'|'stage'>('grid');
  const [layoutSaving, setLayoutSaving] = useState(false);
  const [roomShareId, setRoomShareId] = useState<string | null>(null);
  const [showExitOptions, setShowExitOptions] = useState(false);
  const [showMembersModal, setShowMembersModal] = useState(false);
  const [serverRoomMembers, setServerRoomMembers] = useState<Array<{user_id:string;display_name:string;avatar_url:string|null;seat_no:number|null}>>([]);
  const [serverMembersStatus, setServerMembersStatus] = useState<'loading'|'ready'|'error'>('loading');
  useEffect(() => {
    if (!activeRoom?.id || !stagingBackend) return;
    let mounted = true;
    let pending = false;
    const roomId = activeRoom.id;
    setServerRoomMembers([]);
    setServerMembersStatus('loading');
    const refreshMembers = async () => {
      if (pending) return;
      pending = true;
      try {
        const { data, error } = await stagingBackend!.rpc('phase2_room_members_visual_v2', { p_room_id: roomId });
        if (!mounted) return;
        if (error || !Array.isArray(data) || data.some(member =>
          !member || typeof member.user_id !== 'string' || !member.user_id ||
          typeof member.display_name !== 'string' ||
          (member.avatar_url !== null && typeof member.avatar_url !== 'string') ||
          (member.seat_no !== null && (!Number.isInteger(member.seat_no) || member.seat_no < 0))
        )) {
          setServerRoomMembers([]);
          setServerMembersStatus('error');
          return;
        }
        setServerRoomMembers(data);
        setServerMembersStatus('ready');
      } catch {
        if (mounted) {
          setServerRoomMembers([]);
          setServerMembersStatus('error');
        }
      } finally {
        pending = false;
      }
    };
    void refreshMembers();
    const refreshOnReturn = () => { if (!document.hidden) void refreshMembers(); };
    const interval = window.setInterval(refreshOnReturn, 30000);
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      mounted = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [activeRoom?.id]);

  const [showBansModal, setShowBansModal] = useState(false);
  const [roomBans, setRoomBans] = useState<Array<{ userId: string; name?: string; publicId?: number; avatar?: string; reason?: string; bannedByOwner?: boolean; expiresAt?: string | null }>>([]);
  const [personalBlocks, setPersonalBlocks] = useState<Array<{ userId: string; name?: string; publicId?: number; avatar?: string }>>([]);
  const [banListError, setBanListError] = useState('');
  const [banActionBusy, setBanActionBusy] = useState(false);
  const moderationPendingRef = useRef(new Set<string>());
  const [moderationBusy, setModerationBusy] = useState(false);
  const [isCustomerServiceRoom, setIsCustomerServiceRoom] = useState(false);
  useEffect(() => {
    if (!activeRoom?.id || !stagingBackend) { setIsCustomerServiceRoom(false); return; }
    let active = true;
    void (async () => {
      try {
        const { data, error } = await stagingBackend.rpc('phase2_customer_service_room');
        if (active) setIsCustomerServiceRoom(!error && (data as { roomId?: string | null } | null)?.roomId === activeRoom.id);
      } catch { if (active) setIsCustomerServiceRoom(false); }
    })();
    return () => { active = false; };
  }, [activeRoom?.id]);
  useEffect(() => {
    if (!isOwner && !isModerator) setRoomBans([]);
  }, [activeRoom?.id, isOwner, isModerator]);

  const refreshBanLists = async () => {
    if (!activeRoom || !stagingBackend) return;
    setBanListError('');
    const { data, error } = await stagingBackend.rpc('totichat_blocked_profiles', {
      p_room_id: isOwner || isModerator ? activeRoom.id : null,
    });
    if (error) throw error;
    setPersonalBlocks(data?.personal ?? []);
    setRoomBans(data?.room ?? []);
  };
  useEffect(() => {
    if (!showBansModal || !activeRoom?.id || !stagingBackend) return;
    let active = true;
    let pending = false;
    const roomId = activeRoom.id;
    const banClient = stagingBackend;
    const refresh = async () => {
      if (pending || !active) return;
      pending = true;
      try {
        const { data, error } = await banClient.rpc('totichat_blocked_profiles', {
          p_room_id: isOwner || isModerator ? roomId : null,
        });
        if (error) throw error;
        if (!active) return;
        setPersonalBlocks(data?.personal ?? []);
        setRoomBans(data?.room ?? []);
        setBanListError('');
      } catch (error) {
        if (active) setBanListError(error instanceof Error ? error.message : 'تعذر تحميل قائمة المحظورين');
      } finally { pending = false; }
    };
    void refresh();
    const refreshVisible = () => { if (!document.hidden && navigator.onLine) void refresh(); };
    const timer = window.setInterval(refreshVisible, 5000);
    window.addEventListener('focus', refreshVisible);
    window.addEventListener('online', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    window.addEventListener('totichat:room-moderators-changed', refreshVisible);
    window.addEventListener('totichat:room-bans-changed', refreshVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVisible);
      window.removeEventListener('online', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
      window.removeEventListener('totichat:room-moderators-changed', refreshVisible);
      window.removeEventListener('totichat:room-bans-changed', refreshVisible);
    };
  }, [showBansModal, activeRoom?.id, isOwner, isModerator]);
  const setPersonalBlock = async (targetId: string, block: boolean) => {
    if (!stagingBackend || targetId === currentUser.id || banActionBusy) return;
    setBanActionBusy(true);
    try {
      const { data, error } = await stagingBackend.rpc('phase2_dm_block', { p_other_user: targetId, p_block: block });
      if (error || data !== true) throw error ?? new Error('لم يؤكد الخادم الحظر');
      await refreshBanLists();
      window.dispatchEvent(new CustomEvent('totichat:room-bans-changed', { detail: activeRoom?.id }));
      window.dispatchEvent(new Event('totichat:personal-blocks-changed'));
      showToast(block ? 'تم الحظر الشخصي' : 'تم فك الحظر الشخصي');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر تغيير الحظر الشخصي');
    } finally { setBanActionBusy(false); }
  };
  const unbanRoomUser = async (targetId: string) => {
    if ((!isOwner && !isModerator) || !activeRoom || !stagingBackend || banActionBusy) return;
    setBanActionBusy(true);
    try {
      if (!isOwner) {
        const { data: moderators, error: roleError } = await stagingBackend.rpc('totichat_room_moderator_ids', { p_room_id: activeRoom.id });
        if (roleError || !Array.isArray(moderators) || !moderators.includes(currentUser.id)) {
          window.dispatchEvent(new CustomEvent('totichat:room-moderators-changed', { detail: activeRoom.id }));
          throw new Error('تم سحب صلاحية الإشراف أو تعذر التحقق منها');
        }
      }
      const { data: latestBans, error: bansError } = await stagingBackend.rpc('totichat_blocked_profiles', { p_room_id: activeRoom.id });
      if (bansError || !Array.isArray(latestBans?.room)) throw bansError ?? new Error('تعذر التحقق من الحظر الحالي');
      const targetBan = latestBans.room.find((item: { userId: string }) => item.userId === targetId);
      if (!targetBan) {
        setRoomBans(latestBans.room);
        showToast('المستخدم غير محظور حالياً؛ تم تحديث القائمة');
        return;
      }
      if (!isOwner && targetBan.bannedByOwner) {
        setRoomBans(latestBans.room);
        throw new Error('حظر المالك لا يستطيع المشرف إزالته');
      }
      const { data, error } = await stagingBackend.rpc('phase2_room_moderate', {
        p_room_id: activeRoom.id, p_target: targetId, p_action: 'unban', p_request_id: crypto.randomUUID(),
      });
      if (error || data?.success !== true) throw error ?? new Error('لم يؤكد الخادم فك الحظر');
      window.dispatchEvent(new CustomEvent('totichat:room-bans-changed', { detail: activeRoom.id }));
      await refreshBanLists();
      showToast('تم فك حظر الغرفة؛ يستطيع المستخدم الدخول مجدداً');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر فك حظر الغرفة');
    } finally { setBanActionBusy(false); }
  };

  const [showAgencyInfoModal, setShowAgencyInfoModal] = useState(false);
  const [showHostCenterModal, setShowHostCenterModal] = useState(false);
  const [showRoomStatsModal, setShowRoomStatsModal] = useState(false);
  const [roomGiftStats, setRoomGiftStats] = useState<{ today: number; week: number; month: number } | null>(null);
  const [roomGiftStatsError, setRoomGiftStatsError] = useState('');
  const [monthlyRank, setRoomGiftRank] = useState<{ roomId: string; rank: number | null; roomCount: number } | null>(null);
  const currentMonthlyRank = monthlyRank?.roomId === activeRoom?.id ? monthlyRank : null;
  const roomGiftRank = currentMonthlyRank?.rank != null ? currentMonthlyRank : null;
  const rank = roomGiftRank?.rank ?? undefined;
  const rankLabel = rank === undefined ? (currentMonthlyRank ? 'بلا ترتيب' : 'الترتيب الشهري') : rank <= 10 ? `TOP ${rank}` : rank <= 99 ? `#${rank}` : '99+';
  const rankTitle = rank === undefined ? 'ترتيب دعم الغرفة لهذا الشهر' : `المركز ${rank} في ترتيب دعم الغرف لهذا الشهر`;
  useEffect(() => {
    if (!activeRoom?.id || !stagingBackend) return;
    let active = true;
    const statsRoomId = activeRoom.id;
    setRoomGiftStats(null);
    setRoomGiftRank(null);
    setRoomGiftStatsError('');
    let pending = false;
    let refreshAgain = false;
    const refreshGiftTotals = async () => {
      if (!active || document.hidden) return;
      if (pending) {
        refreshAgain = true;
        return;
      }
      pending = true;
      try {
        do {
          refreshAgain = false;
          try {
            const [{ data, error }, { data: rankData, error: rankError }] = await Promise.all([
              stagingBackend!.rpc('totichat_room_gift_totals', { p_room_id: statsRoomId }),
              stagingBackend!.rpc('totichat_room_gift_rank', { p_room_id: statsRoomId }),
            ]);
            if (!active) return;
            const position = Number(rankData?.rank);
            const roomCount = Number(rankData?.room_count);
            const support = rankData?.month == null ? NaN : Number(rankData.month);
            setRoomGiftRank(!rankError && Number.isFinite(support) && support >= 0 &&
              Number.isSafeInteger(position) && position >= 1 && Number.isSafeInteger(roomCount) && roomCount >= position
              ? { roomId: statsRoomId, rank: support > 0 ? position : null, roomCount } : null);
            if (error) throw error;
            if (!active) return;
            if (!data || ['today', 'week', 'month'].some(key =>
              data[key] === null || data[key] === undefined || data[key] === '' ||
              !Number.isFinite(Number(data[key])) || Number(data[key]) < 0
            )) {
              throw new Error('استجابة إحصائيات الغرفة غير صالحة');
            }
            const totals = { today: Number(data.today), week: Number(data.week), month: Number(data.month) };
            setRoomGiftStats(totals);
            setRoomGiftStatsError('');
          } catch (error) {
            if (active) {
              setRoomGiftStats(null);
              setRoomGiftStatsError(error instanceof Error ? error.message : 'تعذر جلب إحصائيات الهدايا');
            }
          }
        } while (active && refreshAgain && !document.hidden);
      } finally {
        pending = false;
      }
    };
    void refreshGiftTotals();
    const refreshOnReturn = () => { if (!document.hidden) void refreshGiftTotals(); };
    const refreshAfterGift = (event: Event) => {
      if ((event as CustomEvent<string>).detail === statsRoomId) void refreshGiftTotals();
    };
    const refreshInterval = window.setInterval(refreshOnReturn, 30000);
    window.addEventListener('totichat:room-gift-confirmed', refreshAfterGift);
    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      active = false;
      window.clearInterval(refreshInterval);
      window.removeEventListener('totichat:room-gift-confirmed', refreshAfterGift);
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [activeRoom?.id]);

  const [showDecorationsModal, setShowDecorationsModal] = useState<'mic' | 'frame' | 'title' | null>(null);

  // Mic Seat Profile Popup (Image 1 for own account, Image 2 for other users)
  const [roomPublicId, setRoomPublicId] = useState<string>('—');
  useEffect(() => {
    let active = true;
    setRoomPublicId('—');
    if (!activeRoom?.id || !stagingBackend) return;
    void Promise.resolve(stagingBackend.rpc('totichat_room_owner_official_id', { p_room_id: activeRoom.id }))
      .then(({ data, error }) => {
        if (error) throw error;
        if (active && data != null) setRoomPublicId(String(data));
      }).catch(error => console.error('Room ID lookup failed:', error));
    return () => { active = false; };
  }, [activeRoom?.id]);

  const [selectedMicAccountId, setSelectedMicAccountId] = useState<{ userId: string; value: string }>();
  const [selectedMicUser, setSelectedMicUser] = useState<{ seatNumber: number; user: UserProfile } | null>(null);
  const [roomProfileReport, setRoomProfileReport] = useState<{ id: string; name: string } | null>(null);
  const [roomProfileIdentity, setRoomProfileIdentity] = useState<{ id: string; name: string; avatar: string; bio: string; badge: IdentityBadgeKind | null }>();
  useEffect(() => {
    const id = selectedMicUser?.user.id;
    if (!id || !stagingBackend) return;
    let active = true;
    const client = stagingBackend;
    const refresh = async () => {
      const [profile, badge] = await Promise.all([
        client.from('profiles').select('display_name,avatar_url,bio').eq('id', id).maybeSingle(),
        fetchIdentityBadgeKind(id).catch(() => null),
      ]);
      if (active && profile.data && !profile.error) setRoomProfileIdentity({
        id, name: profile.data.display_name, avatar: imageUrl(profile.data.avatar_url), bio: profile.data.bio, badge,
      });
    };
    void refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedMicUser?.user.id]);

  const [selectedMicVerifiedStatus, setSelectedMicVerifiedStatus] = useState<{ userId: string; wealthExp: number; charmExp: number; vipLevel: number; loadFailed?: boolean } | null>(null);
  useEffect(() => {
    let active = true;
    const userId = selectedMicUser?.user.id;
    setSelectedMicVerifiedStatus(null);
    if (!userId || !stagingBackend) return;
    const client = stagingBackend;
    const refresh = () => void Promise.resolve(client.rpc('staging_visited_profile_status', { p_user_id: userId }))
      .then(({ data, error }) => {
        if (error) throw error;
        if (!active || !data) return;
        const row = data as { wealth_exp?: unknown; charm_exp?: unknown; vip_tier?: unknown };
        const wealthExp = Number(row.wealth_exp);
        const charmExp = Number(row.charm_exp);
        const vipLevel = Number(row.vip_tier);
        setSelectedMicVerifiedStatus({
          userId,
          wealthExp: Number.isSafeInteger(wealthExp) && wealthExp >= 0 ? wealthExp : 0,
          charmExp: Number.isSafeInteger(charmExp) && charmExp >= 0 ? charmExp : 0,
          vipLevel: Number.isSafeInteger(vipLevel) && vipLevel >= 0 ? vipLevel : 0,
        });
      }).catch(error => {
        console.warn('Verified room profile levels unavailable:', error);
        if (active) setSelectedMicVerifiedStatus({ userId, wealthExp: 0, charmExp: 0, vipLevel: 0, loadFailed: true });
      });
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedMicUser?.user.id]);
  useEffect(() => {
    let active = true;
    setSelectedMicAccountId(undefined);
    const target = selectedMicUser?.user.id;
    if (!target || !stagingBackend) return;
    // The seat card must use the same effective ID as the profile page:
    // assigned special ID first, otherwise the six-digit public ID.
    void (async () => {
      const { data: special, error: specialError } = await stagingBackend.rpc('phase5_special_id_status', { p_target: target });
      if (specialError) console.warn('Seat special ID lookup failed:', specialError);
      const status = special as { assigned?: boolean; publicId?: string } | null;
      if (!active) return;
      if (!specialError && status?.assigned && status.publicId) {
        setSelectedMicAccountId({ userId: ta…40987 tokens truncated…rsModal(false)}
            onAction={async (action, member) => {
              const { id, name } = member;
              switch (action) {
                case 'profile':
                  setShowMembersModal(false);
                  handleOpenUserProfile({
                    id, name: name || 'مستخدم', nickname: name || 'مستخدم', avatar: imageUrl(member.avatar),
                  } as UserProfile);
                  break;
                case 'grant': case 'revoke': await handleSetModerator(id, name || 'العضو', action === 'grant'); break;
                case 'warn': await handleRoomWarning(id); break;
                case 'mute': case 'kick': case 'release_seat': await handleVoiceModeration(id, action); break;
                case 'allowMic': await handleAllowMic(id); break;
                case 'temporaryBan': case 'permanentBan':
                  await handleVoiceModeration(id, 'ban', action === 'temporaryBan' ? 'temporary' : 'permanent'); break;
                case 'unban': await unbanRoomUser(id); break;
                case 'personalBlock': await setPersonalBlock(id, !personalBlocks.some(item => item.userId === id)); break;
                case 'muteChat': case 'unmuteChat': {
                  const input = action === 'muteChat'
                    ? window.prompt('مدة كتم الكتابة بالدقائق: 5، 15، 30، 60، 180، 720، 1440', '5') : '0';
                  if (input === null) break;
                  const value = latinDigits(input.trim());
                  const minutes = Number(value);
                  if (!/^[0-9]+$/.test(value) || (action === 'muteChat' && ![5, 15, 30, 60, 180, 720, 1440].includes(minutes))) {
                    showToast('اختر مدة من القائمة المحددة.');
                    break;
                  }
                  try {
                    const response = await stagingBackend?.rpc('totichat_room_set_chat_mute', {
                      p_room_id: activeRoom.id, p_target: id, p_minutes: minutes,
                    });
                    if (response?.error || response?.data !== true) throw response?.error ?? new Error('Unconfirmed text moderation');
                    showToast(minutes ? 'تم كتم كتابة العضو في الغرفة' : 'تم رفع كتم الكتابة');
                  } catch (error) {
                    console.error('Room text moderation failed:', error);
                    showToast('تعذر تغيير كتم الكتابة. تحقق من الصلاحيات.');
                  }
                  break;
                }
              }
            }}
          />
        )}

        {/* =========================================================================
            AGENCY INFO MODAL (إدارة وبطاقة الوكالة 🏢👑)
            ========================================================================= */}
        {showAgencyInfoModal && (
          <div
            onClick={() => setShowAgencyInfoModal(false)}
            className="fixed inset-0 z-60 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm bg-gradient-to-b from-[#1a0e3a] to-[#0c051f] border border-purple-400/40 rounded-3xl p-5 shadow-2xl text-white space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-purple-500/20 text-purple-300 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-white">بطاقة وإدارة الوكالة 🏢👑</h3>
                    <p className="text-[10px] text-purple-200">بيانات وكالتك وصلاحيات مالك الوكالة</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowAgencyInfoModal(false)}
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-gradient-to-tr from-purple-900/50 via-indigo-900/40 to-purple-800/50 border border-purple-400/40 space-y-3 shadow-lg">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">👑</span>
                    <div>
                      <h4 className="text-sm font-black text-amber-300">{activeRoom.agencyName || 'وكالة توتي شات الملكية'}</h4>
                      <span className="text-[10px] text-purple-200">الوكالة الرسمية المعتمدة</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
                    مالك الوكالة 👑
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-center pt-2">
                  <div className="p-2 bg-black/30 rounded-xl">
                    <span className="text-[10px] text-slate-400 block">معرّف الوكالة (Agency ID):</span>
                    <span className="text-xs font-mono font-bold text-white">{activeRoom.agencyId || '88902'}</span>
                  </div>
                  <div className="p-2 bg-black/30 rounded-xl">
                    <span className="text-[10px] text-slate-400 block">عدد الأعضاء:</span>
                    <span className="text-xs font-mono font-bold text-emerald-400">58 عضو نشط</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => {
                    sounds.playClick();
                    setShowAgencyInfoModal(false);
                    setOpenAgencyModal(true);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg active:scale-95 transition cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  <span>فتح مركز الوكالة الكامل (Agency Center)</span>
                </button>
                <button
                  onClick={() => setShowAgencyInfoModal(false)}
                  className="py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            HOST CENTER MODAL (مركز المضيفين 🎙️)
            ========================================================================= */}
        {showHostCenterModal && (
          <div
            onClick={() => setShowHostCenterModal(false)}
            className="fixed inset-0 z-60 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm bg-gradient-to-b from-[#180d36] to-[#0c051f] border border-purple-400/40 rounded-3xl p-5 shadow-2xl text-white space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
                    <Radio className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-white">مركز المضيفين (Host Center) 🎙️</h3>
                    <p className="text-[10px] text-purple-200">إحصائيات البث ومكافآت الاستضافة</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowHostCenterModal(false)}
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 bg-white/5 rounded-2xl border border-white/10 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">ساعات البث الشهري:</span>
                  <span className="text-base font-black text-cyan-300 font-mono">42.5 ساعة</span>
                </div>
                <div className="p-3 bg-white/5 rounded-2xl border border-white/10 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">الأرباح من الهدايا:</span>
                  <span className="text-base font-black text-amber-300 font-mono">45,200 💎</span>
                </div>
                <div className="p-3 bg-white/5 rounded-2xl border border-white/10 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">الرتبة المضيفة:</span>
                  <span className="text-xs font-black text-emerald-400">مضيف بلاتيني 🌟</span>
                </div>
                <div className="p-3 bg-white/5 rounded-2xl border border-white/10 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">جودة البث:</span>
                  <span className="text-xs font-black text-purple-300">1080p Ultra HD</span>
                </div>
              </div>

              <div className="p-3 bg-emerald-950/30 rounded-2xl border border-emerald-500/30 flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-white block">حالة الهدف الشهري:</span>
                  <span className="text-[10px] text-slate-300">حققت 85% من أهداف البث الماسي</span>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-500 text-slate-950 text-xs font-black">نشط ✓</span>
              </div>

              <button
                onClick={() => setShowHostCenterModal(false)}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}

        {/* =========================================================================
            DECORATIONS & CUSTOMIZATION MODAL (زينة وتخصيص الغرفة 🎨👑)
            ========================================================================= */}
        {showDecorationsModal && (
          <div
            onClick={() => setShowDecorationsModal(null)}
            className="fixed inset-0 z-60 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm bg-gradient-to-b from-[#1a0e3a] to-[#0c051f] border border-purple-400/40 rounded-3xl p-5 shadow-2xl text-white space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-pink-500/20 text-pink-300 flex items-center justify-center">
                    <Palette className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-white">زينة وتخصيص الغرفة 🎨👑</h3>
                    <p className="text-[10px] text-purple-200">تخصيص المظهر، المقاعد واللقب</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowDecorationsModal(null)}
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tabs: mic | frame | title */}
              <div className="flex items-center justify-around bg-black/30 p-1 rounded-2xl border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => setShowDecorationsModal('mic')}
                  className={`px-3 py-1.5 rounded-xl font-bold transition ${
                    showDecorationsModal === 'mic' ? 'bg-purple-600 text-white' : 'text-slate-400'
                  }`}
                >
                  مظهر المايك 🎙️
                </button>
                <button
                  type="button"
                  onClick={() => setShowDecorationsModal('frame')}
                  className={`px-3 py-1.5 rounded-xl font-bold transition ${
                    showDecorationsModal === 'frame' ? 'bg-purple-600 text-white' : 'text-slate-400'
                  }`}
                >
                  إطار المقاعد 👑
                </button>
                <button
                  type="button"
                  onClick={() => setShowDecorationsModal('title')}
                  className={`px-3 py-1.5 rounded-xl font-bold transition ${
                    showDecorationsModal === 'title' ? 'bg-purple-600 text-white' : 'text-slate-400'
                  }`}
                >
                  اللقب الملوّن ✨
                </button>
              </div>

              {showDecorationsModal === 'mic' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'mint', name: 'فيروزي نيون (افتراضي)', color: 'text-[#26d0b2]' },
                    { id: 'gold', name: 'ذهبي إمبراطوري', color: 'text-amber-400' },
                    { id: 'cyan', name: 'سماوي فضائي', color: 'text-cyan-300' },
                    { id: 'ruby', name: 'ياقوتي ملكي', color: 'text-rose-400' },
                  ].map((item) => (
                    <div
                      key={item.id}
                      onClick={() => handleApplyDecoration('mic', item.id)}
                      className="p-3 rounded-2xl bg-white/5 border border-white/10 hover:border-purple-400/50 flex flex-col items-center gap-1.5 cursor-pointer active:scale-95 transition"
                    >
                      <Mic className={`w-6 h-6 ${item.color} stroke-[2.2]`} />
                      <span className="text-[11px] font-bold text-white">{item.name}</span>
                    </div>
                  ))}
                </div>
              )}

              {showDecorationsModal === 'frame' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'purple', name: 'إطار المجرة البنفسجي' },
                    { id: 'gold', name: 'الإطار الملكي الذهبي' },
                    { id: 'cyan', name: 'درع السايبر السماوي' },
                    { id: 'ruby', name: 'قلب الياقوت المتوهج' },
                  ].map((item) => (
                    <div
                      key={item.id}
                      onClick={() => handleApplyDecoration('frame', item.id)}
                      className="p-3 rounded-2xl bg-white/5 border border-white/10 hover:border-purple-400/50 flex flex-col items-center gap-1.5 cursor-pointer active:scale-95 transition"
                    >
                      <span className="text-2xl">👑</span>
                      <span className="text-[11px] font-bold text-white">{item.name}</span>
                    </div>
                  ))}
                </div>
              )}

              {showDecorationsModal === 'title' && (
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { id: 'white', name: 'أبيض كريستالي', preview: 'text-white' },
                    { id: 'gold', name: 'ذهبي ناصع', preview: 'text-amber-300' },
                    { id: 'cyan', name: 'سماوي نيون', preview: 'text-cyan-300' },
                    { id: 'pink', name: 'وردي رومانسي', preview: 'text-pink-300' },
                  ].map((item) => (
                    <div
                      key={item.id}
                      onClick={() => handleApplyDecoration('title', item.id)}
                      className="p-3 rounded-2xl bg-white/5 border border-white/10 hover:border-purple-400/50 flex flex-col items-center gap-1.5 cursor-pointer active:scale-95 transition"
                    >
                      <span className={`text-sm font-black ${item.preview}`}>توتي شات</span>
                      <span className="text-[11px] font-bold text-slate-300">{item.name}</span>
                    </div>
                  ))}
                </div>
              )}

              <button
                onClick={() => setShowDecorationsModal(null)}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}

        

        {/* =========================================================================
            ROOM STATS MODAL (إحصائيات ونشاط الغرفة 📊)
            ========================================================================= */}
        {showBansModal && (
          <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-4" dir="rtl" onClick={() => setShowBansModal(false)}>
            <div onClick={event => event.stopPropagation()} className="max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-3xl border border-white/20 bg-[#141126] p-5 text-white">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-bold">قوائم المحظورين</h3>
                <button type="button" onClick={() => setShowBansModal(false)} aria-label="إغلاق"><X className="h-5 w-5" /></button>
              </div>
              {banListError && <p className="mb-3 text-xs text-rose-300">{banListError}</p>}
              <button type="button" onClick={() => void refreshBanLists().catch(error => setBanListError(String(error)))} className="mb-4 rounded-lg bg-white/10 px-3 py-2 text-xs">تحديث القوائم</button>
              {(isOwner || isModerator) && <section className="mb-5">
                <h4 className="mb-2 text-sm font-bold text-amber-300">المحظورون من الغرفة ({roomBans.length})</h4>
                {roomBans.length === 0 && <p className="text-xs text-slate-400">لا يوجد محظورون من الغرفة</p>}
                {roomBans.map(item => <div key={item.userId} className="mb-2 rounded-xl bg-white/5 p-3 text-xs">
                  <div className="flex items-center gap-2">{item.avatar ? <img src={item.avatar} alt="" className="h-9 w-9 rounded-full object-cover" /> : <CircleUserRound className="h-9 w-9 text-slate-400" />}<div className="min-w-0"><p className="truncate font-bold">{item.name || 'مستخدم'}</p><p className="text-slate-400">ID: {item.publicId ?? '—'}</p></div></div>
                  {item.reason && <p className="mt-1 text-slate-400">السبب: {item.reason}</p>}
                  {item.expiresAt && <p className="mt-1 text-amber-300">ينتهي: {new Date(item.expiresAt).toLocaleString('ar-IQ-u-nu-latn')}</p>}
                  <button disabled={banActionBusy || (!isOwner && item.bannedByOwner)} onClick={() => void unbanRoomUser(item.userId)} className="mt-2 rounded-lg bg-emerald-700 px-3 py-2 disabled:opacity-50">{!isOwner && item.bannedByOwner ? "حظر المالك" : "فك حظر الغرفة"}</button>
                </div>)}
              </section>}
              <section>
                <h4 className="mb-2 text-sm font-bold text-cyan-300">الحظر الشخصي ({personalBlocks.length})</h4>
                {personalBlocks.length === 0 && <p className="text-xs text-slate-400">لا يوجد أشخاص محظورون</p>}
                {personalBlocks.map(item => <div key={item.userId} className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-white/5 p-3 text-xs">
                  <div className="flex min-w-0 items-center gap-2">{item.avatar ? <img src={item.avatar} alt="" className="h-8 w-8 rounded-full object-cover" /> : <CircleUserRound className="h-8 w-8 text-slate-400" />}<div><p className="font-bold">{item.name || 'مستخدم'}</p><p className="text-slate-400">ID: {item.publicId ?? '—'}</p></div></div>
                  <button disabled={banActionBusy} onClick={() => void setPersonalBlock(item.userId, false)} className="shrink-0 rounded-lg bg-emerald-700 px-3 py-2 disabled:opacity-50">فك الحظر</button>
                </div>)}
              </section>
            </div>
          </div>
        )}
        {showRoomStatsModal && (
          <div
            onClick={() => setShowRoomStatsModal(false)}
            className="fixed inset-0 z-60 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm bg-gradient-to-b from-[#180d36] to-[#0c051f] border border-purple-400/40 rounded-3xl p-5 shadow-2xl text-white space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-amber-400/20 text-amber-300 flex items-center justify-center">
                    <BarChart3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-white">إحصائيات ونشاط الغرفة 📊</h3>
                    <p className="text-[10px] text-purple-200">الترتيب والمساهمات اليومية والشهرية</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowRoomStatsModal(false)}
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {roomGiftStatsError && <p className="text-xs text-rose-300">تعذر عرض الإحصائيات: {roomGiftStatsError}</p>}
              <p className="text-[10px] text-slate-400">الثروة = الهدايا المرسلة، والسحر = الهدايا المستلمة داخل الغرفة. إجمالي القيمتين متساوٍ لأن كل هدية مسجلة لها مرسل ومستلم.</p>
              <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
                <span className="text-amber-300 font-bold">الكأس</span>
                <span className="text-slate-200">يومياً</span>
                <span className="text-slate-200">أسبوعياً</span>
                <span className="text-slate-200">شهرياً</span>
                {(['الثروة', 'السحر'] as const).map(label => (
                  <React.Fragment key={label}>
                    <span className="rounded-lg bg-amber-500/10 py-2 font-bold text-amber-300">{label}</span>
                    {(['today', 'week', 'month'] as const).map(period => <span key={period} className="rounded-lg bg-white/5 py-2 text-slate-300" title={label === 'الثروة' ? 'قيمة الهدايا المرسلة داخل الغرفة' : 'قيمة الهدايا المستلمة داخل الغرفة'}>{roomGiftStats ? roomGiftStats[period].toLocaleString('en-US') : '—'}</span>)}
                  </React.Fragment>
                ))}
              </div>
              <p className="text-[10px] text-slate-400">إجمالي قيمة الهدايا المسجلة بالغرفة حسب الفترة:</p>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 bg-purple-950/40 rounded-2xl border border-purple-400/30 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">كأس الغرفة والترتيب:</span>
                  <span className="text-base font-black text-amber-300 font-mono">{roomGiftRank ? `#${roomGiftRank.rank}` : '—'}</span>
                  <span className="text-[9px] text-amber-200 block">{roomGiftRank ? `من أصل ${roomGiftRank.roomCount} غرفة · الترتيب الشهري` : 'الترتيب غير متاح حالياً'}</span>
                </div>
                <div className="p-3 bg-purple-950/40 rounded-2xl border border-purple-400/30 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">المساهمات اليومية:</span>
                  <span className="text-base font-black text-cyan-300 font-mono">{roomGiftStats ? roomGiftStats.today.toLocaleString('en-US') + ' 🪙' : '—'}</span>
                  <span className="text-[9px] text-cyan-200 block">اليوم</span>
                </div>
                <div className="p-3 bg-white/5 rounded-2xl border border-white/10 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">المساهمات الأسبوعية:</span>
                  <span className="text-sm font-black text-emerald-400 font-mono">{roomGiftStats ? roomGiftStats.week.toLocaleString('en-US') + ' 🪙' : '—'}</span>
                </div>
                <div className="p-3 bg-white/5 rounded-2xl border border-white/10 text-center">
                  <span className="text-[10px] text-slate-400 block mb-1">المساهمات الشهرية:</span>
                  <span className="text-sm font-black text-purple-300 font-mono">{roomGiftStats ? roomGiftStats.month.toLocaleString('en-US') + ' 🪙' : '—'}</span>
                </div>
              </div>

              <div className="p-3 bg-white/5 rounded-2xl border border-white/10 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-purple-400" />
                  <span>عدد الحضور المعروض حالياً:</span>
                </div>
                <span className="font-mono font-bold text-white">{(serverMembersStatus === 'ready' ? serverRoomMembers.length : serverMembersStatus === 'error' ? '—' : activeRoom.listenersCount)} عضو حالياً</span>
              </div>

              <button
                onClick={() => setShowRoomStatsModal(false)}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}
      </div>
    </div>}
      {minimizedBubble}
    </>
  );
};
