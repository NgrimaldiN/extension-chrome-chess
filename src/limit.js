export const MAX_LIMIT = 10;

// The limit in force today. A change waits for its day, so nobody can raise
// their limit halfway through a bad evening.
export function resolveLimit(settings, today) {
  const { dailyDefeatLimit: current, pendingDailyDefeatLimit: pending } = settings ?? {};

  if (pending && pending.effectiveDateKey <= today) {
    return { chosen: true, limit: pending.value, nextLimit: null };
  }

  return { chosen: current != null, limit: current ?? 1, nextLimit: pending?.value ?? null };
}

// The first choice applies at once, so it has to leave at least one game.
export function lowestFirstLimit(defeats) {
  return Math.min(defeats + 1, MAX_LIMIT);
}

export function changeLimit({ settings, value, defeats, today, tomorrow }) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_LIMIT) {
    return null;
  }

  const { chosen, limit } = resolveLimit(settings, today);

  if (!chosen) {
    return value < lowestFirstLimit(defeats)
      ? null
      : { dailyDefeatLimit: value, pendingDailyDefeatLimit: null };
  }

  return {
    dailyDefeatLimit: limit,
    pendingDailyDefeatLimit:
      value === limit ? null : { value, effectiveDateKey: tomorrow },
  };
}
