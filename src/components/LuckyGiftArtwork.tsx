import React, { useId } from 'react';

const giftIds = new Set(['lucky-clover', 'lucky-star', 'g11', 'lucky-horseshoe', 'lucky-crystal', 'lucky-treasure', 'lucky-crown']);
export const hasLuckyGiftArtwork = (id: string) => giftIds.has(id);

/** Original vector artwork for the seven lucky gifts; no external image dependency. */
export function LuckyGiftArtwork({ giftId }: { giftId: string }) {
  const uid = useId().replace(/:/g, '');
  const gold = 'url(#' + uid + '-gold)';
  const green = 'url(#' + uid + '-green)';
  const violet = 'url(#' + uid + '-violet)';
  let art: React.ReactNode;
  switch (giftId) {
    case 'lucky-clover':
      art = <><path d="M53 59Q67 76 45 88" fill="none" stroke={gold} strokeWidth="6" strokeLinecap="round"/>
      {[0,90,180,270].map(a => <path key={a} transform={'rotate('+a+' 50 48)'} d="M50 48C18 34 30 7 47 20C61 4 81 30 50 48Z" fill={green} stroke="#f7de84" strokeWidth="1.7"/>)}
      <circle cx="50" cy="48" r="6" fill={gold}/></>;
      break;
    case 'lucky-star':
      art = <><path d="M50 8 62 35 91 38 70 58 76 88 50 73 24 88 30 58 9 38 38 35Z" fill={gold} stroke="#ffecb5" strokeWidth="2"/>
      <path d="M50 15 50 53 15 40 41 37Z M50 53 72 80 68 57 86 40Z" fill="#fff4b7" opacity=".55"/><circle cx="50" cy="53" r="5" fill="#fffce8"/></>;
      break;
    case 'g11':
      art = <><path d="M50 10 84 29 84 70 50 90 16 70 16 29Z" fill={gold} stroke="#ffeab0" strokeWidth="2"/>
      <path d="M50 50 84 29 84 70 50 90Z" fill="#aa6714"/><path d="M16 29 50 50 50 90 16 70Z" fill="#e5a332"/>
      <g fill="#073c30"><ellipse cx="50" cy="29" rx="5" ry="3"/><ellipse cx="35" cy="38" rx="4" ry="3"/><ellipse cx="65" cy="20" rx="4" ry="3"/><ellipse cx="26" cy="48" rx="4" ry="5"/><ellipse cx="40" cy="70" rx="4" ry="5"/><ellipse cx="63" cy="59" rx="4" ry="5"/><ellipse cx="75" cy="44" rx="4" ry="5"/><ellipse cx="75" cy="66" rx="4" ry="5"/></g></>;
      break;
    case 'lucky-horseshoe':
      art = <><path d="M21 17 39 21 34 47Q30 72 50 72Q70 72 66 47L61 21 79 17 85 49Q91 91 50 91Q9 91 15 49Z" fill={gold} stroke="#ffeb9b" strokeWidth="2.5"/>
      <g fill="#754311">{[ [27,29],[25,43],[27,59],[39,78],[61,78],[73,59],[75,43],[73,29] ].map(([x,y])=><circle key={x+'-'+y} cx={x} cy={y} r="3"/>)}</g></>;
      break;
    case 'lucky-crystal':
      art = <><circle cx="50" cy="43" r="32" fill={violet} stroke="#e6d2ff" strokeWidth="2"/><path d="M27 34Q34 18 53 19" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".75"/>
      <path d="M50 25 54 38 67 43 54 48 50 61 46 48 33 43 46 38Z" fill="#fff6cb"/>
      <path d="M32 70H68L78 87H22Z" fill={gold} stroke="#ffe5a1" strokeWidth="2"/><ellipse cx="50" cy="87" rx="29" ry="5" fill="#a96b1c"/></>;
      break;
    case 'lucky-treasure':
      art = <><path d="M14 43Q14 17 36 17H64Q86 17 86 43Z" fill="#b45d25" stroke={gold} strokeWidth="5"/><rect x="13" y="42" width="74" height="42" rx="7" fill="#7c381c" stroke={gold} strokeWidth="4"/>
      <path d="M25 20V82M75 20V82M14 51H86" stroke={gold} strokeWidth="7"/><rect x="42" y="44" width="16" height="19" rx="4" fill={gold} stroke="#fff0b5"/><circle cx="50" cy="52" r="3" fill="#603612"/>
      <g fill={gold} stroke="#ffe8a0"><ellipse cx="24" cy="89" rx="12" ry="5"/><ellipse cx="78" cy="89" rx="12" ry="5"/><circle cx="85" cy="77" r="8"/></g></>;
      break;
    case 'lucky-crown':
      art = <><path d="M13 26 33 45 50 15 67 45 87 26 77 75H23Z" fill={gold} stroke="#fff0b5" strokeWidth="2.5"/><rect x="20" y="71" width="60" height="15" rx="5" fill={gold} stroke="#ffedab" strokeWidth="2"/>
      <path d="M50 40 60 54 50 68 40 54Z" fill={green} stroke="#fff1b3" strokeWidth="1.5"/><g fill="#fff2a5"><circle cx="13" cy="26" r="5"/><circle cx="50" cy="15" r="5"/><circle cx="87" cy="26" r="5"/></g></>;
      break;
    default: return null;
  }
  return <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={uid+'-gold'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff1ae"/><stop offset=".32" stopColor="#efc45b"/><stop offset=".65" stopColor="#b67920"/><stop offset="1" stopColor="#ffda75"/></linearGradient>
      <linearGradient id={uid+'-green'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#b4ff9e"/><stop offset=".45" stopColor="#22975c"/><stop offset="1" stopColor="#06442d"/></linearGradient>
      <radialGradient id={uid+'-violet'} cx=".35" cy=".25" r=".8"><stop stopColor="#e0c1ff"/><stop offset=".45" stopColor="#8559ce"/><stop offset="1" stopColor="#25154f"/></radialGradient>
    </defs>
    <ellipse cx="50" cy="91" rx="34" ry="5" fill="#000" opacity=".16"/>
    {art}
    <path d="M11 11 13 17 19 19 13 21 11 27 9 21 3 19 9 17Z M88 7 90 13 96 15 90 17 88 23 86 17 80 15 86 13Z" fill="#ffeab1" opacity=".85"/>
  </svg>;
}
