import type { ActualEncoder, Encoder } from "./settings-schema.ts";

export const encoderLabels: Record<Encoder, string> = {
  cpu: "CPU (libx264)",
  auto: "自動（GPU優先）",
  nvenc: "NVIDIA NVENC",
  qsv: "Intel Quick Sync",
  amf: "AMD AMF",
  videotoolbox: "Apple VideoToolbox",
};

export function qualityLabel(encoder: Encoder, quality: number): string {
  const tier = quality === 16 ? "高画質" : quality === 24 ? "容量優先" : "標準";
  return encoder === "cpu" ? `${tier} (CRF ${quality})` : tier;
}

export function bitrateLabel(encoder: Encoder, quality: number, bitrateKbps: number): string {
  return bitrateKbps > 0 ? `映像 ${bitrateKbps} kbps（目標）` : qualityLabel(encoder, quality);
}

export interface EncoderCapability {
  encoder: Exclude<ActualEncoder, "cpu">;
  available: boolean;
  reason: string | null;
}

export interface EncoderDetectionState {
  detecting: boolean;
  detected: boolean;
  detectionError: boolean;
  capabilities: EncoderCapability[];
}

export function encoderChoice(encoder: EncoderCapability["encoder"], chosen: Encoder, state: EncoderDetectionState) {
  const info = state.capabilities.find(item => item.encoder === encoder);
  return {
    disabled: !info?.available && encoder !== chosen,
    label: encoderLabels[encoder] + (info?.available ? "" : state.detected ? "（利用不可）" : "（未検出）"),
    reason: info?.reason ?? "",
  };
}

export function encoderStatusText(available: boolean, chosen: Encoder, state: EncoderDetectionState): string {
  if (!available) return "FFmpeg が必要です。";
  if (state.detecting) return "GPU の試験エンコードを実行中…";
  if (state.detectionError) return "GPU の検出に失敗しました。CPU は利用できます。";
  if (!state.detected) return "GPU は未検出です。";
  const ready = state.capabilities.filter(item => item.available);
  if (chosen !== "cpu" && chosen !== "auto" && !ready.some(item => item.encoder === chosen)) {
    return "選択した GPU は利用できないため、生成時に再検査して CPU へ切り替えます。";
  }
  return ready.length
    ? `利用可能: ${ready.map(item => encoderLabels[item.encoder]).join(" / ")}（生成時に再検査）`
    : "利用可能な GPU はありません。CPU で生成できます。";
}

export function encoderDetectionBlocksExport(encoder: Encoder, detecting: boolean): boolean {
  return detecting && encoder !== "cpu";
}
