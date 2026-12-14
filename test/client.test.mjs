import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { Exismic, ExismicApiError, ExismicJobError, parseWebhook, verifyWebhook } from "../dist/index.js";

const jobId = "b44ec3cc-022c-4a6c-a66d-c94def53bb0b";
const base = "https://api.example.test/api/v1";
const file = new File([Uint8Array.of(1, 2, 3)], "clip.wav", { type: "audio/wav" });
const submitted = { success: true, jobId, toolId: "audio-transcription", status: "queued", statusUrl: `${base}/jobs/${jobId}` };
const download = { id: "transcript", label: "Transcript", url: "https://files.example.test/signed", fileName: "clip.txt", mimeType: "text/plain", sizeBytes: 3 };
const complete = { ...submitted, status: "completed", data: { files: [download] }, usage: { creditsDeducted: 8, remainingCredits: 42 } };

test("retries the same multipart upload with its original idempotency key", async () => {
  const keys = [];
  const sdk = new Exismic({ apiKey: "example-key", baseUrl: base, fetch: async (url, init) => {
    assert.equal(url, base + "/tools/audio-transcription");
    assert.equal(init.headers.get("Authorization"), "Bearer example-key");
    assert.equal(init.headers.get("Content-Type"), null);
    assert.equal(init.body.get("file").name, "clip.wav");
    assert.equal(init.body.get("language"), "en");
    keys.push(init.headers.get("Idempotency-Key"));
    if (keys.length === 1) return Response.json({ code: "UPLOAD_IN_PROGRESS" }, { status: 409, headers: { "Retry-After": "0" } });
    return Response.json(submitted, { status: 202 });
  } });
  assert.deepEqual(await sdk.audio.transcribe(file, { language: "en", idempotencyKey: "episode-1" }), submitted);
  assert.deepEqual(keys, ["episode-1", "episode-1"]);
});

test("reuses the generated key after a lost response and respects a long Retry-After", async () => {
  let calls = 0;
  let firstKey;
  const sdk = new Exismic({ apiKey: "example-key", baseUrl: base, maxRetryDelayMs: 0, fetch: async (_url, init) => {
    const key = init.headers.get("Idempotency-Key");
    calls++;
    if (calls === 1) { firstKey = key; throw Error("connection closed"); }
    assert(firstKey);
    assert.equal(key, firstKey);
    return Response.json({ error: "Try later", code: "RATE_LIMITED" }, {
      status: 429, headers: { "Retry-After": "60", "X-Request-Id": "request-123" },
    });
  } });
  await assert.rejects(sdk.run("generate-text", { prompt: "hello" }), error => error instanceof ExismicApiError &&
    error.status === 429 && error.requestId === "request-123" && error.retryAfterMs === 60_000);
  assert.equal(calls, 2);
});

test("does not retry a different-payload conflict or follow redirects with a key", async () => {
  let calls = 0;
  const sdk = new Exismic({ apiKey: "example-key", baseUrl: base, fetch: async (_url, init) => {
    calls++;
    assert.equal(init.redirect, "manual");
    return Response.json({ error: "Conflict", code: "IDEMPOTENCY_CONFLICT" }, { status: 409 });
  } });
  await assert.rejects(sdk.run("qr-code", { value: "hello" }), error => error.code === "IDEMPOTENCY_CONFLICT" && !error.retryable);
  assert.equal(calls, 1);
});

test("waits for a job and downloads a signed file without API credentials", async () => {
  const sdk = new Exismic({ apiKey: "example-key", baseUrl: base, fetch: async (url, init) => {
    if (String(url) === download.url) {
      assert.equal(init.headers, undefined);
      return new Response("abc");
    }
    assert.equal(url, base + "/jobs/" + jobId);
    return Response.json(complete);
  } });
  const job = await sdk.waitForJob(submitted);
  assert.deepEqual(job, complete);
  assert.equal((await sdk.download(job.data.files[0])).toString(), "abc");
});

test("reports a failed job without polling again", async () => {
  let calls = 0;
  const sdk = new Exismic({ apiKey: "example-key", baseUrl: base, fetch: async () => {
    calls++;
    return Response.json({ ...submitted, status: "failed", error: { code: "NO_SPEECH", message: "No speech detected." } });
  } });
  await assert.rejects(sdk.waitForJob(jobId), error => error instanceof ExismicJobError && error.message === "No speech detected.");
  assert.equal(calls, 1);
});

