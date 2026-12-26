// The wording and small decisions of the page shell (top bar, sidebar, status bar).
// Plain functions with no page access, so they are easy to test.
import { relativeTime } from "./settings-format.js";

const CONNECTION = {
  ready: "Connected",
  busy: "Busy",
  blocked: "Needs attention",
  offline: "Not connected",
};

// "Connected", "Busy", ... for a session state. Anything unknown counts as offline.
export const connectionLabel = (state) => CONNECTION[state] || CONNECTION.offline;

// The second pill in the top bar.
export function syncLabel(state, peerName) {
  if (state === "ready") return peerName ? `Synced with ${peerName}` : "Synced with your device";
  if (state === "busy") return "Transfer in progress";
  if (state === "blocked") return "Waiting for folder access";
  return peerName ? `${peerName} is offline` : "Waiting for your device";
}

// "bahz" for bahz@example.com: the name shown next to the round badge.
export function displayName(email) {
  const name = String(email || "").split("@")[0].replace(/[._-]+/g, " ").trim();
  return name || "My account";
}

// Every device that takes part, this one included, without empty or repeated names.
export function deviceNames(own, peers) {
  const seen = new Set();
  const names = [];
  for (const raw of [...peers, own]) {
    const name = String(raw || "").trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

// { title, names } for the middle cell of the status bar: "iPhone 15 Pro ↔ Home PC" for a pair, a list for more.
export function pairedSummary(names) {
  if (names.length === 0) return { title: "Paired devices", names: "None yet" };
  const text = names.length === 2 ? `${names[0]} ↔ ${names[1]}` : names.join(" • ");
  return { title: `Paired devices (${names.length})`, names: text };
}

// The last cell: when the newest transfer in the history happened.
export function lastActivityLabel(items, now = Date.now()) {
  let newest = 0;
  for (const item of items || []) {
    const at = new Date(item.at).getTime();
    if (at > newest) newest = at;
  }
  return newest ? relativeTime(new Date(newest).toISOString(), now) : "No transfers yet";
}

// Which sidebar item is lit: the home screen, or one of the panels (Settings opens on a tab).
export function activeNav(panel, settingsTab) {
  if (panel === "about") return "about";
  if (panel !== "settings") return "transfer";
  if (settingsTab === "activity") return "activity";
  if (settingsTab === "devices") return "devices";
  return "settings";
}

// The tab the arrow keys move to, wrapping at both ends. `ids` are the tabs that can be seen right now.
export function stepTab(ids, current, key) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[key];
  if (!step || ids.length === 0) return null;
  const at = ids.indexOf(current);
  return ids[(at + step + ids.length) % ids.length];
}