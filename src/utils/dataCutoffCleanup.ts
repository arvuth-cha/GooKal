// Cleanup and cutoff guard for removing all records before October 2, 2026 (2569 B.E.)

export const DATA_CUTOFF_DATE_STR = '2026-10-02';
export const DATA_CUTOFF_TIMESTAMP = new Date('2026-10-02T00:00:00+07:00').getTime();

export function isOnOrAfterCutoffTimestamp(value: unknown): boolean {
  const ts = Number(value);
  return Number.isFinite(ts) && ts >= DATA_CUTOFF_TIMESTAMP;
}

export function isOnOrAfterCutoffDateStr(dateStr: unknown): boolean {
  if (typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  return trimmed >= DATA_CUTOFF_DATE_STR;
}

function filterJsonArrayInStorage(
  key: string,
  predicate: (item: any) => boolean
): void {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const filtered = parsed.filter(predicate);
    if (filtered.length !== parsed.length) {
      localStorage.setItem(key, JSON.stringify(filtered));
    }
  } catch {
    // Ignore malformed storage entries
  }
}

function filterDateKeyedObjectInStorage(key: string): void {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    let changed = false;
    const next: Record<string, any> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (isOnOrAfterCutoffDateStr(k) || !/^\d{4}-\d{2}-\d{2}$/.test(k)) {
        next[k] = v;
      } else {
        changed = true;
      }
    }
    if (changed) {
      localStorage.setItem(key, JSON.stringify(next));
    }
  } catch {
    // Ignore malformed storage entries
  }
}

/**
 * Purges all dated records prior to 2026-10-02 (2569-10-02) from localStorage on startup.
 */
export function purgeLegacyLocalStorageBeforeCutoff(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;

  try {
    const keys = Object.keys(localStorage);

    for (const key of keys) {
      // 1. Meal history (guest & Google-user scoped keys)
      if (key.startsWith('kalguru_history_v2') || key.startsWith('gookal_history_v2')) {
        filterJsonArrayInStorage(key, (item) => item && isOnOrAfterCutoffTimestamp(item.date));
        continue;
      }

      // 2. Water logs
      if (key === 'kalguru_water_logs_v1' || key === 'gookal_water_logs_v1') {
        filterJsonArrayInStorage(key, (log) => {
          if (!log || typeof log !== 'object') return false;
          if (log.dateStr) return isOnOrAfterCutoffDateStr(log.dateStr);
          return isOnOrAfterCutoffTimestamp(log.timestamp);
        });
        continue;
      }

      // 3. Body weight / measurements logs
      if (key === 'kalguru_weight_records_v1' || key === 'gookal_weight_records_v1') {
        filterJsonArrayInStorage(key, (rec) => {
          if (!rec || typeof rec !== 'object') return false;
          if (rec.date) return isOnOrAfterCutoffDateStr(rec.date);
          return isOnOrAfterCutoffTimestamp(rec.timestamp);
        });
        continue;
      }

      // 4. Intermittent fasting history
      if (key === 'kalguru_fasting_history_v1' || key === 'gookal_fasting_history_v1') {
        filterJsonArrayInStorage(key, (sess) => {
          if (!sess || typeof sess !== 'object') return false;
          return isOnOrAfterCutoffTimestamp(sess.endTime ?? sess.startTime);
        });
        continue;
      }

      // 5. Daily mood logs & AI coach audits keyed by YYYY-MM-DD
      if (
        key === 'kalguru_daily_mood_logs_v1' ||
        key === 'gookal_daily_mood_logs_v1' ||
        key === 'kalguru_ai_coach_audits_by_date' ||
        key === 'gookal_ai_coach_audits_by_date'
      ) {
        filterDateKeyedObjectInStorage(key);
        continue;
      }

      // 6. Health Center daily habit keys (kalguru_health_habits_YYYY-MM-DD)
      if (key.startsWith('kalguru_health_habits_')) {
        const datePart = key.slice('kalguru_health_habits_'.length);
        if (/^\d{4}-\d{2}-\d{2}$/.test(datePart) && !isOnOrAfterCutoffDateStr(datePart)) {
          localStorage.removeItem(key);
        }
      }
    }
  } catch (err) {
    console.warn('[GooKal] Failed to purge pre-cutoff local data:', err);
  }
}

export interface DayCopyRule {
  sourceDateStr: string;
  targetDateStr: string;
  flagKey: string;
}

export const REQUESTED_DAY_COPY_RULES: DayCopyRule[] = [
  {
    sourceDateStr: '2026-10-19',
    targetDateStr: '2026-10-18',
    flagKey: 'kalguru_day_copy_20261019_to_20261018_v1',
  },
  {
    sourceDateStr: '2026-10-16',
    targetDateStr: '2026-10-17',
    flagKey: 'kalguru_day_copy_20261016_to_20261017_v1',
  },
];

