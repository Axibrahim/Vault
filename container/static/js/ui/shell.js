// The page shell: account menu, sidebar, the Send / Receive / Text tabs and the status bar.
// It only reads and rearranges what the other screens already put on the page, so every
// screen keeps working on its own. The wording lives in shell-format.js.
import { api } from "../core/api.js";
import { $ } from "./dom.js";
import { initialOf } from "./settings-format.js";
import {
  activeNav,
  connectionLabel,
  deviceNames,
  displayName,
  lastActivityLabel,
  pairedSummary,
  stepTab,
  syncLabel,
} from "./shell-format.js";
import { openSettings } from "../views/settings.js";
import { openAbout } from "../views/about.js";

const HOME_TABS = ["send", "receive", "text"];
const PHONE_WIDTH = "(max-width: 860px)";

let menuOpen = false;
let home = "send";
let lastActivityAt = null;      // ISO time of the newest transfer, for the "Last activity" cell
let lastTimer = null;

// ---------------------------------------------------------------- account menu

function setMenu(open) {
  menuOpen = open;
  $("menu-list").hidden = !open;
  $("menu-btn").setAttribute("aria-expanded", String(open));
}

// Called once the person is signed in.
export function showAccount(email) {
  const name = displayName(email);
  $("account-menu").hidden = false;
  $("menu-avatar").textContent = initialOf(email);
  $("menu-avatar-big").textContent = initialOf(email);
  $("menu-name").textContent = name;
  $("menu-title").textContent = name;
  $("menu-email").textContent = email;
  refreshLastActivity();
}

// Called when the session is gone.
export function hideAccount() {
  setMenu(false);
  $("account-menu").hidden = true;
  lastActivityAt = null;
  paintLast();
}

// ---------------------------------------------------------------- sidebar

const NAV = {
  transfer: () => document.dispatchEvent(new CustomEvent("vault-panel", { detail: "home" })),   // closes Settings and About
  activity: () => openSettings("activity"),
  devices: () => openSettings("devices"),
  settings: () => openSettings("security"),
  about: () => openAbout(),
};

