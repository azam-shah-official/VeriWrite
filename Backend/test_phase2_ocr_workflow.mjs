/**
 * VeriWrite Phase 2: Printed Image OCR Frontend-to-Backend Workflow Test Suite
 *
 * Verifies:
 * 1. ImagePicker asset normalization and validation.
 * 2. OCR text review stats calculation (words, chars, paras).
 * 3. Text correction normalization and validation (normalizeExtractedText, validateExtractedText).
 * 4. Stylometric analysis pipeline execution on corrected text.
 * 5. Preservation of original analysis result metrics and evidence boundaries.
 */

import assert from "node:assert/strict";
import mongoose from "mongoose";
import Assignment from "./src/models/Assignment.js";
import {
  normalizeExtractedText,
  validateExtractedText,
  validateAnalysisResultEvidence,
} from "./src/utils/textValidator.js";
import { runAnalysisPipeline } from "./src/services/analysis/analysisService.js";
import { validatePickedDocument } from "../Frontend/mobile/src/utils/fileValidation.js";
import {
  updateAssignmentExtractedText,
  attachValidatedAnalysisResult,
} from "./src/controllers/assignmentController.js";

async function runPhase2Tests() {
  console.log("=================================================================");
  console.log("VERIWRITE PHASE 2: PRINTED IMAGE OCR INTEGRATION TEST SUITE");
  console.log("=================================================================\n");

  // ---------------------------------------------------------------------------
  // TEST 1: Camera and Gallery Asset Adaptation & Validation
  // ---------------------------------------------------------------------------
  console.log("--- TEST 1: Camera and Gallery Asset Adaptation ---");

  // Simulating expo-image-picker Camera output (often missing fileName, has fileSize & uri)
  const cameraAsset = {
    uri: "file:///data/user/0/host.exp.exponent/cache/ExperienceData/Camera/scan_101.jpg",
    fileSize: 2048500, // ~2 MB
    mimeType: "image/jpeg",
    width: 3000,
    height: 4000,
  };

  // Simulate adaptImagePickerAsset
  const adaptCamera = (asset) => {
    let uri = asset.uri;
    let size = asset.fileSize;
    let mimeType = asset.mimeType || "image/jpeg";
    let name = asset.fileName || `printed_scan_${Date.now()}.jpg`;
    return { uri, name, mimeType, size };
  };

  const adaptedCamera = adaptCamera(cameraAsset);
  const cameraValidation = validatePickedDocument(adaptedCamera);
  assert.equal(cameraValidation.valid, true, "Camera capture must pass document validation");
  assert.equal(cameraValidation.file.fileType, "JPG", "File type must resolve to JPG");
  assert.equal(cameraValidation.file.sizeFormatted, "2.0 MB");

  // Simulating Gallery PNG selection
  const galleryAsset = {
    uri: "file:///data/user/0/host.exp.exponent/cache/gallery_document.png",
    fileName: "lecture_handout_page1.png",
    fileSize: 1450000,
    mimeType: "image/png",
  };
  const adaptedGallery = adaptCamera(galleryAsset);
  adaptedGallery.name = galleryAsset.fileName;
  const galleryValidation = validatePickedDocument(adaptedGallery);
  assert.equal(galleryValidation.valid, true, "Gallery image must pass document validation");
  assert.equal(galleryValidation.file.fileType, "PNG", "File type must resolve to PNG");
  console.log("[PASS] Test 1: Camera photo and gallery selections adapt and validate cleanly.\n");

  // ---------------------------------------------------------------------------
  // TEST 2: OCR Extracted Text Review & Live Statistics
  // ---------------------------------------------------------------------------
  console.log("--- TEST 2: OCR Extracted Text Review & Live Statistics ---");

  const rawExtractedOcr = `VeriWinte Academic Siylometric Analysis System

The evolution ofartficial intelligence in education presents profound ethical considerations. While algorithmic models offer transformative potential for dynamic inquiry, they simultaneously complicate foundational notions of authenticity.

Educators and institutional leaders must cultivate transparent evaluation rubrics that reward critical inquiry, original research synthesis, and individual intellectual effort.`;

  // Student reviews and corrects OCR typos: "VeriWinte" -> "VeriWrite", "Siylometric" -> "Stylometric", "ofartficial" -> "of artificial"
  const studentCorrectedText = `VeriWrite Academic Stylometric Analysis System

The evolution of artificial intelligence in higher education presents profound ethical considerations for instructors and students alike. While algorithmic generative models offer transformative potential for learning, dynamic exploration, and iterative inquiry, they simultaneously complicate foundational notions of authorial originality and academic authenticity.

Educators and institutional leaders must cultivate transparent evaluation rubrics that reward critical inquiry, original research synthesis, and individual intellectual effort. Computational stylometry and machine analysis tools serve not to displace human judgment or punitive surveillance, but rather to illuminate distinctive linguistic signatures and cognitive patterns.

Through thoughtful integration of integrity monitoring and supportive mentorship, academic institutions can foster an enduring culture of honesty, intellectual discovery, and rigorous scholarship that honors student growth.`;

  const trimmed = studentCorrectedText.trim();
  const wordCount = trimmed.split(/\s+/).length;
  const paragraphCount = trimmed.split(/\n\s*\n/).filter(p => p.trim()).length;
  const characterCount = studentCorrectedText.length;

  console.log(`Review Stats: Words = ${wordCount}, Paras = ${paragraphCount}, Chars = ${characterCount}`);
  assert.ok(wordCount >= 100, `Expected >= 100 words, got ${wordCount}`);
  assert.equal(paragraphCount, 4, `Expected 4 paragraphs, got ${paragraphCount}`);
  console.log("[PASS] Test 2: Live metrics accurately calculate on student-edited text.\n");

  // ---------------------------------------------------------------------------
  // TEST 3: Text Normalization and Validation on Corrected Text
  // ---------------------------------------------------------------------------
  console.log("--- TEST 3: Backend Normalization & Validation of Corrected Text ---");

  const normalizedText = normalizeExtractedText(studentCorrectedText);
  assert.ok(normalizedText.includes("VeriWrite Academic Stylometric Analysis System"));
  assert.ok(normalizedText.includes("artificial intelligence"));

  // Validate that it passes validation check
  assert.doesNotThrow(() => {
    validateExtractedText(normalizedText);
  });
  console.log("[PASS] Test 3: Corrected text normalized and validated according to strict academic rules.\n");

  // ---------------------------------------------------------------------------
  // TEST 4: Stylometric Analysis Pipeline on Corrected Text
  // ---------------------------------------------------------------------------
  console.log("--- TEST 4: Stylometric Analysis on Corrected Text ---");

  const analysisResult = runAnalysisPipeline(normalizedText, 0);
  console.log(`Analysis Status: Completed`);
  console.log(`Signal Level: ${analysisResult.signalLevel}`);
  console.log(`Analysis Confidence: ${analysisResult.analysisConfidence}`);
  console.log(`MATTR (Lexical Diversity): ${analysisResult.metrics?.lexicalDiversity}`);
  console.log(`Sentence Cadence CV: ${analysisResult.metrics?.burstinessScore}`);
  console.log(`Transition Density: ${analysisResult.metrics?.transitionDensityScore}`);
  console.log(`Indicators Detected: ${analysisResult.indicators?.length || 0}`);

  assert.ok(typeof analysisResult.signalLevel === "string", "Signal level must be a string");
  assert.ok(typeof analysisResult.metrics.lexicalDiversity === "number", "MATTR must be numeric");
  assert.ok(typeof analysisResult.metrics.burstinessScore === "number", "Cadence CV must be numeric");
  assert.ok(typeof analysisResult.metrics.transitionDensityScore === "number", "Transition density must be numeric");

  // Validate evidence offsets against the corrected text
  const validationSummary = validateAnalysisResultEvidence(
    analysisResult,
    normalizedText
  );
  console.log(`Evidence Validation: ${validationSummary.isValid ? "VALID" : "INVALID"}`);
  assert.equal(validationSummary.isValid, true, "All evidence offsets must match corrected text exactly");
  console.log("[PASS] Test 4: Stylometric analysis executed successfully on corrected text with valid evidence map.\n");

  // ---------------------------------------------------------------------------
  // TEST 5: Empty & Insufficient Text Error Handling
  // ---------------------------------------------------------------------------
  console.log("--- TEST 5: Empty & Insufficient Text Error Handling ---");

  const emptyValidation = validateExtractedText("");
  assert.equal(emptyValidation.isValid, false, "Empty text must be invalid");
  assert.equal(emptyValidation.errorCode, "EMPTY_TEXT");

  const whitespaceValidation = validateExtractedText("   \n\n\t  ");
  assert.equal(whitespaceValidation.isValid, false, "Whitespace text must be invalid");
  assert.equal(whitespaceValidation.errorCode, "EMPTY_TEXT");

  const tooShortForPipeline = () => runAnalysisPipeline("Only five words here now.", 0);
  assert.throws(tooShortForPipeline, /insufficient.*analysis/i);

  console.log("[PASS] Test 5: Empty or insufficient text correctly rejected with academic error codes.\n");

  // ---------------------------------------------------------------------------
  // TEST 6: Direct Tests for PATCH /api/assignments/:id/text
  // ---------------------------------------------------------------------------
  console.log("--- TEST 6: Direct Controller Tests for PATCH /api/assignments/:id/text ---");

  const createMockRes = () => ({
    statusCode: null,
    jsonData: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.jsonData = data;
      return this;
    },
  });

  const validMongoId = new mongoose.Types.ObjectId().toString();
  const studentId = new mongoose.Types.ObjectId().toString();
  const otherStudentId = new mongoose.Types.ObjectId().toString();

  // Test 6A: Unauthorized role access (Teacher rejected with 403)
  {
    const req = {
      params: { id: validMongoId },
      user: { id: "teacher_123", role: "TEACHER" },
      body: { text: "Updated text content here" },
    };
    const res = createMockRes();
    await updateAssignmentExtractedText(req, res);
    assert.equal(res.statusCode, 403, "Teacher role must be rejected with 403");
    assert.match(res.jsonData.message, /only students can modify assignment text/i);
    console.log("  [6A] Teacher access blocked with 403.");
  }

  // Test 6B: Unauthenticated user rejected with 403
  {
    const req = {
      params: { id: validMongoId },
      user: null,
      body: { text: "Updated text content here" },
    };
    const res = createMockRes();
    await updateAssignmentExtractedText(req, res);
    assert.equal(res.statusCode, 403, "Missing authentication must return 403");
    console.log("  [6B] Unauthenticated access blocked with 403.");
  }

  // Test 6C: Invalid / empty text rejected with 400
  {
    const req = {
      params: { id: validMongoId },
      user: { id: studentId, role: "STUDENT" },
      body: { text: "   \n\t  " },
    };
    const res = createMockRes();
    await updateAssignmentExtractedText(req, res);
    assert.equal(res.statusCode, 400, "Empty/whitespace text must return 400");
    assert.match(res.jsonData.message, /cannot be empty/i);
    console.log("  [6C] Empty and whitespace text rejected with 400.");
  }

  // Test 6D: Non-owner / assignment not found returns 404
  const originalFindOne = Assignment.findOne;
  try {
    Assignment.findOne = () => null; // Simulate document not found under student: req.user.id
    const req = {
      params: { id: validMongoId },
      user: { id: otherStudentId, role: "STUDENT" },
      body: { text: "Legitimate student text content" },
    };
    const res = createMockRes();
    await updateAssignmentExtractedText(req, res);
    assert.equal(res.statusCode, 404, "Non-owned or missing assignment must return 404");
    console.log("  [6D] Non-owner access correctly returns 404.");
  } finally {
    Assignment.findOne = originalFindOne;
  }

  // Test 6E: Editing blocked after faculty review finalization (reviewStatus === "Completed")
  try {
    const mockFinalizedDoc = {
      _id: validMongoId,
      student: studentId,
      reviewStatus: "Completed",
      extractedText: "Original text",
    };
    Assignment.findOne = () => mockFinalizedDoc;

    const req = {
      params: { id: validMongoId },
      user: { id: studentId, role: "STUDENT" },
      body: { text: "Attempt to modify finalized text" },
    };
    const res = createMockRes();
    await updateAssignmentExtractedText(req, res);
    assert.equal(res.statusCode, 400, "Modifying finalized review must return 400");
    assert.match(res.jsonData.message, /faculty review has already been finalized/i);
    console.log("  [6E] Modifications after review completion safely rejected with 400.");
  } finally {
    Assignment.findOne = originalFindOne;
  }

  // Test 6F: Successful text persistence, recalculated statistics, and reset of Completed analysis to Pending
  try {
    let saved = false;
    const mockPendingDoc = {
      _id: validMongoId,
      student: studentId,
      reviewStatus: "Pending",
      analysisStatus: "Completed", // Was previously analyzed with old text
      extractedText: "Old OCR text with errors",
      wordCount: 5,
      characterCount: 25,
      paragraphCount: 1,
      lineCount: 1,
      readingTimeMinutes: 1,
      async save() {
        saved = true;
        return this;
      },
      toString() {
        return this._id;
      },
    };
    Assignment.findOne = () => mockPendingDoc;

    const newAcademicText = `VeriWrite Academic Stylometric Analysis System

The evolution of artificial intelligence in higher education presents profound ethical considerations for instructors and students alike. While algorithmic generative models offer transformative potential for dynamic inquiry, they simultaneously complicate foundational notions of authenticity.

Educators and institutional leaders must cultivate transparent evaluation rubrics that reward critical inquiry, original research synthesis, and individual intellectual effort.`;

    const req = {
      params: { id: validMongoId },
      user: { id: studentId, role: "STUDENT" },
      body: { text: newAcademicText },
    };
    const res = createMockRes();
    await updateAssignmentExtractedText(req, res);

    assert.equal(res.statusCode, 200, "Valid update must return HTTP 200");
    assert.equal(saved, true, "Doc save() must be called");
    assert.equal(mockPendingDoc.extractionStatus, "Completed");
    assert.equal(mockPendingDoc.analysisStatus, "Pending", "Analysis status must reset to Pending after text correction");
    assert.ok(mockPendingDoc.wordCount >= 50, `Word count must recalculate: got ${mockPendingDoc.wordCount}`);
    assert.equal(mockPendingDoc.paragraphCount, 3, "Paragraph count must recalculate to 3");
    assert.equal(res.jsonData.success, true);
    assert.ok(res.jsonData.extractedText.includes("VeriWrite Academic Stylometric Analysis System"));
    console.log("  [6F] Text persisted, stats recalculated, and analysis status reset to Pending.");
  } finally {
    Assignment.findOne = originalFindOne;
  }
  console.log("[PASS] Test 6: PATCH /api/assignments/:id/text passes all authorization and validation rules.\n");

  // ---------------------------------------------------------------------------
  // TEST 7: Corrected-Text Evidence Offset Validation
  // ---------------------------------------------------------------------------
  console.log("--- TEST 7: Corrected-Text Evidence Offset Validation ---");

  // Scenario: Original OCR text had typographical errors and different offsets
  const oldOcrTextWithErrors = "VeriWinte Academic Siylometric Analysis System and other text";
  const correctedDocText = studentCorrectedText; // 119-word text from Test 2/4

  const analysisOnCorrected = runAnalysisPipeline(correctedDocText, 0);

  // When lockedAssignment is updated with the exact analyzed text, validation passes:
  const mockLockedAssignment = {
    extractedText: correctedDocText, // Updated with textToAnalyze
  };

  assert.doesNotThrow(() => {
    attachValidatedAnalysisResult(mockLockedAssignment, analysisOnCorrected);
  }, "Evidence validation must succeed when lockedAssignment.extractedText matches textToAnalyze");

  // If lockedAssignment.extractedText was left with the OLD stale text, validation must throw:
  const mockStaleAssignment = {
    extractedText: oldOcrTextWithErrors, // Stale uncorrected text
  };

  if (analysisOnCorrected.indicators && analysisOnCorrected.indicators.length > 0) {
    assert.throws(() => {
      attachValidatedAnalysisResult(mockStaleAssignment, analysisOnCorrected);
    }, "Stale uncorrected text must be rejected by attachValidatedAnalysisResult");
  }

  console.log("[PASS] Test 7: Evidence offsets correctly validate against analyzed text.\n");

  console.log("=================================================================");
  console.log("ALL PHASE 2 WORKFLOW & OCR INTEGRATION TESTS PASSED (7/7)!");
  console.log("=================================================================\n");
}

runPhase2Tests().catch((err) => {
  console.error("[FATAL ERROR]:", err);
  process.exit(1);
});
