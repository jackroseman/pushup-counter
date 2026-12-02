import type { Battle } from './model';

const byId = new Map<string, Battle>();

export function rememberBattles(battles: readonly Battle[]): void {
  for (const battle of battles) byId.set(battle.id, battle);
}

export function rememberedBattle(id: string): Battle | undefined {
  return byId.get(id);
}

