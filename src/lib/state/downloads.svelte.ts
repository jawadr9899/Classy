import { load, save } from "../storage";
import type { DownloadRecord, Material } from "../types";
import { auth } from "../google/AuthService";
import { Zip, ZipPassThrough } from "fflate";

// ── Tuning knobs ────────────────────────────────────────────────────────────
const NATIVE_PARALLEL = 4;        // separate files Chrome downloads at the same time
const ZIP_PARALLEL = 6;           // files we keep "warm" ahead of the one being written
const READ_AHEAD = 8 * 1024 ** 2; // bytes read early per warm file (worst case RAM = 6 × 8 MB = 48 MB)
const WRITE_BLOCK = 2 * 1024 ** 2; // batch tiny network chunks into ~2 MB disk writes

const clean = (text: string) => text.replace(/[\\/:*?"<>|]/g, "-");
const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const canStream = () => typeof window !== "undefined" && "showSaveFilePicker" in window;
const nativeOk = () => typeof chrome !== "undefined" && !!chrome.downloads;
const friendly = (code?: string) => (code ?? "failed").replace(/^SERVER_/, "").replaceAll("_", " ").toLowerCase();

// ── A file we've already started reading in the background ──────────────────
// Reads the first READ_AHEAD bytes right away, then pauses (the network slows down by itself).
// When it's this file's turn in the zip, we hand over the saved bytes, then keep streaming the rest.
class Incoming {
  private head: Uint8Array[] = [];
  private headDone = false;
  private headError: unknown;
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private ready: Promise<void>;

  constructor(response: Response) {
    this.reader = response.body!.getReader();
    this.ready = this.fill();
  }

  private async fill() {
    let bytes = 0;
    try {
      while (bytes < READ_AHEAD) {
        const { done, value } = await this.reader.read();
        if (done) { this.headDone = true; return; }
        this.head.push(value);
        bytes += value.length;
      }
    } catch (e) {
      this.headError = e; // surfaced when this file's turn comes, never as an unhandled rejection
    }
  }

  async *chunks() {
    await this.ready;
    if (this.headError) throw this.headError;
    while (this.head.length) yield this.head.shift()!;
    if (this.headDone) return;
    for (;;) {
      const { done, value } = await this.reader.read();
      if (done) return;
      yield value;
    }
  }

  cancel() {
    return this.reader.cancel().catch(() => {});
  }
}

// ── Writes to disk in big blocks, always one write ahead ────────────────────
// While block N is being written, we're already collecting block N+1.
class DiskSink {
  private parts: Uint8Array[] = [];
  private size = 0;
  private inFlight: Promise<void> = Promise.resolve();

  constructor(private file: FileSystemWritableFileStream) {}

  add(chunk: Uint8Array) {
    this.parts.push(chunk);
    this.size += chunk.length;
  }

  // Call after add(). Only waits when a full block is ready (that wait is the backpressure).
  async pump(final = false) {
    if (this.size === 0 || (this.size < WRITE_BLOCK && !final)) return;
    const block = new Blob(this.parts as BlobPart[]);
    this.parts = [];
    this.size = 0;

    const previous = this.inFlight;
    this.inFlight = this.file.write(block);
    this.inFlight.catch(() => {}); // surfaced by the `await` below / in finish()
    await previous;
  }

  async finish() {
    await this.pump(true);
    await this.inFlight;
  }
}

class Downloads {
  history = $state.raw<DownloadRecord[]>([]);
  error = $state("");
  busy = $state(false); // true while a zip is being built
  progress = $state({ done: 0, total: 0 });
  private errorTimer?: ReturnType<typeof setTimeout>;

  async start() {
    this.history = await load<DownloadRecord[]>("history", []);
  }

  // ═══════════════════ 1 or a few files: a normal Chrome download ═══════════════════
  //
  // Chrome's own download manager does everything: it streams to disk, shows its normal
  // progress bubble, survives this tab closing, and uses zero memory in our page.
  // We only attach the student's token so Drive lets it through.
  async download(materials: Material[]) {
    this.error = "";
    const failed: string[] = [];
    const saved: Material[] = [];

    if (!nativeOk()) {
      for (const m of materials) console.log("Preview mode, would download:", this.nativePath(m));
      return;
    }

    await this.pool(materials, NATIVE_PARALLEL, async (material) => {
      const reason = await this.nativeDownload(material);
      if (reason) failed.push(`${material.title} (${reason})`);
      else saved.push(material);
    });

    this.reportFailed(failed);
    await this.record(saved.map((m) => ({ title: m.title, course: m.course, at: Date.now() })));
  }

  // ═════════════════════════ Download ALL: one fast zip ═════════════════════════
  //
  //   Drive ═(6 files at once, first 8 MB each)═▶ RAM (≤ 48 MB)
  //                                                 │ written in order
  //                                                 ▼
  //                                        zip (store only) ─▶ 2 MB blocks ─▶ disk
  //
  // • Many small files: fetched 6 at a time, so the zip is limited by your internet, not by latency.
  // • Big files: only the first 8 MB is held back; the rest streams straight through.
  // • No compression (PDFs/slides are already compressed), so the CPU barely does anything.
  async downloadZip(materials: Material[], zipName: string) {
    if (this.busy || materials.length === 0) return;
    if (!canStream()) return this.download(materials); // no picker support → normal downloads instead

    // The picker needs a fresh click, so it must come BEFORE any other await.
    const handle = await this.pick(() =>
      window.showSaveFilePicker({
        suggestedName: `${clean(zipName)}.zip`,
        startIn: "downloads",
        id: "classy",
        types: [{ description: "ZIP archive", accept: { "application/zip": [".zip"] } }],
      }),
    );
    if (!handle) return; // student cancelled

    this.busy = true;
    this.error = "";
    this.progress = { done: 0, total: materials.length };

    const failed: string[] = [];
    const used = new Set<string>();
    let count = 0;

    // Nothing is committed to the real file until close(); abort() leaves no half-written zip.
    const writable = await handle.createWritable();
    const sink = new DiskSink(writable);

    let zipError: unknown;
    const zip = new Zip((err, chunk) => {
      if (err) zipError = err;
      else sink.add(chunk);
    });

    try {
      for await (const { material, incoming } of this.fetchInOrder(materials, failed)) {
        // Folder per topic. Same name twice → "name (2).pdf", "name (3).pdf"...
        const path = this.unique(used, `${clean(material.topic)}/`, clean(material.title), material.type.toLowerCase());
        const entry = new ZipPassThrough(path); // "pass through" = store, no compression
        zip.add(entry);

        try {
          for await (const chunk of incoming.chunks()) {
            entry.push(chunk);
            await sink.pump();
            if (zipError) throw zipError;
          }
        } finally {
          void incoming.cancel(); // no-op if finished; closes the connection if we bailed out
        }
        entry.push(new Uint8Array(0), true); // close this file inside the zip
        this.progress.done = ++count;
      }

      if (count === 0) {
        await writable.abort();
        this.reportFailed(failed);
        return;
      }

      zip.end();
      if (zipError) throw zipError;
      await sink.finish();
      await writable.close();
    } catch (e) {
      await writable.abort().catch(() => {});
      this.showError(`Download stopped: ${e instanceof Error ? e.message : "connection lost"}`);
      return;
    } finally {
      this.busy = false;
    }

    this.reportFailed(failed);
    await this.record([{ title: `${zipName}.zip (${count} files)`, course: zipName, at: Date.now() }]);
  }

  // ───────────────────────────────── helpers ─────────────────────────────────

  private nativePath(m: Material) {
    return `Classy/${clean(m.course)}/${clean(m.title)}.${m.type.toLowerCase()}`;
  }

  // Hands one file to Chrome's download manager. Resolves to null on success, or a short reason.
  private async nativeDownload(material: Material): Promise<string | null> {
    try {
      const id = await chrome.downloads.download({
        url: material.url,
        filename: this.nativePath(material),
        headers: [{ name: "Authorization", value: `Bearer ${await auth.getToken()}` }],
        conflictAction: "uniquify", // same name twice → "name (1).pdf"
      });
      return await this.waitFor(id);
    } catch (e) {
      return e instanceof Error ? e.message : "couldn't start";
    }
  }

  // Resolves when Chrome says the download finished (null) or failed (reason).
  private waitFor(id: number): Promise<string | null> {
    return new Promise((resolve) => {
      const finish = (reason: string | null) => {
        chrome.downloads.onChanged.removeListener(onChanged);
        resolve(reason);
      };
      const onChanged = (delta: chrome.downloads.DownloadDelta) => {
        if (delta.id !== id) return;
        if (delta.state?.current === "complete") finish(null);
        else if (delta.state?.current === "interrupted") finish(friendly(delta.error?.current));
      };
      chrome.downloads.onChanged.addListener(onChanged);

      // A tiny file can finish before the listener above exists, so check once right now.
      chrome.downloads.search({ id }).then(([item]) => {
        if (item?.state === "complete") finish(null);
        else if (item?.state === "interrupted") finish(friendly(item.error));
      });
    });
  }

  // Opens files ZIP_PARALLEL at a time and hands them back IN ORDER.
  // Files Google refuses are skipped and listed in `failed`.
  private async *fetchInOrder(materials: Material[], failed: string[]) {
    const pending = new Map<number, Promise<Incoming | null>>();
    const start = (i: number) => {
      if (i < materials.length) pending.set(i, this.open(materials[i], failed));
    };
    for (let i = 0; i < ZIP_PARALLEL; i++) start(i);

    try {
      for (let i = 0; i < materials.length; i++) {
        const incoming = await pending.get(i)!;
        pending.delete(i);
        start(i + ZIP_PARALLEL); // as one finishes, the next one starts warming up
        if (incoming) yield { material: materials[i], incoming };
      }
    } finally {
      // Stopped early? Close every connection we opened but never used.
      for (const p of pending.values()) void (await p)?.cancel();
    }
  }

  // Opens one file as the student and starts reading it. Never throws; null = Google said no.
  private async open(material: Material, failed: string[]): Promise<Incoming | null> {
    try {
      const response = await fetch(material.url, {
        headers: { Authorization: `Bearer ${await auth.getToken()}` },
      });
      if (response.ok && response.body) return new Incoming(response);

      const reason = (await response.json().catch(() => null))?.error?.message ?? `error ${response.status}`;
      failed.push(`${material.title} (${reason})`);
    } catch {
      failed.push(`${material.title} (network error)`);
    }
    return null;
  }

  // Runs `work` on every item, `size` at a time.
  private async pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
    let next = 0;
    const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    });
    await Promise.all(workers);
  }

  // Returns a path nobody in this zip has used yet: "a.pdf", "a (2).pdf", "a (3).pdf"...
  private unique(used: Set<string>, folder: string, name: string, extension: string) {
    let path = `${folder}${name}.${extension}`;
    for (let n = 2; used.has(path); n++) path = `${folder}${name} (${n}).${extension}`;
    used.add(path);
    return path;
  }

  // Runs a file picker. Returns null if the student closes it.
  private async pick<T>(picker: () => Promise<T>): Promise<T | null> {
    try {
      return await picker();
    } catch (e) {
      if (isAbort(e)) return null;
      throw e;
    }
  }

  private async record(entries: DownloadRecord[]) {
    if (entries.length === 0) return;
    this.history = [...entries, ...this.history].slice(0, 50); // keep the last 50
    await save("history", this.history);
  }

  private reportFailed(failed: string[]) {
    if (failed.length) this.showError(`Couldn't download: ${failed.join("; ")}`);
  }

  private showError(message: string) {
    this.error = message;
    clearTimeout(this.errorTimer);
    this.errorTimer = setTimeout(() => (this.error = ""), 2000); // 2000 = two seconds
  }
}

export const downloads = new Downloads();