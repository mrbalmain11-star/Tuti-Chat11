import { getStorageAsset } from '../data/storageItems';
import { stagingBackend } from './stagingBackend';
import type { ChatMessage } from '../types';
import { imageUrl } from './imageUrl';
import { giftMedia, giftPresentation } from './giftMedia';
import { fetchRoomVisualMembers } from './roomVisualMembers';

type MessageRow = {
  id: number | string;
  sender_id: string;
  body: string;
  created_at: string;
  decoration_bubble_url?: string | null;
  event_kind?: string;
  gift_event_id?: string | null;
};

export async function fetchRealRoomMessages(roomId: string, since?: string): Promise<ChatMessage[]> {
  if (!stagingBackend) throw new Error('Staging not configured');
  const { data: auth, error: authError } = await stagingBackend.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Not authenticated');
  let query = stagingBackend.from('room_messages')
    .select('id,sender_id,body,created_at,decoration_bubble_url,event_kind,gift_event_id')
    .eq('room_id', roomId);
  if (since) query = query.gte('created_at', since);
  let giftQuery = stagingBackend.from('gift_events')
    .select('id,sender_id,recipient_id,gift_id,quantity,created_at,chat_presentation')
    .eq('room_id', roomId).not('chat_presentation', 'is', null);
  if (since) giftQuery = giftQuery.gte('created_at', since);
  const [{ data, error }, giftResult] = await Promise.all([
    query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100),
    giftQuery.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50),
  ]);
  if (giftResult.error) console.error('Room gift history unavailable:', giftResult.error);
  if (error) throw error;
  const structuredGiftIds = new Set((giftResult.data ?? []).filter(row => {
    const p = row.chat_presentation;
    return p?.giftName && p.senderName && p.receiverName;
  }).map(row => String(row.id)));
  const seenMessageIds = new Set<string>();
  const rows = ((data ?? []) as MessageRow[]).filter(row => {
    const id = String(row.id);
    if (seenMessageIds.has(id)) return false;
    // A server gift event already has a structured ribbon. Only retain its
    // separate comment when it conveys the actual lucky result.
    if (row.event_kind === 'gift' && row.gift_event_id && structuredGiftIds.has(String(row.gift_event_id)) && !row.body.includes(' | نتيجة الحظ')) return false;
    seenMessageIds.add(id);
    return true;
  });
  const senderIds = [...new Set(rows.map(row => row.sender_id))];
  const { data: profiles, error: profileError } = senderIds.length
    ? await stagingBackend.from('profiles').select('id,display_name,avatar_url').in('id', senderIds)
    : { data: [], error: null };
  if (profileError) throw profileError;
  const names = new Map((profiles ?? []).map(p => [p.id, p]));
  // Only trust VIP levels returned by the existing authenticated room roster RPC.
  // A roster failure must not prevent chat messages from being displayed.
  const vipLevels = new Map<string, number>();
  try {
    const members = await fetchRoomVisualMembers(roomId);
    for (const member of members) {
      const level = Number(member.vip_level);
      if (Number.isInteger(level) && level > 0) vipLevels.set(member.user_id, level);
    }
  } catch (error) {
    console.warn('Room VIP roster unavailable; using regular chat bubbles:', error);
  }
  const messages: ChatMessage[] = rows.map(row => ({
    id: String(row.id),
    senderId: row.sender_id,
    senderName: names.get(row.sender_id)?.display_name ?? '',
    senderAvatar: imageUrl(names.get(row.sender_id)?.avatar_url),
    vipLevel: vipLevels.get(row.sender_id) ?? 0,
    text: row.event_kind === 'gift' && row.gift_event_id && structuredGiftIds.has(String(row.gift_event_id)) && row.body.includes(' | نتيجة الحظ')
      ? row.body.slice(row.body.lastIndexOf(' | نتيجة الحظ') + 3) : row.body,
    bubbleAsset: getStorageAsset('', row.decoration_bubble_url ?? null),
    timestamp: row.created_at,
  }));
  for (const row of giftResult.data ?? []) {
    const presentation = row.chat_presentation;
    if (!presentation?.giftName || !presentation.senderName || !presentation.receiverName) continue;
    messages.push({
      id: `gift:${row.id}`,
      senderId: row.sender_id,
      senderName: presentation.senderName,
      senderAvatar: imageUrl(presentation.senderAvatar),
      timestamp: row.created_at,
      text: '',
      isGiftNotice: true,
      giftInfo: {
        giftName: presentation.giftName,
        giftIcon: presentation.giftIcon,
        count: Number(row.quantity),
        receiverName: presentation.receiverName,
        receiverId: row.recipient_id,
        giftId: row.gift_id,
        thumbnailUrl: giftMedia(presentation.thumbnailUrl, null).thumbnailUrl,
        displayMode: giftPresentation({ display_mode: presentation.displayMode }).displayMode,
      },
    });
  }
  return messages.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) ||
    a.id.localeCompare(b.id, 'en', { numeric: true })).slice(-100);
}