function paintNav() {
  const active = activeNav(document.body.dataset.panel, document.body.dataset.stab);
  for (const button of document.querySelectorAll("#side-nav .nav-item")) {
    if (button.dataset.nav === active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
}

// ---------------------------------------------------------------- home tabs

const visibleTabs = () => HOME_TABS.filter((name) => $(`home-tab-${name}`).offsetParent !== null);

function moveInk() {
  const button = $(`home-tab-${home}`);
  if (button.offsetParent === null) return;
  $("home-ink").style.setProperty("--ink-x", `${button.offsetLeft}px`);
  $("home-ink").style.setProperty("--ink-w", `${button.offsetWidth}px`);
}

export function selectHome(name, { focus = false } = {}) {
  home = name;
  document.body.dataset.home = name;
  for (const id of HOME_TABS) {
    const on = id === name;
    $(`home-tab-${id}`).setAttribute("aria-selected", String(on));
    $(`home-tab-${id}`).tabIndex = on ? 0 : -1;
  }
  // the computer's panes and the phone's panes; the Text tab has no pane of its own (it is #clip-box)
  $("pane-send").hidden = name !== "send";
  $("pane-receive").hidden = name !== "receive";
  $("pane-send-phone").hidden = name !== "send";
  $("pane-receive-phone").hidden = name !== "receive";

  if (name === "text") {
    $("home-tab-text").dataset.unread = "false";
    delete $("clip-fab").dataset.unread;             // the new text has been seen
  }
  moveInk();
  if (focus) $(`home-tab-${name}`).focus();
}

// The text tab does not exist on a phone (the Text button opens a sheet instead).
function fitTabsToScreen() {
  if (home === "text" && matchMedia(PHONE_WIDTH).matches) selectHome("send");
  else moveInk();
}

// Something that needs an answer arrived on the phone: bring the Receive tab forward.
function watchIncoming() {
  const bring = () => {
    if (!$("incoming").hidden || !$("received-box").hidden) selectHome("receive");
  };
  const watcher = new MutationObserver(bring);
  watcher.observe($("incoming"), { attributes: true, attributeFilter: ["hidden"] });
  watcher.observe($("received-box"), { attributes: true, attributeFilter: ["hidden"] });
}

// Text that arrives while another tab is open puts a dot on the Text tab.
function watchText() {
  new MutationObserver(() => {
    const unread = $("clip-fab").dataset.unread === "true";
    if (unread && home === "text") delete $("clip-fab").dataset.unread;
    else $("home-tab-text").dataset.unread = String(unread);
  }).observe($("clip-fab"), { attributes: true, attributeFilter: ["data-unread"] });
}

// ---------------------------------------------------------------- status: top pills and the bottom bar

function paintStatus() {
  const state = $("session-dot").dataset.state || "offline";
  const label = connectionLabel(state);
  $("conn-pill").dataset.state = state;
  $("conn-label").textContent = label;
  $("stat-dot").dataset.state = state;
  $("stat-conn").textContent = label;

  const rows = [...document.querySelectorAll("#peer-list .peer")];
  const nameOf = (row) => (row.querySelector("span") || {}).textContent || "";
  const picked = rows.find((row) => row.dataset.selected === "true") || rows[0];
  $("sync-label").textContent = syncLabel(state, picked ? nameOf(picked) : "");

  const own = $("desktop-name").textContent || $("phone-view-name").textContent;
  const summary = pairedSummary(deviceNames(own, rows.map(nameOf)));
  $("stat-paired").textContent = summary.title;
  $("stat-names").textContent = summary.names;
}

function paintLast() {
  $("stat-last").textContent = lastActivityAt ? lastActivityLabel([{ at: lastActivityAt }]) : "No transfers yet";
}

// Asks for the newest transfer once, and again whenever one finishes. Failing quietly is fine: the cell just keeps its text.
export async function refreshLastActivity() {
  try {
    const { history } = await api("GET", "/api/transfers/history");
    const times = history.map((item) => new Date(item.at).getTime()).filter(Number.isFinite);
    lastActivityAt = times.length ? new Date(Math.max(...times)).toISOString() : null;
  } catch (err) {
    return;
  }
  paintLast();
}

function watchStatus() {
  const watcher = new MutationObserver(paintStatus);
  watcher.observe($("session-dot"), { attributes: true, attributeFilter: ["data-state"] });
  watcher.observe($("session-title"), { childList: true, characterData: true, subtree: true });
  watcher.observe($("peer-list"), { childList: true });
  watcher.observe($("desktop-name"), { childList: true, characterData: true, subtree: true });
  watcher.observe($("phone-view-name"), { childList: true, characterData: true, subtree: true });

  // a finished transfer is the newest activity
  let done = false;
  new MutationObserver(() => {
    const now = !$("transfer").hidden && $("transfer").dataset.state === "received";
    if (now && !done) setTimeout(refreshLastActivity, 1500);
    done = now;
  }).observe($("transfer"), { attributes: true, attributeFilter: ["data-state", "hidden"] });
}

// ---------------------------------------------------------------- start

export function initShell() {
  // account menu
  $("menu-btn").addEventListener("click", () => setMenu(!menuOpen));
  $("menu-settings").addEventListener("click", () => { setMenu(false); openSettings(); });
  $("about-btn").addEventListener("click", () => setMenu(false));
  $("menu-logout").addEventListener("click", () => { setMenu(false); $("logout-btn").click(); });
  document.addEventListener("click", (event) => {
    if (menuOpen && !$("account-menu").contains(event.target)) setMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menuOpen) {
      setMenu(false);
      $("menu-btn").focus();
    }
  });

  // sidebar
  for (const button of document.querySelectorAll("#side-nav .nav-item")) {
    button.addEventListener("click", () => NAV[button.dataset.nav]());
  }
  new MutationObserver(paintNav).observe(document.body, { attributes: true, attributeFilter: ["data-panel", "data-stab"] });
  paintNav();

  // home tabs
  for (const id of HOME_TABS) $(`home-tab-${id}`).addEventListener("click", () => selectHome(id));
  $("home-tabs").addEventListener("keydown", (event) => {
    const next = stepTab(visibleTabs(), home, event.key);
    if (!next) return;
    event.preventDefault();
    selectHome(next, { focus: true });
  });
  addEventListener("resize", fitTabsToScreen);
  selectHome("send");
  watchIncoming();
  watchText();

  // the dropzone opens the same chooser as the big button
  $("send-zone").addEventListener("click", () => $("send-btn").click());

  // status
  watchStatus();
  paintStatus();
  lastTimer = setInterval(paintLast, 60_000);
  return lastTimer;
}