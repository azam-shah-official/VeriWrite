/**
 * VeriWrite - Free & Open-Source Printed Image OCR Service
 *
 * Utilizes Tesseract.js WebAssembly core with strictly local offline language models.
 * Runs completely on backend with:
 * - Zero paid cloud APIs or billing accounts.
 * - Zero runtime network downloads (fully offline eng.traineddata).
 * - Sequential single-task execution to protect memory limits (512 MB Render limit).
 * - Automatic worker lifecycle management and graceful error recovery.
 */

import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createWorker } from "tesseract.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const TESSDATA_DIR = path.resolve(__dirname, "../assets/tessdata");

/**
 * Custom error class for OCR failures.
 */
export class OcrError extends Error {
  constructor(message, code = "OCR_EXTRACTION_FAILED", originalError = null) {
    super(message);
    this.name = "OcrError";
    this.code = code;
    if (originalError) {
      this.cause = originalError;
    }
  }
}

// Sequential execution queue lock (ensures max 1 concurrent OCR task)
let queuePromise = Promise.resolve();

function runSequentially(fn) {
  const next = queuePromise.then(() => fn());
  queuePromise = next.catch(() => {});
  return next;
}

// Managed singleton worker instance
let activeWorker = null;

/**
 * Lazily initializes or returns the active Tesseract.js worker with local traineddata.
 */
async function getOrCreateWorker() {
  if (activeWorker) {
    return activeWorker;
  }

  const trainedDataPath = path.join(TESSDATA_DIR, "eng.traineddata");
  try {
    await fs.access(trainedDataPath);
  } catch (_err) {
    throw new OcrError(
      "Local English OCR traineddata is missing. Offline recognition cannot proceed.",
      "MISSING_TRAINEDDATA"
    );
  }

  try {
    activeWorker = await createWorker("eng", 1, {
      langPath: TESSDATA_DIR,
      gzip: false,
      cacheMethod: "readOnly",
      logger: () => {}, // Suppress noisy stdout logs in production
      errorHandler: (err) => {
        console.error("[VeriWrite OCR Worker Error]:", err?.message || err);
        terminateOcrWorker();
      },
    });
    return activeWorker;
  } catch (initErr) {
    activeWorker = null;
    throw new OcrError(
      `Failed to initialize local OCR engine: ${initErr?.message || initErr}`,
      "OCR_INIT_FAILED",
      initErr
    );
  }
}

/**
 * Terminates the active worker and releases WebAssembly memory.
 */
export async function terminateOcrWorker() {
  if (activeWorker) {
    try {
      await activeWorker.terminate();
    } catch (_err) {
      // Ignore cleanup error
    } finally {
      activeWorker = null;
    }
  }
}

/**
 * Extracts printed English text from an image file path or Buffer.
 * Enforces sequential processing to preserve memory headroom.
 *
 * @param {string|Buffer} filePathOrBuffer - Path or Buffer of the JPEG/PNG image.
 * @param {object} [options={}] - Options.
 * @returns {Promise<{ text: string, confidence: number, fileCategory: string }>}
 */
export async function extractTextFromImage(filePathOrBuffer, _options = {}) {
  return runSequentially(async () => {
    const worker = await getOrCreateWorker();

    let result;
    try {
      result = await worker.recognize(filePathOrBuffer);
    } catch (recErr) {
      // Force worker reset on processing failure to avoid corrupted state
      await terminateOcrWorker();
      throw new OcrError(
        `OCR recognition failed on image: ${recErr?.message || recErr}`,
        "OCR_PROCESSING_FAILED",
        recErr
      );
    }

    const rawText = result?.data?.text || "";
    const confidence =
      typeof result?.data?.confidence === "number" ? result.data.confidence : 0;
    const trimmed = rawText.trim();

    if (!trimmed) {
      throw new OcrError(
        "The uploaded image contains no readable text content. Please ensure the photo is clear, upright, and legible.",
        "EMPTY_DOCUMENT"
      );
    }

    return {
      text: rawText,
      confidence,
      fileCategory: "IMAGE",
    };
  });
}

/**
 * Utility helper to measure active process memory (for profiling and verification).
 */
export function getOcrMemoryUsage() {
  const mem = process.memoryUsage();
  return {
    rssMB: Number((mem.rss / 1024 / 1024).toFixed(2)),
    heapUsedMB: Number((mem.heapUsed / 1024 / 1024).toFixed(2)),
    heapTotalMB: Number((mem.heapTotal / 1024 / 1024).toFixed(2)),
    externalMB: Number((mem.external / 1024 / 1024).toFixed(2)),
  };
}
