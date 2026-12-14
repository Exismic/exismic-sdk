export interface ExismicOptions {
  apiKey: string;
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  maxRetries?: number;
  maxRetryDelayMs?: number;
}

export interface RequestOptions {
  signal?: AbortSignal;
  idempotencyKey?: string;
  testScenario?: "success" | "failure" | "webhook-retry";
}

export interface WaitOptions {
  signal?: AbortSignal;
  intervalMs?: number;
  timeoutMs?: number;
}

export type Upload = File | { blob: Blob; filename: string };
export type FormField = string | number | boolean;

export interface CreditUsage {
  creditsDeducted: number;
  remainingCredits: number;
}

export interface ToolResult<T> {
  success: true;
  mode?: "test";
  toolId: string;
  toolName: string;
  data: T;
  usage: CreditUsage;
}

export interface ApiTool {
  toolId: string;
  name: string;
  description: string;
  category: string;
  creditCost: number;
  creditUnit?: "image";
  testScenarios?: NonNullable<RequestOptions["testScenario"]>[];
  asyncJob?: boolean;
  upload?: { accept: string; maxBytes: number; required?: boolean; multiple?: { field: string; min: number; max: number } };
  inputSchema: { fields: { name: string; type: string; required: boolean; description: string }[]; example: Record<string, unknown> };
  outputExample: Record<string, unknown>;
}

export interface ToolCatalog {
  success: true;
  totalTools: number;
  version: string;
  baseUrl: string;
  testModeAvailable?: boolean;
  tools: ApiTool[];
}

export interface ApiAccount {
  id: string;
  name: string | null;
  email: string | null;
  plan: string;
  mode?: "live" | "test";
  credits: number;
  dailyCredits: number;
  bonusCredits: number;
  lifetimeCredits: number;
  status: string;
  key: { allowedTools: string[]; monthlyCreditLimit: number | null; creditsUsed: number };
}

export interface EncodedFile {
  filename: string;
  contentType: string;
  fileBase64: string;
  sizeBytes: number;
}

