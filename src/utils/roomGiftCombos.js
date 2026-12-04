/** Derive transient banners from confirmed room gift messages only.
 * @param {import('../types').ChatMessage[]} messages
 * @param {number} now
 */
export function buildRoomGiftCombos(messages,now){
 const seen=new Set(), combos=new Map();
 const ordered=[...messages].sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp)||a.id.localeCompare(b.id,'en'));
 for(const message of ordered){
  const gift=message.giftInfo,time=Date.parse(message.timestamp);
  if(!message.isGiftNotice||!message.id.startsWith('gift:')||!message.senderId||!message.senderName||!gift?.giftId||!gift.receiverId||!gift.giftName||!Number.isSafeInteger(gift.count)||gift.count<1||!Number.isFinite(time)||time>now+1000||seen.has(message.id))continue;
  seen.add(message.id);
  const key=JSON.stringify([message.senderId,gift.receiverId,gift.giftId]);
  const previous=combos.get(key);
  const count=previous&&time-previous.time<3000?previous.gift.count+gift.count:gift.count;
  combos.set(key,{message,gift:{...gift,count},time});
 }
 return [...combos.entries()].filter(([,entry])=>entry.time+3000>now).sort((a,b)=>a[1].time-b[1].time||a[0].localeCompare(b[0],'en')).slice(-2);
}
