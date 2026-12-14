import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type {
  ApiAccount, AudioJob, AudioJobSummary, AudioRequestOptions, AudioTool, CompletedAudioJob,
  EncodedFile, ExismicOptions, FormField, ImageBatchResult, ImageFormat, ImageOptions, ImageResult,
  PdfImageOptions, PdfImageResult, RequestOptions,
  CsvDelimiter, CsvJsonDirection, CsvJsonResult, PdfWatermarkResult, SubtitleResult,
  ImageOcrLanguage, ImageOcrResult,
  ExcelCsvOptions, ExcelCsvResult, CsvImportOptions, CsvImportResult,
  BarcodeOptions, BarcodeResult, PdfRotateOptions, PdfRotateResult, SubtitleWrapResult,
  PdfFormValue, PdfFormFieldsResult, PdfFormFillResult, PdfFormAnswersResult,
  ProductVariantInput, ProductVariantsResult, ShopifyCsvCheckResult,
  ProductPhotoOptions, ProductPhotoResult, PhotoContactSheetOptions, PhotoContactSheetResult,
  CalendarDirection, CalendarConvertOptions, CalendarConversionResult, CalendarConflictOptions, CalendarConflictResult,
  CalendarPrivacyResult, ContactsDirection, ContactsConvertOptions, ContactsConversionResult,
  YamlJsonDirection, TextFileResult, JsonTypeScriptOptions, JsonTypeScriptResult,
  CsvCleanOptions, CsvCleanResult, SpreadsheetDiffOptions, SpreadsheetDiffResult,
  VideoUploadCheckOptions, VideoUploadCheckResult, VideoFrameOptions, VideoFrameResult,
  VideoContactSheetOptions, VideoContactSheetResult, VideoReplaceAudioResult,
  VideoExtractAudioOptions, VideoTrimOptions, VideoTrimResult,
  ResizeOptions, SignedFile, ToolCatalog, ToolResult, TranscriptionOptions, Upload, WaitOptions,
} from "./types.js";

const DEFAULT_API = "https://exismic.com/api/v1";
const PENDING_ERRORS = new Set(["REQUEST_IN_PROGRESS", "UPLOAD_IN_PROGRESS"]);
const TRANSIENT_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const JOB_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

type ApiFailure = { error?: string; code?: string; requestId?: string; retryable?: boolean };

export class ExismicApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly retryable = false,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "ExismicApiError";
  }
}

export class ExismicJobError extends Error {
  constructor(readonly job: AudioJob) {
    super(("error" in job && job.error?.message) || "The Exismic job did not finish.");
    this.name = "ExismicJobError";
  }
}

function retryAfter(headers: Headers) {
  const value = headers.get("retry-after")?.trim();
  if (!value) return undefined;
  const wait = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(wait) ? Math.max(0, wait) : undefined;
}

function limit(value: number, max: number, name: string) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw RangeError(`Invalid ${name}.`);
  return value;
}

function cleanApiBase(value: string) {
  const url = new URL(value);
  const local = url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if ((!local && url.protocol !== "https:") || url.search || url.hash || url.username || url.password) {
    throw Error("Use an HTTPS API base URL or a localhost development URL.");
  }
  return url.href.replace(/\/+$/, "");
}

function mediaForm(files: Upload[], fields: Record<string, FormField | undefined>, fileField = "file") {
  const form = new FormData();
  for (const file of files) {
    if (file instanceof File) form.append(fileField, file, file.name);
    else form.append(fileField, file.blob, file.filename);
  }
  for (const [name, value] of Object.entries(fields)) if (value !== undefined) form.set(name, String(value));
  return form;
}

async function downloadBytes(response: Response, size: number) {
  if (!Number.isSafeInteger(size) || size < 0) throw Error("Invalid Exismic download size.");
  const reader = response.body?.getReader();
  if (!reader) {
    if (size === 0) return Buffer.alloc(0);
    throw Error("The Exismic download is empty.");
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > size) {
        await reader.cancel().catch(() => undefined);
        throw Error("The Exismic download exceeds the expected size.");
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total !== size) throw Error("The Exismic download is incomplete.");
  return Buffer.concat(chunks, total);
}

