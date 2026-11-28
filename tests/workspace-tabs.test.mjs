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
  const ids = ["page-video", "page-filters", "page-analysis"];
  const panels = ids.map(() => new Node({ role: "tabpanel" }));
  const tabs = ids.map(id => new Node({ "aria-controls": id }));
  const root = {
    querySelectorAll: () => tabs,
    getElementById: id => panels[ids.indexOf(id)],
  };
  initializeWorkspaceTabs(root);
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
  key(1, "ArrowRight", 2);
  key(2, "ArrowRight", 0);
  key(0, "ArrowLeft", 2);
  key(2, "Home", 0);
  key(0, "End", 2);
  tabs[1].fire("click");
  check(1);
  assert.equal(panels[1].value, "filter settings");
});

test("workspace markup keeps unique controls, optional tabs hidden, shared output visible", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const name of ["video", "filters", "analysis"]) {
    assert.ok(html.includes(`id="tab-${name}" aria-controls="page-${name}" aria-selected="${name === "video"}"`));
    assert.ok(html.includes(`id="page-${name}" role="tabpanel" aria-labelledby="tab-${name}"${name === "video" ? ">" : " hidden>"}`));
  }
  const video = html.indexOf('id="page-video"');
  const filters = html.indexOf('id="page-filters"');
  const analysis = html.indexOf('id="page-analysis"');
  const shared = html.indexOf('aria-labelledby="preview-title"');
  for (const id of ["select-audio", "select-visual", "output-settings"]) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(at > video && at < filters);
  }
  for (const id of ["filter-title", "preset-controls", "noise-enabled"]) {
    const at = html.indexOf(`id="${id}"`);
    assert.ok(at > filters && at < analysis);
  }
  assert.ok(html.indexOf('id="analyze-audio"') > analysis);
  assert.ok(html.indexOf('id="analysis-waveform"') < shared);
  for (const id of ["preview-start", "audio-preview", "export-filter-summary", "start-encode"]) {
    assert.ok(html.indexOf(`id="${id}"`) > shared);
  }
});
