import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeWorkspaceTabs } from "../src/components/workspace-tabs.ts";

test("workspace tabs preserve panels and support click and keyboard navigation", () => {
  class Node {
    constructor(attrs = {}) {
      this.attrs = new Map(Object.entries(attrs));
      this.listeners = new Map();
      this.hidden = false;
      this.tabIndex = 0;
      this.focused = false;
      this.value = "unchanged";
    }
    getAttribute(name) { return this.attrs.get(name) ?? null; }
    setAttribute(name, value) { this.attrs.set(name, value); }
    addEventListener(name, fn) { this.listeners.set(name, fn); }
    focus() { this.focused = true; }
    fire(name, event) { this.listeners.get(name)(event); }
  }
  const ids = ["page-video", "page-audio"];
  const panels = ids.map(() => new Node({ role: "tabpanel" }));
  const tabs = ids.map(id => new Node({ "aria-controls": id }));
  const root = {
    querySelectorAll: () => tabs,
    getElementById: id => panels[ids.indexOf(id)],
  };
  const activated = [];
  initializeWorkspaceTabs(root, panel => activated.push(panel));
  function check(index) {
    assert.deepEqual(panels.map(panel => panel.hidden), ids.map((_, i) => i !== index));
    assert.deepEqual(tabs.map(tab => tab.getAttribute("aria-selected")), ids.map((_, i) => String(i === index)));
    assert.deepEqual(tabs.map(tab => tab.tabIndex), ids.map((_, i) => i === index ? 0 : -1));
  }
  function key(index, key, expected) {
    let prevented = false;
    tabs[index].fire("keydown", { key, preventDefault() { prevented = true; } });
    assert.ok(prevented);
    check(expected);
    assert.ok(tabs[expected].focused);
  }
  check(0);
  panels[1].value = "filter settings";
  tabs[1].fire("click");
  check(1);
  key(1, "ArrowRight", 0);
  key(0, "ArrowRight", 1);
  key(0, "ArrowLeft", 1);
  key(1, "Home", 0);
  key(0, "End", 1);
  tabs[1].fire("click");
  check(1);
  assert.equal(panels[1].value, "filter settings");
  assert.equal(activated.at(-1), panels[1]);
});

test("workspace markup separates video creation from audio adjustment", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal((html.match(/role="tab"/g) ?? []).length, 2);
  for (const name of ["video", "audio"]) {
    assert.ok(html.includes(`id="tab-${name}" aria-controls="page-${name}" aria-selected="${name === "video"}"`));
    assert.ok(html.includes(`id="page-${name}" role="tabpanel" aria-labelledby="tab-${name}"${name === "video" ? ">" : " hidden>"}`));
  }
  const video = html.indexOf('id="page-video"');
  const audio = html.indexOf('id="page-audio"');
  const end = html.indexOf("</main>");
  for (const id of ["select-audio", "select-visual", "output-settings", "visual-preview", "export-title", "start-encode", "export-filter-summary"]) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(at > video && at < audio, id);
  }
  for (const id of ["filter-title", "preset-controls", "noise-enabled", "analyze-audio", "analysis-waveform", "preview-start", "audio-preview", "audio-adjust-source"]) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(at > audio && at < end, id);
  }
});
