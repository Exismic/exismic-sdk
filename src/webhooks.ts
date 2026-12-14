import { createHmac, timingSafeEqual } from "node:crypto";
import type { AudioWebhook } from "./types.js";

/** Pass the original request bytes before parsing JSON. */
export function verifyWebhook(
  rawBody: string | Uint8Array,
  signature: string | null | undefined,
  signingKey: string,
  options: { toleranceSeconds?: number; now?: Date } = {},
): boolean {
  const match = /^t=(\d{10,}),v1=([a-f0-9]{64})$/.exec(signature ?? "");
  if (!match || !signingKey) return false;

  const timestamp = Number(match[1]);
  const now = (options.now ?? new Date()).getTime() / 1000;
  const tolerance = options.toleranceSeconds ?? 300;
  if (!Number.isSafeInteger(timestamp) || !Number.isFinite(now) || !Number.isFinite(tolerance) ||
      tolerance < 0 || Math.abs(now - timestamp) > tolerance) return false;

  const expected = createHmac("sha256", signingKey).update(match[1] + ".").update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(match[2], "hex"));
}

export function parseWebhook(
  rawBody: string | Uint8Array,
  signature: string | null | undefined,
  signingKey: string,
  options?: Parameters<typeof verifyWebhook>[3],
): AudioWebhook {
  if (!verifyWebhook(rawBody, signature, signingKey, options)) throw Error("Invalid Exismic webhook signature.");
  const event = JSON.parse(typeof rawBody === "string" ? rawBody : Buffer.from(rawBody).toString("utf8")) as Partial<AudioWebhook> | null;
  if (!event || typeof event.id !== "string" || typeof event.createdAt !== "string" ||
      (event.type !== "job.completed" && event.type !== "job.failed") || !event.data ||
      typeof event.data.jobId !== "string" || typeof event.data.statusUrl !== "string" ||
      !["stem-splitter", "vocal-remover", "audio-transcription", "remove-pauses", "match-volume"].includes(event.data.toolId) ||
      event.data.status !== (event.type === "job.completed" ? "completed" : "failed")) {
    throw Error("Invalid Exismic webhook body.");
  }
  return event as AudioWebhook;
}
