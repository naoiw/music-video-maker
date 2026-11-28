import { defaultSettings, validateSettings, visualPresetIds, type SettingsValues } from "./settings-schema.ts";
import { MAX_PRESETS, PRESET_VERSION, normalizePresetName } from "./preset-schema.ts";

export type VisualSettings = Pick<SettingsValues, (typeof visualPresetIds)[number]>;
export interface VisualPreset {
  name: string;
  visual: VisualSettings;
}

export function validateVisualSettings(value: unknown): VisualSettings | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (!visualPresetIds.every(id => Object.hasOwn(record, id))) return null;
  const combined = { ...defaultSettings(), ...Object.fromEntries(visualPresetIds.map(id => [id, record[id]])) };
  const valid = validateSettings(combined);
  return valid ? Object.fromEntries(visualPresetIds.map(id => [id, valid[id]])) as VisualSettings : null;
}

export function defaultVisualSettings(): VisualSettings {
  const defaults = defaultSettings();
  return Object.fromEntries(visualPresetIds.map(id => [id, defaults[id]])) as VisualSettings;
}

export function addVisualPreset(presets: readonly VisualPreset[], rawName: string, values: unknown): VisualPreset[] {
  const name = normalizePresetName(rawName);
  if (!name) throw new Error("プリセット名は1～40文字で指定してください。");
  if (presets.some(preset => preset.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("同じ名前のプリセットがあります。別の名前を指定してください。");
  }
  if (presets.length >= MAX_PRESETS) throw new Error("プリセットの上限は50件です。");
  const visual = validateVisualSettings(values);
  if (!visual) throw new Error("映像の設定値を確認してください。");
  return [...presets, { name, visual }];
}

function validatePresets(value: unknown): VisualPreset[] | null {
  if (!Array.isArray(value) || value.length > MAX_PRESETS) return null;
  let presets: VisualPreset[] = [];
  try {
    for (const entry of value) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return null;
      presets = addVisualPreset(presets, entry.name, entry.visual);
    }
    return presets;
  } catch {
    return null;
  }
}

export function parseVisualPresets(raw: string): VisualPreset[] | null {
  try {
    const value = JSON.parse(raw);
    return value?.version === PRESET_VERSION ? validatePresets(value.presets) : null;
  } catch {
    return null;
  }
}

export function serializeVisualPresets(presets: readonly VisualPreset[]): string {
  const valid = validatePresets(presets);
  if (!valid) throw new Error("プリセットの設定が無効です。");
  return JSON.stringify({ version: PRESET_VERSION, presets: valid });
}
