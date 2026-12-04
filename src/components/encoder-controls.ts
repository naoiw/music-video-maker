import { reportError } from "./diagnostics";
import { encoderChoice, encoderStatusText, encoderDetectionBlocksExport, qualityLabel, type EncoderDetectionState } from "../services/encoder";
import type { Encoder } from "../services/settings-schema";
import { getEncoderCapabilities } from "../services/video";

export interface EncoderControls {
  refresh(bitrateKbps: number): void;
  detect(): Promise<void>;
  blocksExport(encoder: Encoder): boolean;
}

/** Keep detection and option rendering separate from the export job lifecycle. */
export function initializeEncoderControls(
  available: boolean,
  isEncoding: () => boolean,
  onChange: () => void,
): EncoderControls {
  const quality = document.querySelector<HTMLSelectElement>("#quality");
  const encoder = document.querySelector<HTMLSelectElement>("#encoder");
  const encoderStatus = document.querySelector<HTMLElement>("#encoder-status");
  const detectButton = document.querySelector<HTMLButtonElement>("#detect-encoders");
  if (!quality || !encoder || !encoderStatus || !detectButton) {
    throw new Error("Missing encoder elements");
  }
  const state: EncoderDetectionState = {
    detecting: false,
    detected: false,
    detectionError: false,
    capabilities: [],
  };

  function refreshChoices(): void {
    const chosen = encoder!.value as Encoder;
    for (const option of encoder!.options) {
      const key = option.value as Encoder;
      if (key === "cpu" || key === "auto") continue;
      // Keep a restored unavailable selection to allow explicit fallback.
      const choice = encoderChoice(key, chosen, state);
      option.disabled = choice.disabled;
      option.textContent = choice.label;
      option.title = choice.reason;
    }
    for (const option of quality!.options) {
      option.textContent = qualityLabel(chosen, Number(option.value));
    }
    detectButton!.disabled = !available || isEncoding() || state.detecting;
    encoderStatus!.textContent = encoderStatusText(available, chosen, state);
  }

  async function detect(): Promise<void> {
    if (!available || isEncoding() || state.detecting) return;
    state.detecting = true;
    state.detectionError = false;
    refreshChoices();
    if (encoder!.value !== "cpu") onChange();
    try {
      state.capabilities = await getEncoderCapabilities();
    } catch (error) {
      state.capabilities = [];
      state.detectionError = true;
      reportError("runtime", error);
    } finally {
      state.detecting = false;
      state.detected = true;
      refreshChoices();
      if (encoder!.value !== "cpu") onChange();
    }
  }

  detectButton.addEventListener("click", () => { void detect(); });
  return {
    refresh(bitrateKbps) {
      quality.disabled = bitrateKbps > 0;
      refreshChoices();
    },
    detect,
    blocksExport: encoder => encoderDetectionBlocksExport(encoder, state.detecting),
  };
}
