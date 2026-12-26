import test from "node:test";
import assert from "node:assert/strict";

import {
  activeNav,
  connectionLabel,
  deviceNames,
  displayName,
  lastActivityLabel,
  pairedSummary,
  stepTab,
  syncLabel,
} from "../../static/js/ui/shell-format.js";

test("each session state has its own label, and an unknown one counts as offline", () => {
  assert.equal(connectionLabel("ready"), "Connected");
  assert.equal(connectionLabel("busy"), "Busy");
  assert.equal(connectionLabel("blocked"), "Needs attention");
  assert.equal(connectionLabel("offline"), "Not connected");
  assert.equal(connectionLabel("nonsense"), "Not connected");
  assert.equal(connectionLabel(undefined), "Not connected");
});

test("the sync pill names the device only when it knows it", () => {
  assert.equal(syncLabel("ready", "iPhone 15 Pro"), "Synced with iPhone 15 Pro");
  assert.equal(syncLabel("ready", ""), "Synced with your device");
  assert.equal(syncLabel("busy", "iPhone"), "Transfer in progress");
  assert.equal(syncLabel("blocked", "iPhone"), "Waiting for folder access");
  assert.equal(syncLabel("offline", "Pixel 8"), "Pixel 8 is offline");
  assert.equal(syncLabel("offline", ""), "Waiting for your device");
});

test("the name next to the badge comes from the email", () => {
  assert.equal(displayName("bahz@example.com"), "bahz");
  assert.equal(displayName("amro.ibrahim_x@example.com"), "amro ibrahim x");
  assert.equal(displayName("@example.com"), "My account");
  assert.equal(displayName(""), "My account");
  assert.equal(displayName(null), "My account");
});

test("the device list has no blanks and no repeats, with this device last", () => {
  assert.deepEqual(deviceNames("Home PC", ["iPhone", "", "iPhone", "  Pixel 8  "]), ["iPhone", "Pixel 8", "Home PC"]);
  assert.deepEqual(deviceNames("", []), []);
  assert.deepEqual(deviceNames("Home PC", ["Home PC"]), ["Home PC"]);
  assert.deepEqual(deviceNames(undefined, [null, "iPhone"]), ["iPhone"]);
});

test("two devices read as a pair, more read as a list, none says so", () => {
  assert.deepEqual(pairedSummary([]), { title: "Paired devices", names: "None yet" });
  assert.deepEqual(pairedSummary(["iPhone"]), { title: "Paired devices (1)", names: "iPhone" });
  assert.deepEqual(pairedSummary(["iPhone", "Home PC"]), { title: "Paired devices (2)", names: "iPhone ↔ Home PC" });
  assert.deepEqual(pairedSummary(["a", "b", "c"]), { title: "Paired devices (3)", names: "a • b • c" });
});

test("last activity is the newest transfer, however the list is ordered", () => {
  const now = Date.parse("2026-11-20T12:00:00Z");
  const items = [{ at: "2026-11-20T11:00:00Z" }, { at: "2026-11-20T11:58:00Z" }, { at: "2026-11-01T00:00:00Z" }];
  assert.equal(lastActivityLabel(items, now), "2 min ago");
  assert.equal(lastActivityLabel([], now), "No transfers yet");
  assert.equal(lastActivityLabel(undefined, now), "No transfers yet");
  assert.equal(lastActivityLabel([{ at: "not a date" }], now), "No transfers yet");
  assert.match(lastActivityLabel([{ at: "2026-11-20T11:58:00Z" }]), /ago|Dec|Nov|\d{4}/);   // default clock
});

test("the sidebar lights the home screen, or the panel that is open", () => {
  assert.equal(activeNav(undefined, undefined), "transfer");
  assert.equal(activeNav("about", undefined), "about");
  assert.equal(activeNav("settings", "activity"), "activity");
  assert.equal(activeNav("settings", "devices"), "devices");
  assert.equal(activeNav("settings", "security"), "settings");
  assert.equal(activeNav("settings", undefined), "settings");
});

test("arrow keys move between tabs and wrap around; other keys do nothing", () => {
  const tabs = ["send", "receive", "text"];
  assert.equal(stepTab(tabs, "send", "ArrowRight"), "receive");
  assert.equal(stepTab(tabs, "text", "ArrowRight"), "send");
  assert.equal(stepTab(tabs, "send", "ArrowLeft"), "text");
  assert.equal(stepTab(["send", "receive"], "receive", "ArrowRight"), "send");
  assert.equal(stepTab(tabs, "send", "Enter"), null);
  assert.equal(stepTab([], "send", "ArrowRight"), null);
});