export function getLocalYYYYMMDD(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftTimestampToDateStr(ts: number, targetDateStr: string): number {
  const [y, m, day] = targetDateStr.split('-').map(Number);
  const d = new Date(ts);
  d.setFullYear(y, m - 1, day);
  return d.getTime();
}

/**
 * Applies requested one-time day copies (2026-10-19 -> 2026-10-18, 2026-10-16 -> 2026-10-17)
 * onto an in-memory history array, skipping deleted IDs and preventing duplicates.
 */
export function applyHistoryDayCopies<T extends { id: string; date: number }>(
  history: T[],
  deletedIds: Set<string> = new Set()
): { history: T[]; changed: boolean } {
  if (!Array.isArray(history) || history.length === 0) {
    return { history: history || [], changed: false };
  }

  let working = [...history];
  let changed = false;
  const existingIds = new Set(working.map((item) => item?.id).filter(Boolean));

  for (const rule of REQUESTED_DAY_COPY_RULES) {
    const alreadyApplied = typeof window !== 'undefined' && window.localStorage?.getItem(rule.flagKey) === '1';
    if (alreadyApplied) continue;

    const sourceItems = working.filter(
      (item) => item && item.id && Number.isFinite(Number(item.date)) && getLocalYYYYMMDD(Number(item.date)) === rule.sourceDateStr
    );

    if (sourceItems.length === 0) continue;

    for (const src of sourceItems) {
      const copyId = `copy-${rule.targetDateStr}-${src.id}`;
      if (existingIds.has(copyId) || deletedIds.has(copyId)) {
        continue;
      }
      const cloned: T = {
        ...src,
        id: copyId,
        date: shiftTimestampToDateStr(Number(src.date), rule.targetDateStr),
      };
      working.push(cloned);
      existingIds.add(copyId);
      changed = true;
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem(rule.flagKey, '1');
      } catch {}
    }
  }

  if (changed) {
    working.sort((a, b) => (Number(b.date) || 0) - (Number(a.date) || 0));
  }

  return { history: working, changed };
}

/**
 * Runs one-time day copies across localStorage keys (history, water, weight, mood, habits, coach audits).
 */
export function applyRequestedDayCopiesInLocalStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;

  try {
    const keys = Object.keys(localStorage);

    // 1. Meal history keys (guest & Google-user scoped)
    for (const key of keys) {
      if (key.startsWith('kalguru_history_v2') || key.startsWith('gookal_history_v2')) {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed) || parsed.length === 0) continue;
          const { history: updated, changed } = applyHistoryDayCopies(parsed);
          if (changed) {
            localStorage.setItem(key, JSON.stringify(updated));
          }
        } catch {}
      }
    }

    // 2. Water logs
    for (const waterKey of ['kalguru_water_logs_v1', 'gookal_water_logs_v1']) {
      try {
        const raw = localStorage.getItem(waterKey);
        if (!raw) continue;
        const logs = JSON.parse(raw);
        if (!Array.isArray(logs) || logs.length === 0) continue;
        const existingIds = new Set(logs.map((l: any) => l?.id).filter(Boolean));
        let waterChanged = false;

        for (const rule of REQUESTED_DAY_COPY_RULES) {
          const srcLogs = logs.filter((l: any) => l && (l.dateStr === rule.sourceDateStr || (l.timestamp && getLocalYYYYMMDD(Number(l.timestamp)) === rule.sourceDateStr)));
          const targetHasLogs = logs.some((l: any) => l && (l.dateStr === rule.targetDateStr || (l.timestamp && getLocalYYYYMMDD(Number(l.timestamp)) === rule.targetDateStr)));
          if (srcLogs.length === 0 || targetHasLogs) continue;

          for (const src of srcLogs) {
            const copyId = `copy-${rule.targetDateStr}-${src.id}`;
            if (existingIds.has(copyId)) continue;
            logs.push({
              ...src,
              id: copyId,
              dateStr: rule.targetDateStr,
              timestamp: src.timestamp ? shiftTimestampToDateStr(Number(src.timestamp), rule.targetDateStr) : new Date(`${rule.targetDateStr}T12:00:00+07:00`).getTime(),
            });
            existingIds.add(copyId);
            waterChanged = true;
          }
        }

        if (waterChanged) {
          localStorage.setItem(waterKey, JSON.stringify(logs));
        }
      } catch {}
    }

    // 3. Date-keyed object stores (mood logs, AI coach audits)
    for (const objKey of ['kalguru_daily_mood_logs_v1', 'gookal_daily_mood_logs_v1', 'kalguru_ai_coach_audits_by_date', 'gookal_ai_coach_audits_by_date']) {
      try {
        const raw = localStorage.getItem(objKey);
        if (!raw) continue;
        const obj = JSON.parse(raw);
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
        let objChanged = false;
        for (const rule of REQUESTED_DAY_COPY_RULES) {
          if (obj[rule.sourceDateStr] && !obj[rule.targetDateStr]) {
            const cloned = { ...obj[rule.sourceDateStr] };
            if ('dateStr' in cloned) cloned.dateStr = rule.targetDateStr;
            obj[rule.targetDateStr] = cloned;
            objChanged = true;
          }
        }
        if (objChanged) {
          localStorage.setItem(objKey, JSON.stringify(obj));
        }
      } catch {}
    }

    // 4. Health Center daily habit keys
    for (const rule of REQUESTED_DAY_COPY_RULES) {
      const srcHabitKey = `kalguru_health_habits_${rule.sourceDateStr}`;
      const dstHabitKey = `kalguru_health_habits_${rule.targetDateStr}`;
      const srcVal = localStorage.getItem(srcHabitKey);
      if (srcVal && !localStorage.getItem(dstHabitKey)) {
        localStorage.setItem(dstHabitKey, srcVal);
      }
    }
  } catch (err) {
    console.warn('[GooKal] Failed to apply day copies:', err);
  }
}
