# Exismic TypeScript SDK

Use the Exismic API from a Node.js 20.11 or newer server. Keep your API key in `EXISMIC_API_KEY`. The package exports ES modules and TypeScript types.

## Install from source

Run `npm ci`, then `npm pack` at the repository root. In your app, run
`npm install /path/to/exismic-sdk-0.1.2.tgz`. Create a test or live API key in
[Exismic Developer Settings](https://exismic.com/account/settings?tab=developer).
See the [Exismic API documentation](https://exismic.com/developer/docs) for request
formats and pricing.

## Develop the SDK

Run `npm ci` and `npm test`. Tests use simulated API responses and run without an
Exismic API key. If you report a bug or open a pull request, use sample files and
leave out API keys, signing keys, and private data.
## Podcast captions

```ts
import { readFile, writeFile } from "node:fs/promises";
import { Exismic } from "@exismic/sdk";

const exismic = new Exismic({ apiKey: process.env.EXISMIC_API_KEY! });
const recording = new File([await readFile("episode.wav")], "episode.wav", { type: "audio/wav" });
const job = await exismic.audio.transcribe(recording, { language: "en" });
const complete = await exismic.waitForJob(job);

for (const file of complete.data.files) {
  await writeFile(file.fileName, await exismic.download(file));
}
```

Use `audio.splitStems` and `audio.removeVocals` the same way. Their completed jobs expose `data.tracks`. Use `getJob` to check an existing job or to refresh expired download links.

## Product photos

```ts
import { readFile, writeFile } from "node:fs/promises";
import { Exismic } from "@exismic/sdk";

const exismic = new Exismic({ apiKey: process.env.EXISMIC_API_KEY! });
const photos = await Promise.all(["front.jpg", "back.jpg"].map(async name =>
  new File([await readFile(name)], name, { type: "image/jpeg" })));
const result = await exismic.images.batch(photos, { width: 1200, height: 1200, format: "webp", quality: 82 });
await writeFile(result.data.filename, await exismic.download(result.data));
console.log(result.data.images, result.usage.creditsDeducted);
```

Batch jobs accept 2–10 images, up to 8 MB together, and return one ZIP. Successful batches cost one credit per image. If a file fails, Exismic returns an error for the whole batch and charges zero credits.

- `exismic.images.productPhotoBatch(photos, { shape: "square", framing: "fit", prefix: "notebook" })` creates a ZIP with numbered JPGs and a `manifest.json` file list. A successful batch costs one credit per image.
- `exismic.images.contactSheet(photos, { columns: 3, labels: true })` creates a PDF review grid with an index of photo positions. A successful sheet costs one credit.

Both accept one to ten JPG, PNG, or WebP photos, up to 8 MB and 48 megapixels combined. Save either result with `download(result.data)`. Test keys return downloadable samples at zero credits.

- `exismic.video.checkUpload(clip, { preset: "vertical" })` reports video dimensions, duration, encoding, and any failed checks in `result.data`.
- `exismic.video.grabFrame(clip, { timestampSeconds: 1.5, format: "png" })` gets the first frame at or after the requested time. Save it with `download(result.data)`.
- `exismic.video.contactSheet(clip, { count: 6, columns: 3, format: "pdf" })` returns a PNG or PDF with timestamps for 1 credit.
- `exismic.video.replaceAudio(clip, audio)` returns an MP4 for 2 credits. Upload a video up to 40 MB and 120 seconds and an MP3, WAV, M4A, OGG, or FLAC file up to 10 MB. The result reports whether the picture had to be re-encoded.
- Both methods return downloadable samples for 0 credits with test keys.
- `exismic.video.extractAudio(clip, { format: "wav" })` saves the first audio track as MP3 or WAV for 1 credit. Use videos up to 3 minutes long.
- `exismic.video.trim(clip, { startSeconds: 0.5, endSeconds: 2 })` saves a section up to 120 seconds as MP4 for 2 credits. Both methods accept MP4, MOV, and WebM uploads up to 40 MB and return downloadable samples for 0 credits with test keys.

Both accept MP4, MOV, or WebM up to 40 MB. Test keys return a preset report or sample picture at zero credits.

## Other tools and retries

Use `exismic.pdf.toImages(file, { pages: "1-3, 5", format: "png", maxEdge: 1600 })` to export page previews. Call `download(result.data)` for the ZIP. Each successful request costs two credits and can export up to 12 pages.

- `exismic.images.removeMetadata(photo)` removes hidden image data. Save the cleaned image with `download(result.data)`.
- `exismic.images.readText(photo, "eng")` reads text from a JPG, PNG, or WebP. Get the text from `result.data.text`. Use a test key for a preset reply at zero credits.
- `exismic.pdf.watermark(pdf, "Draft")` adds a watermark to each page. Save the new PDF with `download(result.data)`.
- `exismic.tables.convert("name,team\nMira,Design", "csv-to-json")` returns converted text in `result.data.content`. Use `"json-to-csv"` for the reverse.
- `exismic.tables.excelToCsv(workbook, { sheetName: "Orders" })` exports one Excel sheet to `result.data.content`. Omit the sheet name to use the first sheet.
- `exismic.tables.checkImport(csv, { requiredColumns: ["email"] })` returns any import issues and a `result.data.valid` flag. Both spreadsheet methods support zero-credit test samples.
- `exismic.tables.cleanCsv(csv, { trim: true, deduplicate: true })` returns cleaned text and counts for blank rows, duplicates, and edited cells in `result.data`.
- `exismic.tables.diffSpreadsheets(before, after, { keyColumn: "SKU", format: "csv" })` compares XLSX, CSV, or TSV files. Get the changed rows in `result.data.rows` and the optional report in `result.data.content`. Check `result.data.truncated` for large comparisons. Both tools support zero-credit test replies.
- `exismic.products.buildVariants({ title: "Notebook", price: "12.50", options: [{ name: "Color", values: ["Blue", "Green"] }], format: "csv" })` returns variants with SKUs and a CSV in `result.data.content`.
- `exismic.products.checkShopifyCsv(csv, { mode: "create" })` reports CSV errors and duplicate SKU warnings. Use `mode: "update"` for existing listings. Test keys can try both tools at no credit cost.
- `exismic.calendar.convert(text, "ics-to-csv")` exports event rows. Use `"csv-to-ics"` to make individual events and check `result.data.warnings` for repeat rules that were omitted.
- `exismic.calendar.checkConflicts(firstIcs, secondIcs, { from: "2026-01-05", through: "2026-01-12", timeZone: "UTC" })` returns overlaps in `result.data.conflicts`.
- `exismic.calendar.privacyCopy(ics)` returns a busy-only calendar in `result.data.content`.
- `exismic.contacts.convert(text, "csv-to-vcf")` converts contact text and returns the file contents and counts. Use `"vcf-to-csv"` for the reverse direction. All four methods support free test replies.
- `exismic.code.convertYamlJson("app: Notebook", "yaml-to-json")` returns converted text in `result.data.content`. Use `"json-to-yaml"` for the reverse.
- `exismic.code.jsonToTypeScript('{"id":1}', { rootName: "Product" })` returns a TypeScript declaration in `result.data.content`. Both code methods support zero-credit test samples and simulated errors.
- `exismic.captions.vttToSrt(vtt)` accepts VTT text or a file. Read the SRT in `result.data.content`.
- `exismic.barcodes.generate("ITEM-1042", { format: "svg" })` creates a barcode. Save it with `download(result.data)`.
- `exismic.pdf.rotate(pdf, { degrees: -90, pages: "2-4" })` turns only the specified pages. Omit `pages` to rotate every page.
- `exismic.pdf.listFormFields(pdf)` lists field names, types, current values, and choices. Pass those names to `exismic.pdf.fillForm(pdf, { fullName: "Mira Patel", approved: true }, { flatten: true })` and save the result with `download(result.data)`. Set `flatten` to true to make the fields part of the pages. Test keys return preset form results at zero credits.
- `exismic.pdf.extractFormAnswers([firstForm, secondForm], { format: "csv" })` returns typed answers in `result.data.forms` and per-file errors in `result.data.skipped`. With `format: "csv"`, the CSV text is available in `result.data.content`. Upload up to eight PDFs totaling 8 MB. Test keys return preset forms at zero credits.
- `exismic.captions.fixLineBreaks(captions, { maxChars: 38 })` accepts SRT or VTT text or a file. Read the updated captions in `result.data.content` and check `result.data.needsReview` for captions still over the target.
- `exismic.captions.toText(captions, { includeTimes: true })` returns a plain-text transcript in `result.data.content`.
- `exismic.audio.removePauses(file)` and `exismic.audio.matchVolume(file)` queue edits for audio up to five minutes. Use `waitForJob(job)` to get signed audio downloads. Remove Long Pauses also returns `data.removed` with the original cut times in seconds. Both accept the same webhook and zero-credit test options as transcription.

Use `listTools()` to browse the catalog, `run<T>()` to send JSON, and `upload<T>()` to send files and form fields. For PDF Merge, pass an array of files and `{ fileField: "files" }` as the request options.

The SDK retries temporary failures with the original idempotency key. Pass your own `idempotencyKey` if the same operation may be retried by a different process. API errors expose the status, error code, and request ID when available. Set `signal` to cancel a request or stop polling. Stopping a poll leaves the server job available under its job ID.

## Test keys

In Developer Settings, select **Test key** to create an `ex_test_` key. Pass it to the same SDK constructor. Batch Image Processing, PDF to Images, Audio Transcription, Vela 1, and the four tools above return sample results and use zero credits. Send the same request shape you plan to use live.

Pass `{ testScenario: "failure" }` in the request options to exercise the error path. For transcription, use `{ webhookUrl, testScenario: "webhook-retry" }` to receive a second delivery with the same signed event ID. Test webhooks include `mode: "test"` and use the signing key for that test API key.

## Verify a webhook

```ts
import { parseWebhook } from "@exismic/sdk";

const event = parseWebhook(rawRequestBytes, request.headers.get("X-Exismic-Signature"), signingKey);
console.log(event.type, event.data.jobId);
```

Get your signing key with `getWebhookSigningKey()` and store it on your server. Verify the original request bytes and process each event ID once. Use `event.data.jobId` with `getJob` to fetch results.
