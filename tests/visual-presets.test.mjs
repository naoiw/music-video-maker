import test from "node:test";
import assert from "node:assert/strict";
import { defaultSettings, parseOutputSettings, visualPresetIds } from "../src/services/settings-schema.ts";
import { filterIds } from "../src/services/preset-schema.ts";
import { addVisualPreset, defaultVisualSettings, validateVisualSettings, parseVisualPresets, serializeVisualPresets } from "../src/services/visual-preset-schema.ts";

test("visual presets store only visual settings and preserve unrelated settings", () => {
  const values = { ...defaultSettings(), resolution: "1080x1920", fps: "60", "foreground-percent": 65, "blur-background": false, encoder: "nvenc", "gain-enabled": true };
  const presets = addVisualPreset([], "  Portrait  ", values);
  assert.deepEqual(parseVisualPresets(serializeVisualPresets(presets)), presets);
  const visual = presets[0].visual;
  assert.deepEqual(Object.keys(visual), visualPresetIds);
  assert.ok(filterIds.every(id => !Object.hasOwn(visual, id)));
  const applied = { ...defaultSettings(), encoder: "cpu", "gain-enabled": true, ...visual };
  assert.equal(applied.encoder, "cpu");
  assert.equal(applied["gain-enabled"], true);
  assert.equal(parseOutputSettings(applied).fit, "contain");
  assert.equal(parseOutputSettings(applied).foregroundPercent, 65);
  assert.equal(parseOutputSettings({ ...applied, "blur-background": true }).fit, "blurred");
  assert.equal(parseOutputSettings({ ...applied, fit: "cover", "blur-background": true }).fit, "cover");
});

test("visual presets validate size steps, duplicate names, schema and limits", () => {
  const defaults = defaultVisualSettings();
  const presets = addVisualPreset([], "One", defaults);
  assert.throws(() => addVisualPreset(presets, " one ", defaults));
  assert.throws(() => addVisualPreset([], "Bad", { ...defaults, "foreground-percent": 67 }));
  assert.equal(validateVisualSettings({ ...defaults, "blur-background": "true" }), null);
  assert.equal(validateVisualSettings({}), null);
  assert.equal(parseVisualPresets(JSON.stringify({ version: 1, presets: [presets[0], presets[0]] })), null);
  assert.equal(parseVisualPresets('{"version":2,"presets":[]}'), null);
  assert.deepEqual(parseVisualPresets(serializeVisualPresets([])), []);
  assert.throws(() => addVisualPreset(Array.from({ length: 50 }, (_, i) => ({ name: String(i), visual: defaults })), "Extra", defaults));
});
