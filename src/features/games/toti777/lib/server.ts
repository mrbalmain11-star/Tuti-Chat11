import { stagingBackend } from '../../../../services/stagingBackend';
import type { Round } from './royal-game';

export type Leader = { id: string; name: string; total: number; image: string | null };
export type GameState = { balance: number | null; history: Round[]; enabled: boolean; leaders?: Leader[] };

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!stagingBackend) throw new Error('Games backend unavailable');
  const { data, error } = await stagingBackend.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const readGame = () => rpc<GameState>('totichat_777_state');
export const playRound = (id: string, amount: number) =>
  rpc<{ round: Round; state: GameState }>('totichat_777_spin', { p_request: id, p_stake: amount });
export const readAdmin = () => rpc<Round[]>('totichat_777_admin');
