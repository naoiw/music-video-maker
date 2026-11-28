import test from "node:test";
import assert from "node:assert/strict";
import { bitrateLabel, encoderLabels, qualityLabel, encoderChoice, encoderStatusText, encoderDetectionBlocksExport } from "../src/services/encoder.ts";
import { settingsFields } from "../src/services/settings-schema.ts";
import { filterIds } from "../src/services/preset-schema.ts";

test("GPU options have distinct labels; quality tiers are not labeled CRF", () => {
  for (const encoder of settingsFields.encoder.options) {
    assert.ok(encoderLabels[encoder]);
    for (const quality of [16, 20, 24]) {
      assert.equal(qualityLabel(encoder, quality).includes("CRF"), encoder === "cpu");
    }
  }
  assert.equal(new Set(Object.values(encoderLabels)).size, 6);
  assert.ok(!filterIds.includes("encoder"));
});

test("explicit bitrate uses the same label regardless of encoder and is not a filter preset", () => {
  for (const encoder of settingsFields.encoder.options) {
    assert.equal(bitrateLabel(encoder, 20, 1000), "映像 1000 kbps（目標）");
    assert.equal(bitrateLabel(encoder, 20, 0), qualityLabel(encoder, 20));
  }
  assert.ok(!filterIds.includes("bitrate"));
});

test("GPU detection keeps explicit selections, reports failures and allows CPU export", () => {
  const initial = { detecting: false, detected: false, detectionError: false, capabilities: [] };
  assert.equal(encoderChoice("nvenc", "auto", initial).disabled, true);
  assert.match(encoderChoice("nvenc", "auto", initial).label, /未検出/);
  const detected = { ...initial, detected: true, capabilities: [
    { encoder: "nvenc", available: false, reason: "driver" },
    { encoder: "qsv", available: true, reason: null },
  ] };
  assert.equal(encoderChoice("nvenc", "auto", detected).disabled, true);
  assert.equal(encoderChoice("nvenc", "nvenc", detected).disabled, false);
  assert.equal(encoderChoice("nvenc", "nvenc", detected).reason, "driver");
  assert.equal(encoderChoice("qsv", "auto", detected).disabled, false);
  assert.match(encoderStatusText(true, "auto", detected), /Intel Quick Sync/);
  assert.match(encoderStatusText(true, "nvenc", detected), /CPU へ切り替え/);
  assert.match(encoderStatusText(true, "auto", { ...detected, capabilities: [] }), /CPU で生成/);
  assert.match(encoderStatusText(true, "auto", { ...detected, detectionError: true }), /検出に失敗/);
  assert.match(encoderStatusText(false, "auto", detected), /FFmpeg/);
  assert.equal(encoderDetectionBlocksExport("cpu", true), false);
  assert.equal(encoderDetectionBlocksExport("auto", true), true);
  assert.equal(encoderDetectionBlocksExport("nvenc", false), false);
});