export class Exismic {
  #apiKey: string;
  #base: string;
  #fetch: typeof globalThis.fetch;
  #maxRetries: number;
  #maxRetryDelayMs: number;

  constructor(options: ExismicOptions) {
    this.#apiKey = typeof options.apiKey === "string" ? options.apiKey.trim() : "";
    if (!this.#apiKey || /[\r\n]/.test(this.#apiKey)) throw Error("An Exismic API key is required.");
    this.#base = cleanApiBase(options.baseUrl ?? DEFAULT_API);
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#maxRetries = limit(options.maxRetries ?? 2, 5, "maxRetries");
    this.#maxRetryDelayMs = limit(options.maxRetryDelayMs ?? 10_000, 300_000, "maxRetryDelayMs");
  }

  readonly images = {
    resize: (file: Upload, settings: ResizeOptions, options?: RequestOptions) =>
      this.upload<ToolResult<ImageResult>>("image-resize", file, { ...settings }, options),
    compress: (file: Upload, settings: ImageOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<ImageResult>>("image-compress", file, { ...settings }, options),
    convert: (file: Upload, settings: ImageOptions & { format: ImageFormat }, options?: RequestOptions) =>
      this.upload<ToolResult<ImageResult>>("image-convert", file, { ...settings }, options),
    batch: (files: readonly Upload[], settings: ResizeOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<ImageBatchResult>>("image-batch", [...files], { ...settings }, { ...options, fileField: "files" }),
    productPhotoBatch: (files: readonly Upload[], settings: ProductPhotoOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<ProductPhotoResult>>("product-photo-batch", [...files], { ...settings }, { ...options, fileField: "files" }),
    contactSheet: (files: readonly Upload[], settings: PhotoContactSheetOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<PhotoContactSheetResult>>("photo-contact-sheet", [...files], { ...settings }, { ...options, fileField: "files" }),
    removeMetadata: (file: Upload, options?: RequestOptions) =>
      this.upload<ToolResult<ImageResult>>("image-metadata-remove", file, {}, options),
    readText: (file: Upload, language: ImageOcrLanguage = "eng", options?: RequestOptions) =>
      this.upload<ToolResult<ImageOcrResult>>("image-to-text", file, { language }, options),
  };

  readonly video = {
    checkUpload: (file: Upload, settings: VideoUploadCheckOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<VideoUploadCheckResult>>("video-upload-check", file, { ...settings }, options),
    grabFrame: (file: Upload, settings: VideoFrameOptions, options?: RequestOptions) =>
      this.upload<ToolResult<VideoFrameResult>>("video-frame-grabber", file, { ...settings }, options),
    contactSheet: (file: Upload, settings: VideoContactSheetOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<VideoContactSheetResult>>("video-contact-sheet", file, { ...settings }, options),
    replaceAudio: (video: Upload, audio: Upload, options?: RequestOptions) =>
      this.upload<ToolResult<VideoReplaceAudioResult>>("video-replace-audio", [video, audio], {}, { ...options, fileField: "files" }),
    extractAudio: (file: Upload, settings: VideoExtractAudioOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<EncodedFile>>("video-extract-audio", file, { ...settings }, options),
    trim: (file: Upload, settings: VideoTrimOptions, options?: RequestOptions) =>
      this.upload<ToolResult<VideoTrimResult>>("video-trim", file, { ...settings }, options),
  };

  readonly audio = {
    splitStems: (file: Upload, options?: AudioRequestOptions) => this.#submitAudio("stem-splitter", file, options),
    removeVocals: (file: Upload, options?: AudioRequestOptions) => this.#submitAudio("vocal-remover", file, options),
    transcribe: (file: Upload, options?: TranscriptionOptions) => this.#submitAudio("audio-transcription", file, options),
    removePauses: (file: Upload, options?: AudioRequestOptions) => this.#submitAudio("remove-pauses", file, options),
    matchVolume: (file: Upload, options?: AudioRequestOptions) => this.#submitAudio("match-volume", file, options),
  };

  readonly pdf = {
    toImages: (file: Upload, settings: PdfImageOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<PdfImageResult>>("pdf-to-images", file, { ...settings }, options),
    watermark: (file: Upload, text: string, options?: RequestOptions) =>
      this.upload<ToolResult<PdfWatermarkResult>>("pdf-watermark", file, { text }, options),
    rotate: (file: Upload, settings: PdfRotateOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<PdfRotateResult>>("pdf-rotate", file, { ...settings }, options),
    listFormFields: (file: Upload, options?: RequestOptions) =>
      this.upload<ToolResult<PdfFormFieldsResult>>("pdf-form-fields", file, {}, options),
    fillForm: (file: Upload, values: Record<string, PdfFormValue>, settings: { flatten?: boolean } = {}, options?: RequestOptions) =>
      this.upload<ToolResult<PdfFormFillResult>>("pdf-form-fill", file, { values: JSON.stringify(values), ...settings }, options),
    extractFormAnswers: (files: Upload | readonly Upload[], settings: { format?: "json" | "csv" } = {}, options?: RequestOptions) =>
      this.upload<ToolResult<PdfFormAnswersResult>>("pdf-form-answers", Array.isArray(files) ? [...files] : files as Upload,
        { ...settings }, { ...options, fileField: "files" }),
  };

  readonly barcodes = {
    generate: (value: string, settings: BarcodeOptions = {}, options?: RequestOptions) =>
      this.run<ToolResult<BarcodeResult>>("barcode-generator", { value, ...settings }, options),
  };

  readonly products = {
    checkShopifyCsv: (csv: string, settings: { mode?: "create" | "update" } = {}, options?: RequestOptions) =>
      this.run<ToolResult<ShopifyCsvCheckResult>>("shopify-csv-check", { csv, ...settings }, options),
    buildVariants: (product: ProductVariantInput, options?: RequestOptions) =>
      this.run<ToolResult<ProductVariantsResult>>("product-variant-builder", { ...product }, options),
  };

  readonly calendar = {
    convert: (input: string, direction: CalendarDirection, settings: CalendarConvertOptions = {}, options?: RequestOptions) =>
      this.run<ToolResult<CalendarConversionResult>>("calendar-csv", { input, direction, ...settings }, options),
    checkConflicts: (firstCalendar: string, secondCalendar: string, settings: CalendarConflictOptions, options?: RequestOptions) =>
      this.run<ToolResult<CalendarConflictResult>>("calendar-conflict-check", { firstCalendar, secondCalendar, ...settings }, options),
    privacyCopy: (input: string, options?: RequestOptions) =>
      this.run<ToolResult<CalendarPrivacyResult>>("calendar-privacy-copy", { input }, options),
  };

  readonly contacts = {
    convert: (input: string, direction: ContactsDirection, settings: ContactsConvertOptions = {}, options?: RequestOptions) =>
      this.run<ToolResult<ContactsConversionResult>>("contacts-csv-vcard", { input, direction, ...settings }, options),
  };

  readonly code = {
    convertYamlJson: (input: string, direction: YamlJsonDirection, settings: { indent?: 2 | 4 } = {}, options?: RequestOptions) =>
      this.run<ToolResult<TextFileResult>>("yaml-json", { input, direction, ...settings }, options),
    jsonToTypeScript: (input: string, settings: JsonTypeScriptOptions = {}, options?: RequestOptions) =>
      this.run<ToolResult<JsonTypeScriptResult>>("json-to-typescript", { input, ...settings }, options),
  };

  readonly tables = {
    cleanCsv: (csv: string, settings: CsvCleanOptions = {}, options?: RequestOptions) =>
      this.run<ToolResult<CsvCleanResult>>("csv-cleaner", { csv, ...settings }, options),
    diffSpreadsheets: (before: Upload, after: Upload, settings: SpreadsheetDiffOptions, options?: RequestOptions) =>
      this.upload<ToolResult<SpreadsheetDiffResult>>("spreadsheet-diff", [before, after], { ...settings }, { ...options, fileField: "files" }),
    excelToCsv: (file: Upload, settings: ExcelCsvOptions = {}, options?: RequestOptions) =>
      this.upload<ToolResult<ExcelCsvResult>>("excel-to-csv", file, { ...settings }, options),
    checkImport: (csv: string, settings: CsvImportOptions = {}, options?: RequestOptions) =>
      this.run<ToolResult<CsvImportResult>>("csv-import-check", { csv, ...settings }, options),
    convert: (input: string, direction: CsvJsonDirection, settings: { delimiter?: CsvDelimiter } = {}, options?: RequestOptions) =>
      this.run<ToolResult<CsvJsonResult>>("csv-json", { input, direction, ...settings }, options),
  };

  readonly captions = {
    toText: (input: string | Upload, settings: { includeTimes?: boolean } = {}, options?: RequestOptions) =>
      typeof input === "string" ? this.run<ToolResult<SubtitleResult>>("subtitle-to-text", { captions: input, ...settings }, options)
        : this.upload<ToolResult<SubtitleResult>>("subtitle-to-text", input, { ...settings }, options),
    vttToSrt: (input: string | Upload, options?: RequestOptions) =>
      typeof input === "string" ? this.run<ToolResult<SubtitleResult>>("vtt-to-srt", { vtt: input }, options)
        : this.upload<ToolResult<SubtitleResult>>("vtt-to-srt", input, {}, options),
    fixLineBreaks: (input: string | Upload, settings: { maxChars?: number } = {}, options?: RequestOptions) =>
      typeof input === "string" ? this.run<ToolResult<SubtitleWrapResult>>("subtitle-line-break-fixer", { captions: input, ...settings }, options)
        : this.upload<ToolResult<SubtitleWrapResult>>("subtitle-line-break-fixer", input, { ...settings }, options),
  };

  async #request<T>(path: string, body: FormData | string | undefined, options: RequestOptions = {}) {
    const headers = new Headers({ Authorization: `Bearer ${this.#apiKey}`, Accept: "application/json" });
    if (typeof body === "string") headers.set("Content-Type", "application/json");
    if (body !== undefined) headers.set("Idempotency-Key", options.idempotencyKey ?? randomUUID());
    if (options.testScenario) {
      if (!this.#apiKey.toLowerCase().startsWith("ex_test_")) throw Error("Use an ex_test_ key to select a test scenario.");
      headers.set("X-Exismic-Test-Scenario", options.testScenario);
    }

    for (let attempt = 0; ; attempt++) {
      options.signal?.throwIfAborted();
      let response: Response;
      try {
        response = await this.#fetch(this.#base + path, {
          method: body === undefined ? "GET" : "POST", headers, body,
          redirect: "manual", signal: options.signal,
        });
      } catch {
        options.signal?.throwIfAborted();
        if (attempt >= this.#maxRetries) throw new ExismicApiError("Could not reach the Exismic API.", 0, "NETWORK_ERROR", undefined, true);
        await delay(Math.min(250 * 2 ** attempt, this.#maxRetryDelayMs), undefined, { signal: options.signal });
        continue;
      }

      const wait = retryAfter(response.headers);
      const payload = await response.json().catch(() => null) as T | ApiFailure | null;
      options.signal?.throwIfAborted();
      if (response.ok && payload && typeof payload === "object") return { data: payload as T, retryAfterMs: wait };

      const problem = payload as ApiFailure | null;
      const canRetry = problem?.retryable !== false && problem?.code !== "AUDIO_UPLOAD_FAILED" &&
        (response.ok || TRANSIENT_STATUS.has(response.status) ||
          (response.status === 409 && PENDING_ERRORS.has(problem?.code ?? "")));
      const error = new ExismicApiError(
        typeof problem?.error === "string" ? problem.error : response.ok
          ? "Exismic returned an unreadable response." : `Exismic request failed with HTTP ${response.status}.`,
        response.status, problem?.code ?? (response.ok ? "INVALID_RESPONSE" : undefined),
        response.headers.get("X-Request-Id") ?? problem?.requestId, canRetry, wait,
      );
      const nextDelay = wait ?? Math.min(250 * 2 ** attempt, this.#maxRetryDelayMs);
      if (!canRetry || attempt >= this.#maxRetries || nextDelay > this.#maxRetryDelayMs) throw error;
      await delay(nextDelay, undefined, { signal: options.signal });
    }
  }

  async listTools(options?: Pick<RequestOptions, "signal">) {
    return (await this.#request<ToolCatalog>("/tools", undefined, options)).data;
  }

  async getAccount(options?: Pick<RequestOptions, "signal">) {
    return (await this.#request<ApiAccount>("/user/me", undefined, options)).data;
  }

  async getWebhookSigningKey(options?: Pick<RequestOptions, "signal">) {
    return (await this.#request<{ signingKey: string }>("/webhooks/signing-key", undefined, options)).data.signingKey;
  }

  async run<T = Record<string, unknown>>(toolId: string, input: Record<string, unknown> = {}, options?: RequestOptions) {
    return (await this.#request<T>(this.#toolPath(toolId), JSON.stringify(input), options)).data;
  }

  async upload<T = Record<string, unknown>>(
    toolId: string, file: Upload | Upload[], fields: Record<string, FormField | undefined> = {},
    options: RequestOptions & { fileField?: string } = {},
  ) {
    const form = mediaForm(Array.isArray(file) ? file : [file], fields, options.fileField ?? "file");
    return (await this.#request<T>(this.#toolPath(toolId), form, options)).data;
  }

  #toolPath(toolId: string) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(toolId)) throw Error("Invalid Exismic tool ID.");
    return `/tools/${toolId}`;
  }

  async #submitAudio<T extends AudioTool>(tool: T, file: Upload, options: TranscriptionOptions = {}) {
    return this.upload<AudioJobSummary<T>>(tool, file, {
      language: tool === "audio-transcription" ? options.language : undefined,
      webhookUrl: options.webhookUrl,
    }, options);
  }

  async #getJob(jobId: string, signal?: AbortSignal) {
    if (!JOB_ID.test(jobId)) throw Error("Invalid Exismic job ID.");
    return this.#request<AudioJob>(`/jobs/${jobId}`, undefined, { signal });
  }

  async getJob(jobId: string, options?: Pick<RequestOptions, "signal">) {
    return (await this.#getJob(jobId, options?.signal)).data;
  }

  async waitForJob<T extends AudioTool>(job: Pick<AudioJobSummary<T>, "jobId" | "toolId">, options?: WaitOptions): Promise<CompletedAudioJob<T>>;
  async waitForJob(job: string, options?: WaitOptions): Promise<CompletedAudioJob>;
  async waitForJob(job: string | Pick<AudioJobSummary, "jobId" | "toolId">, options: WaitOptions = {}): Promise<CompletedAudioJob> {
    const jobId = typeof job === "string" ? job : job.jobId;
    const timeout = AbortSignal.timeout(limit(options.timeoutMs ?? 10 * 60_000, 2_147_483_647, "timeoutMs"));
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    const interval = limit(options.intervalMs ?? 4000, 300_000, "intervalMs");
    try {
      while (true) {
        const { data, retryAfterMs } = await this.#getJob(jobId, signal);
        if (typeof job !== "string" && data.toolId !== job.toolId) throw Error("The returned job did not match the tool.");
        if (data.status === "completed") return data;
        if (data.status === "failed") throw new ExismicJobError(data);
        if (data.status !== "queued" && data.status !== "running") throw Error("Exismic returned an unknown job status.");
        await delay(Math.min(Math.max(interval, retryAfterMs ?? 0), 2_147_483_647), undefined, { signal });
      }
    } catch (error) {
      if (options.signal?.aborted) throw options.signal.reason;
      if (timeout.aborted) throw new ExismicApiError("Timed out waiting for the job. You can check it again with the same ID.", 0, "JOB_WAIT_TIMEOUT", undefined, true);
      throw error;
    }
  }

  async download(file: EncodedFile | SignedFile, options: Pick<RequestOptions, "signal"> = {}) {
    options.signal?.throwIfAborted();
    if ("fileBase64" in file) {
      const bytes = Buffer.from(file.fileBase64, "base64");
      if (bytes.length !== file.sizeBytes) throw Error("The Exismic file is incomplete.");
      return bytes;
    }

    const url = new URL(file.url);
    if (url.protocol !== "https:" || url.username || url.password) throw Error("Use a signed HTTPS download URL.");
    // The signed URL authorizes this request. Never attach the Bearer key.
    const response = await this.#fetch(url, { signal: options.signal, redirect: "manual" });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new ExismicApiError("Download unavailable. Check the job again for a fresh URL.", response.status, "DOWNLOAD_UNAVAILABLE");
    }
    return downloadBytes(response, file.sizeBytes);
  }
}