export interface SignedFile {
  id: string;
  label: string;
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ImageResult extends EncodedFile {
  width: number;
  height: number;
  inputSizeBytes: number;
}

export type CsvJsonDirection = "csv-to-json" | "json-to-csv";
export type CsvDelimiter = "," | ";" | "\t";
export interface TextFileResult { filename: string; contentType: string; content: string }
export interface CsvJsonResult extends TextFileResult { rowCount: number; columnCount: number }
export type YamlJsonDirection = "yaml-to-json" | "json-to-yaml";
export interface JsonTypeScriptOptions { rootName?: string; style?: "interface" | "type"; optional?: boolean; readonly?: boolean }
export interface JsonTypeScriptResult extends TextFileResult { rootName: string; style: "interface" | "type" }
export type CalendarDirection = "ics-to-csv" | "csv-to-ics";
export interface CalendarConvertOptions { timeZone?: string; dateOrder?: "ymd" | "mdy" | "dmy" }
export interface CalendarConversionResult extends TextFileResult {
  eventCount: number;
  issues: { row: number; message: string }[];
  warnings: string[];
}
export interface CalendarConflictOptions { from: string; through: string; timeZone?: string }
export interface CalendarConflictEvent { title: string; start: string; end: string; allDay: boolean }
export interface CalendarConflictResult {
  timeZone: string;
  firstEventCount: number;
  secondEventCount: number;
  skipped: number;
  truncated: boolean;
  conflicts: { first: CalendarConflictEvent; second: CalendarConflictEvent; start: string; end: string }[];
}
export interface CalendarPrivacyResult extends TextFileResult { eventCount: number; skipped: number }
export type ContactsDirection = "csv-to-vcf" | "vcf-to-csv";
export interface ContactsConvertOptions { delimiter?: CsvDelimiter; skipDuplicates?: boolean }
export interface ContactsConversionResult extends TextFileResult { contactCount: number; skipped: number; duplicates: number }
export interface ExcelCsvOptions { sheetName?: string; delimiter?: "," | ";" }
export interface ExcelCsvResult extends CsvJsonResult { sheetName: string }
export interface CsvCleanOptions { delimiter?: CsvDelimiter; trim?: boolean; deduplicate?: boolean; pad?: boolean; header?: boolean }
export interface CsvCleanResult extends TextFileResult {
  rowsBefore: number; rowsAfter: number; blankRowsRemoved: number; duplicateRowsRemoved: number;
  unevenRows: number; trimmedCells: number; paddedCells: number;
}
export interface SpreadsheetDiffOptions {
  keyColumn: string; afterKeyColumn?: string; beforeSheet?: string; afterSheet?: string; format?: "json" | "csv";
}
export interface SpreadsheetDiffResult {
  rows: { kind: "Added" | "Removed" | "Changed"; value: string; cells: { column: string; before: string; after: string }[] }[];
  columnsAdded: string[]; columnsRemoved: string[]; counts: { added: number; removed: number; changed: number }; truncated: boolean;
  filename?: string; contentType?: "text/csv"; content?: string;
}
export interface CsvImportOptions { delimiter?: CsvDelimiter; requiredColumns?: string[] }
export interface CsvImportResult {
  valid: boolean;
  rows: { kind: string; where: string; detail: string }[];
  checked: number;
  findings: number;
  flagged: number;
  truncated: boolean;
}
export interface ShopifyCsvCheckResult {
  valid: boolean;
  mode: "create" | "update";
  rowCount: number;
  productCount: number;
  groups: { handle: string; title: string; rows: number; first: number }[];
  errorCount: number;
  warningCount: number;
  issues: { row: number; note: string; severity: "error" | "warning" }[];
  truncated: boolean;
}
export interface ProductVariantInput {
  title: string;
  handle?: string;
  skuPrefix?: string;
  price: string;
  stock?: string;
  options: readonly { name: string; values: readonly string[] }[];
  format?: "json" | "csv";
  includeStock?: boolean;
}
export interface ProductVariantsResult {
  title: string;
  handle: string;
  optionNames: string[];
  variantCount: number;
  variants: { sku: string; price: string; stock: string; options: Record<string, string> }[];
  filename?: string;
  contentType?: "text/csv";
  content?: string;
}
export interface SubtitleResult extends TextFileResult { count: number }
export interface SubtitleWrapResult extends SubtitleResult { changed: number; needsReview: number }
export interface PdfWatermarkResult extends EncodedFile { pageCount: number }
export interface PdfRotateOptions { degrees?: 90 | -90 | 180 | 270; pages?: string }
export interface PdfRotateResult extends PdfWatermarkResult { degrees: NonNullable<PdfRotateOptions["degrees"]>; pages: number[] }
export type PdfFormValue = string | boolean | readonly string[] | null;
interface PdfFormFieldInfo { name: string; required: boolean; readOnly: boolean }
export type PdfFormField = PdfFormFieldInfo & (
  | { type: "text"; value: string; maxLength: number | null; multiline: boolean }
  | { type: "checkbox"; value: boolean }
  | { type: "radio" | "dropdown" | "list"; value: string | string[] | null; options: string[]; multiple: boolean }
  | { type: "signature" | "unsupported" }
);
export interface PdfFormFieldsResult { pageCount: number; fields: PdfFormField[] }
export interface PdfFormFillResult extends PdfWatermarkResult { filledFields: string[]; flattened: boolean }
export interface PdfFormAnswersResult {
  forms: { index: number; fileName: string; answers: Record<string, PdfFormValue>; missingRequired: string[] }[];
  skipped: { index: number; fileName: string; code: string; message: string }[];
  filename?: string;
  contentType?: "text/csv";
  content?: string;
}
export type BarcodeSymbology = "CODE128" | "CODE39" | "EAN13" | "UPCA";
export interface BarcodeOptions { symbology?: BarcodeSymbology; format?: "png" | "svg" }
export interface BarcodeResult extends EncodedFile { symbology: BarcodeSymbology; width: number; height: number }

export interface ImageBatchResult extends EncodedFile {
  imageCount: number;
  inputSizeBytes: number;
  images: {
    sourceFilename: string;
    filename: string;
    width: number;
    height: number;
    inputSizeBytes: number;
    sizeBytes: number;
  }[];
}
export interface ProductPhotoOptions {
  shape?: "square" | "portrait" | "wide";
  framing?: "fit" | "crop";
  background?: string;
  prefix?: string;
}
export interface ProductPhotoResult extends ImageBatchResult { manifestFilename: string }
export interface PhotoContactSheetOptions { columns?: 2 | 3 | 4; labels?: boolean }
export interface PhotoContactSheetResult extends EncodedFile {
  photoCount: number;
  pageCount: number;
  columns: number;
  photos: { sourceFilename: string; page: number; position: number }[];
}
export interface VideoUploadCheckOptions { preset?: "details" | "vertical" | "short-form" | "custom"; maxSizeMb?: number; maxSeconds?: number }
export interface VideoUploadCheckResult {
  width: number; height: number; aspectRatio: string; durationSeconds: number | null; sizeBytes: number;
  videoCodec: string; audioCodec: string | null; hasAudio: boolean; frameRate: number | null;
  preset: NonNullable<VideoUploadCheckOptions["preset"]>; passes: boolean; flags: { code: string; message: string }[];
}
export interface VideoFrameOptions { timestampSeconds: number; format?: "jpeg" | "png"; maxEdge?: number }
export interface VideoFrameResult extends EncodedFile { timestampSeconds: number; width: number; height: number }
export interface VideoContactSheetOptions { count?: number; columns?: number; format?: "png" | "pdf" }
export interface VideoContactSheetResult extends EncodedFile { frameCount: number; columns: number; timestamps: number[] }
export interface VideoReplaceAudioResult extends EncodedFile { durationSeconds: number; videoReencoded: boolean }
export interface VideoExtractAudioOptions { format?: "mp3" | "wav" }
export interface VideoTrimOptions { startSeconds: number; endSeconds: number }
export interface VideoTrimResult extends EncodedFile { durationSeconds: number }

export interface PdfImageOptions {
  pages?: string;
  format?: "png" | "jpeg" | "jpg";
  maxEdge?: number;
}

export interface PdfImageResult extends EncodedFile {
  format: "png" | "jpeg";
  pageCount: number;
  inputSizeBytes: number;
  images: { page: number; filename: string; width: number; height: number; sizeBytes: number }[];
}

export type ImageFormat = "jpeg" | "png" | "webp";
export type ImageOcrLanguage = "eng" | "spa" | "fra" | "deu";
export interface ImageOcrResult { text: string; confidence: number; language: ImageOcrLanguage }
export interface ImageOptions { format?: ImageFormat; quality?: number }
export interface ResizeOptions extends ImageOptions {
  width?: number;
  height?: number;
  fit?: "inside" | "cover" | "contain";
}

export type AudioTool = "stem-splitter" | "vocal-remover" | "audio-transcription" | "remove-pauses" | "match-volume";
export type JobStatus = "queued" | "running" | "completed" | "failed";

export interface AudioRequestOptions extends RequestOptions {
  webhookUrl?: string;
}
export interface TranscriptionOptions extends AudioRequestOptions {
  language?: string;
}

export interface AudioJobSummary<T extends AudioTool = AudioTool> {
  success: true;
  mode?: "test";
  jobId: string;
  toolId: T;
  status: JobStatus;
  statusUrl: string;
  createdAt: string;
  finishedAt: string | null;
  expiresAt: string;
  webhook?: { status: "waiting" | "pending" | "delivered" | "failed"; attempts: number; lastHttpStatus: number | null };
}

export type CompletedAudioJob<T extends AudioTool = AudioTool> =
  T extends "audio-transcription" ? AudioJobSummary<T> & {
    status: "completed";
    usage: CreditUsage;
    data: { files: SignedFile[]; language: string | null; durationSeconds: number | null; downloadExpiresAt: string };
  } : T extends "remove-pauses" | "match-volume" ? AudioJobSummary<T> & {
    status: "completed";
    usage: CreditUsage;
    data: { tracks: SignedFile[]; durationSeconds: number; downloadExpiresAt: string } &
      (T extends "remove-pauses" ? { removed: { startSeconds: number; endSeconds: number }[] } : {});
  } : AudioJobSummary<T> & {
    status: "completed";
    usage: CreditUsage;
    data: { tracks: SignedFile[]; downloadExpiresAt: string };
  };

export type AudioJob<T extends AudioTool = AudioTool> = CompletedAudioJob<T> | (AudioJobSummary<T> & {
  status: "queued" | "running" | "failed";
  error?: { code: string; message: string };
});

export interface AudioWebhook {
  id: string;
  mode?: "test";
  type: "job.completed" | "job.failed";
  createdAt: string;
  data: {
    jobId: string;
    toolId: AudioTool;
    status: "completed" | "failed";
    statusUrl: string;
    errorCode?: string;
  };
}
