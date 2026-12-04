/** Classify observed connectivity, not authentication or voice state. */
export function classifyNetwork(online, connection, recentSlow) {
 if (!online) return 'offline';
 if (connection && (['slow-2g','2g'].includes(connection.effectiveType) ||
   (typeof connection.rtt === 'number' && connection.rtt >= 900) ||
   (typeof connection.downlink === 'number' && connection.downlink > 0 && connection.downlink <= 0.4))) return 'weak';
 return recentSlow >= 2 ? 'weak' : 'normal';
}
