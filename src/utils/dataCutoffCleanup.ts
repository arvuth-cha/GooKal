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