test("checks download size and rejects credential-bearing external URLs", async () => {
  const sdk = new Exismic({ apiKey: "example-key", fetch: async () => new Response("ab") });
  await assert.rejects(sdk.download(download), /incomplete/);
  await assert.rejects(sdk.download({ ...download, url: "https://name:secret@files.example.test/signed" }), /signed HTTPS/);
  assert.equal((await sdk.download({ filename: "a", fileBase64: "YWJj", sizeBytes: 3, contentType: "text/plain" })).toString(), "abc");
});

test("submits an ordered batch with repeated files fields", async () => {
  const sdk = new Exismic({ apiKey: "example-key", baseUrl: base, fetch: async (url, init) => {
    assert.equal(url, base + "/tools/image-batch");
    assert.deepEqual(init.body.getAll("files").map(part => part.name), ["front.jpg", "back.png"]);
    assert.equal(init.body.get("width"), "800");
    assert.equal(init.body.get("format"), "webp");
    assert.equal(init.headers.get("Idempotency-Key"), "catalog-1");
    return Response.json({ data: { filename: "exismic-images.zip", fileBase64: "UEsDBA==", sizeBytes: 4 }, usage: { creditsDeducted: 2 } });
  } });
  const front = { blob: new Blob([Uint8Array.of(1)], { type: "image/jpeg" }), filename: "front.jpg" };
  const back = new File([Uint8Array.of(2)], "back.png", { type: "image/png" });
  const result = await sdk.images.batch([front, back], { width: 800, format: "webp" }, { idempotencyKey: "catalog-1" });
  assert.equal(result.usage.creditsDeducted, 2);
  assert.deepEqual(await sdk.download(result.data), Buffer.from([80, 75, 3, 4]));
});

test("sends PDF page, format, and size options in the upload", async () => {
  const sdk = new Exismic({ apiKey: "example-key", baseUrl: base, fetch: async (url, init) => {
    assert.equal(url, base + "/tools/pdf-to-images");
    assert.equal(init.body.get("file").name, "report.pdf");
    assert.equal(init.body.get("pages"), "1-2, 5");
    assert.equal(init.body.get("format"), "jpg");
    assert.equal(init.body.get("maxEdge"), "1200");
    return Response.json({ data: { pageCount: 3, format: "jpeg" } });
  } });
  const pdf = new File(["sample"], "report.pdf", { type: "application/pdf" });
  const result = await sdk.pdf.toImages(pdf, { pages: "1-2, 5", format: "jpg", maxEdge: 1200 });
  assert.equal(result.data.pageCount, 3);
  assert.equal(result.data.format, "jpeg");
});

test("sends test scenarios only with a test key", async () => {
  let calls = 0;
  const fetch = async (_url, init) => {
    calls++;
    assert.equal(init.headers.get("X-Exismic-Test-Scenario"), "failure");
    assert.equal(init.headers.get("Authorization"), "Bearer ex_test_example");
    return Response.json({ error: "Sample failure", code: "INVALID_PDF" }, { status: 422 });
  };
  const fixture = new File(["sample"], "report.pdf");
  const testSdk = new Exismic({ apiKey: "ex_test_example", baseUrl: base, fetch });
  await assert.rejects(testSdk.pdf.toImages(fixture, {}, { testScenario: "failure" }), { code: "INVALID_PDF" });
  const liveSdk = new Exismic({ apiKey: "ex_live_example", baseUrl: base, fetch });
  await assert.rejects(liveSdk.pdf.toImages(fixture, {}, { testScenario: "failure" }), /Use an ex_test_ key/);
  assert.equal(calls, 1);
});

test("checks the timestamp and exact webhook bytes", () => {
  const key = "example-signing-key";
  const now = new Date("2026-11-29T12:00:00Z");
  const seconds = now.getTime() / 1000;
  const event = { id: "evt_1", createdAt: now.toISOString(), type: "job.completed",
    data: { jobId, toolId: "audio-transcription", statusUrl: submitted.statusUrl, status: "completed" } };
  const body = Buffer.from(JSON.stringify(event));
  const signature = `t=${seconds},v1=${createHmac("sha256", key).update(seconds + ".").update(body).digest("hex")}`;
  assert.deepEqual(parseWebhook(body, signature, key, { now }), event);
  assert.equal(verifyWebhook(Buffer.concat([body, Buffer.from(" ")]), signature, key, { now }), false);
  assert.equal(verifyWebhook(body, signature, key, { now: new Date(now.getTime() + 301_000) }), false);
});
