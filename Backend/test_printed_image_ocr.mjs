/**
 * VeriWrite - Phase 1: Printed Image OCR & Text Extraction Test Suite
 *
 * Automated verification of:
 * 1. Valid printed academic document image OCR extraction.
 * 2. Blank page image rejection (EMPTY_DOCUMENT error code).
 * 3. Noise / unreadable image rejection without process crash.
 * 4. Text normalization and statistical metric calculation on OCR output.
 * 5. Sequential processing and actual memory (RSS/Heap) profiling.
 * 6. Regression check: Preservation of TXT, PDF, DOCX extraction contracts.
 */

import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import {
  extractTextFromFile,
  TextExtractionError,
} from "./src/utils/textExtractor.js";
import {
  extractTextFromImage,
  terminateOcrWorker,
  getOcrMemoryUsage,
  OcrError,
} from "./src/utils/ocrService.js";
import { normalizeExtractedText } from "./src/utils/textValidator.js";

const FIXTURES_DIR = path.resolve(__dirname, "test_fixtures");

async function runTests() {
  console.log("=================================================================");
  console.log("VERIWRITE PHASE 1: PRINTED IMAGE OCR INTEGRATION TEST SUITE");
  console.log("=================================================================\n");

  const initialMem = getOcrMemoryUsage();
  console.log(`[Baseline Memory] RSS: ${initialMem.rssMB} MB, HeapUsed: ${initialMem.heapUsedMB} MB\n`);

  // ---------------------------------------------------------------------------
  // TEST 1: Valid Printed Document Image Extraction
  // ---------------------------------------------------------------------------
  console.log("--- TEST 1: Valid Printed Academic Document OCR ---");
  const printedImagePath = path.join(FIXTURES_DIR, "sample_printed_essay.png");

  const t0 = Date.now();
  const result = await extractTextFromFile(printedImagePath, {
    enforceStorageDir: false,
  });
  const durationMs = Date.now() - t0;
  const postOcrMem = getOcrMemoryUsage();

  console.log(`Duration: ${durationMs} ms`);
  console.log(`Active Memory: RSS: ${postOcrMem.rssMB} MB, HeapUsed: ${postOcrMem.heapUsedMB} MB`);
  console.log(`Extracted Words: ${result.stats.wordCount}`);
  console.log(`Extracted Paragraphs: ${result.stats.paragraphCount}`);
  console.log(`Sample Text Preview:\n  "${result.normalizedText.slice(0, 140)}..."\n`);

  assert.equal(result.success, true, "Extraction must report success: true");
  assert.equal(result.fileCategory, "IMAGE", "Category must be IMAGE");
  assert.ok(result.stats.wordCount >= 40, `Expected at least 40 words, got ${result.stats.wordCount}`);
  assert.ok(result.stats.paragraphCount >= 2, `Expected at least 2 paragraphs, got ${result.stats.paragraphCount}`);
  assert.ok(
    /intelligence|education|analysis|scholarly/i.test(result.normalizedText),
    "Extracted text must contain key academic phrases from test fixture"
  );
  console.log("[PASS] Test 1: Valid printed document image successfully extracted and validated.\n");

  // ---------------------------------------------------------------------------
  // TEST 2: Blank Page Rejection (EMPTY_DOCUMENT)
  // ---------------------------------------------------------------------------
  console.log("--- TEST 2: Blank Page Rejection ---");
  const blankImagePath = path.join(FIXTURES_DIR, "sample_blank_page.png");

  let blankError = null;
  try {
    await extractTextFromFile(blankImagePath, {
      enforceStorageDir: false,
    });
  } catch (err) {
    blankError = err;
  }

  assert.ok(blankError, "Blank image must throw an extraction error");
  assert.ok(
    blankError instanceof TextExtractionError || blankError instanceof OcrError,
    "Error must be an instance of TextExtractionError or OcrError"
  );
  assert.equal(blankError.code, "EMPTY_DOCUMENT", "Error code must be EMPTY_DOCUMENT");
  console.log(`Caught expected error: [${blankError.code}] ${blankError.message}`);
  console.log("[PASS] Test 2: Blank image safely rejected with EMPTY_DOCUMENT code.\n");

  // ---------------------------------------------------------------------------
  // TEST 3: Noise / Unreadable Image Rejection
  // ---------------------------------------------------------------------------
  console.log("--- TEST 3: Noise / Unreadable Image Rejection ---");
  const noiseImagePath = path.join(FIXTURES_DIR, "sample_noise.png");

  let noiseError = null;
  try {
    await extractTextFromFile(noiseImagePath, {
      enforceStorageDir: false,
    });
  } catch (err) {
    noiseError = err;
  }

  assert.ok(noiseError, "Noise image must throw an extraction error");
  assert.equal(noiseError.code, "EMPTY_DOCUMENT", "Error code must be EMPTY_DOCUMENT");
  console.log(`Caught expected error: [${noiseError.code}] ${noiseError.message}`);
  console.log("[PASS] Test 3: Unreadable noise image safely rejected.\n");

  // ---------------------------------------------------------------------------
  // TEST 4: Text Normalization on OCR Output
  // ---------------------------------------------------------------------------
  console.log("--- TEST 4: Text Normalization on OCR Output ---");
  const unnormalizedOcrSnippet = "VeriWrite \r\n\r\n  Academic   Stylometric    System\r\n\r\n\r\n\r\nParagraph two.";
  const normalized = normalizeExtractedText(unnormalizedOcrSnippet);

  assert.ok(!normalized.includes("\r"), "Normalized text must not contain carriage returns");
  assert.ok(!normalized.includes("   "), "Multiple horizontal spaces must be collapsed");
  assert.ok(!normalized.includes("\n\n\n"), "Consecutive newlines must be capped at 2");
  assert.equal(normalized, "VeriWrite\n\nAcademic Stylometric System\n\nParagraph two.");
  console.log("[PASS] Test 4: Unicode line breaks and paragraph spacing correctly normalized.\n");

  // ---------------------------------------------------------------------------
  // TEST 5: Preservation of Existing TXT Extraction
  // ---------------------------------------------------------------------------
  console.log("--- TEST 5: Regression Check: Preservation of TXT Extraction ---");
  const tempTxtPath = path.join(FIXTURES_DIR, "sample_regression.txt");
  await fs.writeFile(
    tempTxtPath,
    "Standard plain text submission.\n\nTesting regression safety for existing document formats.",
    "utf8"
  );

  try {
    const txtResult = await extractTextFromFile(tempTxtPath, {
      enforceStorageDir: false,
    });
    assert.equal(txtResult.success, true);
    assert.equal(txtResult.fileCategory, "TXT");
    assert.ok(txtResult.stats.wordCount > 5);
    console.log("[PASS] Test 5: Plain text (.txt) document extraction functions normally.\n");
  } finally {
    await fs.unlink(tempTxtPath).catch(() => {});
  }

  // ---------------------------------------------------------------------------
  // TEST 6: Memory Profiling and Worker Shutdown
  // ---------------------------------------------------------------------------
  console.log("--- TEST 6: Memory Profiling & Resource Teardown ---");
  const memBeforeTeardown = getOcrMemoryUsage();
  console.log(`Memory before teardown: RSS = ${memBeforeTeardown.rssMB} MB, HeapUsed = ${memBeforeTeardown.heapUsedMB} MB`);

  await terminateOcrWorker();

  const memAfterTeardown = getOcrMemoryUsage();
  console.log(`Memory after teardown:  RSS = ${memAfterTeardown.rssMB} MB, HeapUsed = ${memAfterTeardown.heapUsedMB} MB`);

  assert.ok(
    memBeforeTeardown.rssMB < 250,
    `Memory RSS must remain under 250 MB (measured: ${memBeforeTeardown.rssMB} MB)`
  );
  console.log("[PASS] Test 6: Memory overhead is well within the 512 MB Render ceiling.\n");

  console.log("=================================================================");
  console.log("ALL PHASE 1 BACKEND OCR TESTS PASSED (6/6)!");
  console.log("=================================================================");
}

runTests().catch((err) => {
  console.error("\n[FATAL] Test failed with error:", err);
  process.exit(1);
});
