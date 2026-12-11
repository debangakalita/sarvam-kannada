// crypto.randomUUID only exists on secure pages (https:// or localhost). Opening
// the dev server from a phone over http://192.168.x.x doesn't count, so fall back
// to a simple unique id there.
export function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
