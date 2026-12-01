import { formatCount } from './progress';

export const CROWN_CAPTION = 'Last week, among your current friends.';
export const NO_FRIENDS = "Add a friend to start this week's board.";
export const FRIENDS_LEAGUE_COPY =
  "Friends are on your weekly league together. They can challenge each other and see battle results. They don't see each other's sets.";
export const FRIEND_WEEK_SUBTITLE = "This week's league, and your battles together.";

/**
 * RANK over the score, high to low. A tie shares the rank, so the next person skips ahead: 1, 2, 2, 4.
 * Later score parts break the tie. Nothing about who arrived first does.
 */
export function rankLeague<T>(rows: readonly T[], score: (row: T) => readonly number[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => {
    const left = score(a);
    const right = score(b);
    for (let i = 0; i < left.length; i++) {
      if (left[i] !== right[i]) return right[i] - left[i];
    }
    return 0;
  });
  let rank = 1;
  return sorted.map((row, index) => {
    if (index > 0) {
      const prev = score(sorted[index - 1]);
      const cur = score(row);
      const tied = prev.length === cur.length && prev.every((n, i) => n === cur[i]);
      if (!tied) rank = index + 1;
    }
    return { ...row, rank };
  });
}

export function formatLeagueNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 10) / 10;
  if (Number.isInteger(rounded)) return formatCount(rounded);
  const [whole, frac] = rounded.toFixed(1).split('.');
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${formatCount(Math.abs(Number(whole)))}.${frac}`;
}
