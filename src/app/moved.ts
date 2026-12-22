/**
 * The game was called something else until December 2026, and what a browser had saved is filed under that name: settings,
 * keys, lessons done, and which things its graphics driver cannot draw. Moved over once. Has to run before anything reads.
 */
const OLD = 'cagework.', NEW = 'headkicked.';
try {
  for (const k of Object.keys(localStorage)) if (k.startsWith(OLD)) { const to = NEW + k.slice(OLD.length); if (localStorage.getItem(to) === null) localStorage.setItem(to, localStorage.getItem(k)!); localStorage.removeItem(k); }
} catch { /* storage forbidden: nothing was saved */ }
export {};
