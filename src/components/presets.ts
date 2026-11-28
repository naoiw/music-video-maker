import { reportError } from "./diagnostics";
import { snapshotFilterSettings, snapshotVisualSettings } from "./settings";
import { readSavedPresets, writeSavedPresets, readSavedVisualPresets, writeSavedVisualPresets } from "../services/settings";
import { addVisualPreset, defaultVisualSettings, parseVisualPresets, serializeVisualPresets, type VisualPreset, type VisualSettings } from "../services/visual-preset-schema";
import {
  addPreset, defaultFilterSettings, parsePresets, serializePresets,
  MAX_PRESETS, MAX_NAME_LENGTH, type FilterPreset, type FilterSettings,
} from "../services/preset-schema";

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing preset control: ${id}`);
  return node as T;
}

interface PresetControls<P extends { name: string }> {
  prefix: string;
  label: string;
  read: () => Promise<string | null>;
  write: (json: string) => Promise<void>;
  parse: (json: string) => P[] | null;
  serialize: (presets: readonly P[]) => string;
  add: (presets: readonly P[], name: string) => P[];
  apply: (preset: P) => void;
  reset: () => void;
}

async function initializePresetControls<P extends { name: string }>(config: PresetControls<P>): Promise<void> {
  const root = element<HTMLFieldSetElement>(`${config.prefix}-controls`);
  const name = element<HTMLInputElement>(`${config.prefix}-name`);
  const select = element<HTMLSelectElement>(`${config.prefix}-select`);
  const save = element<HTMLButtonElement>(`${config.prefix}-save`);
  const load = element<HTMLButtonElement>(`${config.prefix}-load`);
  const remove = element<HTMLButtonElement>(`${config.prefix}-delete`);
  const defaults = element<HTMLButtonElement>(`${config.prefix}-defaults`);
  const clear = element<HTMLButtonElement>(`${config.prefix}-clear`);
  const status = element<HTMLElement>(`${config.prefix}-status`);
  let presets: P[] = [];
  let busy = true;
  let readable = false;
  let confirmClear = false;
  name.maxLength = MAX_NAME_LENGTH;

  function updateControls(): void {
    name.disabled = busy || !readable;
    select.disabled = busy || !readable || !presets.length;
    save.disabled = busy || !readable || !name.value.trim() || presets.length >= MAX_PRESETS;
    load.disabled = remove.disabled = busy || !readable || !select.value;
    defaults.disabled = busy;
    clear.disabled = busy || (readable && presets.length === 0);
    clear.textContent = confirmClear ? "全削除を確定" : "全削除";
  }

  function render(selected = select.value): void {
    select.replaceChildren(new Option("プリセットを選択", ""));
    for (const preset of presets) select.add(new Option(preset.name, preset.name));
    select.value = presets.some(preset => preset.name === selected) ? selected : "";
    updateControls();
  }

  function cancelClear(): void {
    confirmClear = false;
    updateControls();
  }

  async function commit(next: P[], selected: string, message: string): Promise<void> {
    busy = true;
    cancelClear();
    status.textContent = "プリセットを保存しています…";
    try {
      await config.write(config.serialize(next));
      presets = next;
      readable = true;
      status.textContent = message;
      render(selected);
    } catch (error) {
      status.textContent = reportError("presets", error);
    } finally {
      busy = false;
      updateControls();
    }
  }

  // Selecting or naming a preset is not a filter edit. Do not invalidate audio preview.
  root.addEventListener("input", event => { event.stopPropagation(); cancelClear(); });
  root.addEventListener("change", event => { event.stopPropagation(); cancelClear(); });

  save.addEventListener("click", () => {
    if (root.matches(":disabled") || save.disabled) return;
    try {
      const next = config.add(presets, name.value);
      const selected = next[next.length - 1].name;
      void commit(next, selected, `「${selected}」を保存しました。`);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  });
  load.addEventListener("click", () => {
    if (root.matches(":disabled") || load.disabled) return;
    const selected = presets.find(preset => preset.name === select.value);
    if (!selected) return;
    cancelClear();
    config.apply(selected);
    status.textContent = `「${selected.name}」を適用しました。`;
  });
  remove.addEventListener("click", () => {
    if (root.matches(":disabled") || remove.disabled) return;
    const selected = select.value;
    void commit(presets.filter(preset => preset.name !== selected), "", `「${selected}」を削除しました。`);
  });
  defaults.addEventListener("click", () => {
    if (root.matches(":disabled") || defaults.disabled) return;
    cancelClear();
    config.reset();
    select.value = "";
    updateControls();
    status.textContent = `${config.label}を初期化しました。保存済みプリセットは維持します。`;
  });
  clear.addEventListener("click", () => {
    if (root.matches(":disabled") || clear.disabled) return;
    if (!confirmClear) {
      confirmClear = true;
      updateControls();
      status.textContent = "保存済みプリセットをすべて削除します。もう一度押すと確定します。";
      return;
    }
    void commit([], "", "プリセット一覧を初期化しました。");
  });

  updateControls();
  try {
    const raw = await config.read();
    const parsed = raw === null ? [] : config.parse(raw);
    if (!parsed) throw new Error("破損または未対応の形式です。");
    presets = parsed;
    readable = true;
    status.textContent = presets.length ? `${presets.length} 件のプリセットを読み込みました。` : "プリセットは未登録です。";
  } catch (error) {
    status.textContent = `${reportError("presets", error)} 全削除で初期化できます。`;
  } finally {
    busy = false;
    render("");
  }
}

export function initializePresets(applyFilters: (values: FilterSettings) => void): Promise<void> {
  return initializePresetControls<FilterPreset>({
    prefix: "preset",
    label: "音声フィルタ",
    read: readSavedPresets,
    write: writeSavedPresets,
    parse: parsePresets,
    serialize: serializePresets,
    add: (presets, name) => addPreset(presets, name, snapshotFilterSettings()),
    apply: preset => applyFilters(preset.filters),
    reset: () => applyFilters(defaultFilterSettings()),
  });
}

export function initializeVisualPresets(applyVisual: (values: VisualSettings) => void): Promise<void> {
  return initializePresetControls<VisualPreset>({
    prefix: "visual-preset",
    label: "映像設定",
    read: readSavedVisualPresets,
    write: writeSavedVisualPresets,
    parse: parseVisualPresets,
    serialize: serializeVisualPresets,
    add: (presets, name) => addVisualPreset(presets, name, snapshotVisualSettings()),
    apply: preset => applyVisual(preset.visual),
    reset: () => applyVisual(defaultVisualSettings()),
  });
}
