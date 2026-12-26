/**
 * VeriWrite - Feature 2 Task 1: Evidence Extraction & Mapping Test Suite
 *
 * Requirements Verified:
 * 1. Exact evidence extraction from Feature 1 analysis results.
 * 2. Accurate character offsets and slice equality (extractedText.slice(charStart, charEnd) === snippet).
 * 3. Evidence-to-indicator mapping with stable findingId and indicator metadata.
 * 4. Multiple findings across multiple indicators in a single assignment.
 * 5. Safe handling of missing, negative, inverted, out-of-bounds, or mismatched offsets without crashing.
 * 6. Duplicate evidence prevention and deduplication.
 * 7. Paragraph-based grouping for downstream review navigation.
 * 8. End-to-end integration with live database persistence against 'veriwrite_test'.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import dns from "node:dns";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import dotenv from "dotenv";

dns.setServers(["1.1.1.1", "8.8.8.8"]);
dotenv.config({ path: "D:/First_Project/Backend/.env" });

import User from "./src/models/User.js";
import Assignment from "./src/models/Assignment.js";
import { ASSIGNMENTS_STORAGE_DIR } from "./src/middleware/uploadMiddleware.js";
import { runAnalysisPipeline } from "./src/services/analysis/analysisService.js";
import {
  extractEvidenceMap,
  getFindingById,
  getFindingsByParagraph,
  getPedagogicalExplanation,
  partitionTextIntoParagraphsAndSegments,
} from "./src/services/analysis/evidenceMapper.js";
import {
  attachValidatedAnalysisResult,
  getAssignmentEvidence,
  getMyAssignments,
  analyzeAssignment,
  uploadAssignment,
  getInstituteTeachers,
} from "./src/controllers/assignmentController.js";

const TARGET_TEST_DB = "veriwrite_test";
const PRODUCTION_DB = "veriwrite";

let passedCount = 0;
let failedCount = 0;

function reportPass(category, testName) {
  passedCount++;
  console.log(`  [PASS] [${category}] ${testName}`);
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
}

async function runTestSuite() {
  console.log("===============================================================================");
  console.log("   VeriWrite Feature 2: Evidence Extraction & Mapping Verification Suite");
  console.log("===============================================================================\n");

  const sampleDocument = `
Academic discourse frequently requires that scholars formulate arguments with precision and clarity. Furthermore, research methodologies must demonstrate rigorous empirical validation across multiple experimental trials. However, inconsistent findings often challenge conventional theoretical paradigms, suggesting that broader contextual factors warrant sustained investigation. Consequently, interdisciplinary syntheses provide valuable perspectives for interpreting complex sociological phenomena.

In addition, comparative analyses reveal subtle nuances that singular disciplinary frameworks tend to overlook. Therefore, future academic inquiries should adopt flexible methodological approaches that accommodate diverse evidentiary paradigms. Moreover, pedagogical frameworks must evolve to incorporate contemporary technological advancements while maintaining foundational analytical integrity. Furthermore, collaborative investigations across international institutions facilitate comprehensive data collection and foster nuanced cross-cultural interpretations. Ultimately, the scholarly community benefits substantially when researchers systematically cross-reference empirical findings with historical methodologies.
`.trim();

  // ==========================================================================
  // SECTION 1: Exact Evidence Extraction & Slice Invariant
  // ==========================================================================
  console.log("--- Section 1: Exact Evidence Extraction & Slice Verification ---");

  const snip1 = "Furthermore, research methodologies must demonstrate rigorous empirical validation across multiple experimental trials.";
  const snip2 = "However, inconsistent findings often challenge conventional theoretical paradigms, suggesting that broader contextual factors warrant sustained investigation.";

  const s1Start = sampleDocument.indexOf(snip1);
  const s1End = s1Start + snip1.length;
  const s2Start = sampleDocument.indexOf(snip2);
  const s2End = s2Start + snip2.length;

  assert.ok(s1Start !== -1, "snip1 must be present in sampleDocument");
  assert.ok(s2Start !== -1, "snip2 must be present in sampleDocument");

  const mockAnalysisResult = {
    signalLevel: "Medium",
    metrics: {
      burstinessScore: 0.22,
      lexicalDiversity: 0.65,
      sentenceLengthVariance: 12.5,
      transitionDensityScore: 0.60,
      totalSentencesAnalyzed: 9,
      totalParagraphsAnalyzed: 2,
    },
    indicators: [
      {
        code: "ELEVATED_TRANSITION_DENSITY",
        label: "Elevated Transition Density",
        severity: "High",
        explanation: "60% of sentences incorporate formal discourse transitions.",
        evidence: [
          {
            findingId: "FND-ELEVATED_TRANSITION_DENSITY-1",
            snippet: snip1,
            paragraphIndex: 0,
            sentenceIndex: 1,
            charStart: s1Start,
            charEnd: s1End,
            flagReason: "Contains formal discourse marker(s): furthermore.",
          },
          {
            findingId: "FND-ELEVATED_TRANSITION_DENSITY-2",
            snippet: snip2,
            paragraphIndex: 0,
            sentenceIndex: 2,
            charStart: s2Start,
            charEnd: s2End,
            flagReason: "Contains formal discourse marker(s): however.",
          },
        ],
      },
      {
        code: "LOW_LEXICAL_DIVERSITY",
        label: "Low Lexical Diversity",
        severity: "Medium",
        explanation: "Vocabulary diversity across 50-word windows is 0.65.",
        evidence: [
          {
            findingId: "FND-LOW_LEXICAL_DIVERSITY-1",
            snippet: "Moving-Average Type-Token Ratio across 50-word windows is 0.65.",
            paragraphIndex: 0,
            sentenceIndex: null,
            charStart: null,
            charEnd: null,
            flagReason: "Restricted vocabulary breadth across consecutive 50-word windows.",
          },
        ],
      },
    ],
    limitations: ["Exploratory stylometric indicator only."],
    runCount: 1,
  };

  const mapResult = extractEvidenceMap(mockAnalysisResult, sampleDocument);

  assert.equal(mapResult.totalFindings, 3, "Total findings should be 3");
  assert.equal(mapResult.anchoredFindings, 2, "Anchored findings should be 2");
  assert.equal(mapResult.documentFindings, 1, "Document findings should be 1");
  assert.equal(mapResult.validFindings, 3, "All 3 findings should be valid");
  assert.equal(mapResult.invalidFindings, 0, "No findings should be invalid");

  // Check exact slice invariant on anchored findings
  const f1 = mapResult.findings.find((f) => f.findingId === "FND-ELEVATED_TRANSITION_DENSITY-1");
  assert.ok(f1, "Finding 1 must exist");
  assert.equal(f1.charStart, s1Start);
  assert.equal(f1.charEnd, s1End);
  assert.equal(f1.sliceMatch, true, "Slice match must be verified true");
  assert.equal(sampleDocument.slice(f1.charStart, f1.charEnd), f1.snippet, "Extracted slice must equal snippet");
  reportPass("EXTRACTION", "1. Exact evidence extracted with slice equality verified");

  // Check document-level unanchored finding
  const fDoc = mapResult.findings.find((f) => f.findingId === "FND-LOW_LEXICAL_DIVERSITY-1");
  assert.ok(fDoc, "Document finding must exist");
  assert.equal(fDoc.isAnchored, false);
  assert.equal(fDoc.charStart, null);
  assert.equal(fDoc.charEnd, null);
  assert.equal(fDoc.status, "UNANCHORED");
  reportPass("EXTRACTION", "2. Unanchored document-level evidence handled cleanly");

  // ==========================================================================
  // SECTION 2: Evidence-to-Indicator Mapping & Traceability
  // ==========================================================================
  console.log("--- Section 2: Indicator Association & Finding Lookups ---");

  assert.ok(mapResult.byIndicator["ELEVATED_TRANSITION_DENSITY"], "byIndicator must contain transition density");
  assert.equal(mapResult.byIndicator["ELEVATED_TRANSITION_DENSITY"].length, 2);
  assert.ok(mapResult.byIndicator["LOW_LEXICAL_DIVERSITY"], "byIndicator must contain low lexical diversity");
  assert.equal(mapResult.byIndicator["LOW_LEXICAL_DIVERSITY"].length, 1);

  // Test getFindingById helper
  const foundById = getFindingById(mapResult, "FND-ELEVATED_TRANSITION_DENSITY-2");
  assert.ok(foundById);
  assert.equal(foundById.indicatorCode, "ELEVATED_TRANSITION_DENSITY");
  assert.equal(foundById.paragraphIndex, 0);
  assert.equal(foundById.sentenceIndex, 2);
  assert.equal(foundById.severity, "High");
  assert.equal(foundById.flagReason, "Contains formal discourse marker(s): however.");
  reportPass("MAPPING", "3. Findings correctly mapped to indicators and accessible by ID");

  // Test getFindingsByParagraph helper
  const p0Findings = getFindingsByParagraph(mapResult, 0);
  assert.equal(p0Findings.length, 3, "Paragraph 0 should have 3 findings");
  const p1Findings = getFindingsByParagraph(mapResult, 1);
  assert.equal(p1Findings.length, 0, "Paragraph 1 should have 0 findings");
  reportPass("MAPPING", "4. Findings indexed and retrievable by paragraph");

  // ==========================================================================
  // SECTION 3: Duplicate Evidence Prevention
  // ==========================================================================
  console.log("--- Section 3: Duplicate Evidence Prevention ---");

  const duplicateResult = {
    indicators: [
      {
        code: "UNIFORM_SENTENCE_CADENCE",
        label: "Uniform Sentence Cadence",
        severity: "Medium",
        explanation: "Test explanation",
        evidence: [
          {
            findingId: "FND-UNIFORM_SENTENCE_CADENCE-1",
            snippet: snip1,
            paragraphIndex: 0,
            sentenceIndex: 1,
            charStart: s1Start,
            charEnd: s1End,
            flagReason: "Test flag reason.",
          },
          // Exact duplicate of the item above
          {
            findingId: "FND-UNIFORM_SENTENCE_CADENCE-1",
            snippet: snip1,
            paragraphIndex: 0,
            sentenceIndex: 1,
            charStart: s1Start,
            charEnd: s1End,
            flagReason: "Test flag reason.",
          },
        ],
      },
    ],
  };

  const deduplicatedMap = extractEvidenceMap(duplicateResult, sampleDocument, { deduplicate: true });
  assert.equal(deduplicatedMap.totalFindings, 1, "Duplicate evidence item must be skipped");
  reportPass("DEDUPLICATION", "5. Duplicate evidence records prevented without data loss");

  // ==========================================================================
  // SECTION 4: Invalid, Out-of-Bounds & Missing Offsets Tolerance
  // ==========================================================================
  console.log("--- Section 4: Fault Tolerance & Out-of-Bounds Offsets ---");

  const flawedResult = {
    indicators: [
      {
        code: "FORMULAIC_PHRASE_USAGE",
        label: "Formulaic Phrase Usage",
        severity: "Medium",
        explanation: "Stock phrases",
        evidence: [
          // 4.1 Negative charStart
          {
            snippet: "Negative offset text",
            paragraphIndex: 0,
            charStart: -5,
            charEnd: 20,
            flagReason: "Negative start test",
          },
          // 4.2 Inverted range (charEnd <= charStart)
          {
            snippet: "Inverted offset text",
            paragraphIndex: 0,
            charStart: 50,
            charEnd: 30,
            flagReason: "Inverted range test",
          },
          // 4.3 Out of bounds (charEnd > document length)
          {
            snippet: "Beyond end text",
            paragraphIndex: 0,
            charStart: 10,
            charEnd: 999999,
            flagReason: "Out of bounds test",
          },
          // 4.4 Snippet mismatch
          {
            snippet: "Completely fabricated text that does not exist in sampleDocument",
            paragraphIndex: 0,
            charStart: 0,
            charEnd: 50,
            flagReason: "Mismatch test",
          },
          // 4.5 Incomplete offsets (start given, end missing)
          {
            snippet: "Incomplete offsets text",
            paragraphIndex: 0,
            charStart: 10,
            charEnd: null,
            flagReason: "Missing end test",
          },
        ],
      },
    ],
  };

  // Must not throw exception
  const flawedMap = extractEvidenceMap(flawedResult, sampleDocument);
  assert.equal(flawedMap.totalFindings, 5, "All 5 flawed items mapped safely");
  assert.equal(flawedMap.validFindings, 0, "Zero findings should be valid");
  assert.equal(flawedMap.invalidFindings, 5, "All 5 findings identified as invalid");

  const statuses = flawedMap.findings.map((f) => f.status);
  assert.ok(statuses.includes("NEGATIVE_CHAR_START"), "Must include NEGATIVE_CHAR_START");
  assert.ok(statuses.includes("INVALID_OFFSET_RANGE"), "Must include INVALID_OFFSET_RANGE");
  assert.ok(statuses.includes("OFFSET_OUT_OF_BOUNDS"), "Must include OFFSET_OUT_OF_BOUNDS");
  assert.ok(statuses.includes("SNIPPET_MISMATCH"), "Must include SNIPPET_MISMATCH");
  assert.ok(statuses.includes("INCOMPLETE_OFFSETS"), "Must include INCOMPLETE_OFFSETS");
  reportPass("FAULT_TOLERANCE", "6. Missing, negative, inverted, out-of-bounds, and mismatched offsets handled safely");

  // ==========================================================================
  // SECTION 4B: Pedagogical Explanations & Student Guidance
  // ==========================================================================
  console.log("--- Section 4B: Pedagogical Explanations & Student Guidance ---");

  const indicatorCodes = [
    "UNIFORM_SENTENCE_CADENCE",
    "LOW_LEXICAL_DIVERSITY",
    "ELEVATED_TRANSITION_DENSITY",
    "REPETITIVE_SYNTACTIC_STARTERS",
    "FORMULAIC_PHRASE_USAGE",
  ];

  for (const code of indicatorCodes) {
    const ped = getPedagogicalExplanation(code, "Test Flag Reason");
    assert.ok(ped.studentFriendlyMeaning && ped.studentFriendlyMeaning.length > 10, `${code} has studentFriendlyMeaning`);
    assert.ok(ped.whyFlagged && ped.whyFlagged.length > 5, `${code} has whyFlagged`);
    assert.ok(ped.improvementTip && ped.improvementTip.length > 10, `${code} has improvementTip`);
    assert.ok(ped.disclaimer && ped.disclaimer.length > 10, `${code} has disclaimer`);

    // Verify non-accusatory language
    assert.ok(!ped.studentFriendlyMeaning.toLowerCase().includes("used ai"), "No accusatory claims in meaning");
    assert.ok(!ped.improvementTip.toLowerCase().includes("used ai"), "No accusatory claims in tips");
    assert.ok(
      ped.disclaimer.toLowerCase().includes("does not prove") ||
        ped.disclaimer.toLowerCase().includes("does not confirm") ||
        ped.disclaimer.toLowerCase().includes("does not") ||
        ped.disclaimer.toLowerCase().includes("do not"),
      "Disclaimer reinforces non-proof nature"
    );
  }

  // Fallback for custom / unknown indicator
  const fallbackPed = getPedagogicalExplanation("CUSTOM_UNKNOWN_METRIC");
  assert.ok(fallbackPed.concept, "Fallback has concept");
  assert.ok(fallbackPed.studentFriendlyMeaning, "Fallback has studentFriendlyMeaning");
  assert.ok(fallbackPed.improvementTip, "Fallback has improvementTip");

  reportPass("PEDAGOGICAL_GUIDANCE", "7. All indicators provide student-friendly explanations, why-flagged reasons, tips, and non-accusatory disclaimers");

  // ==========================================================================
  // SECTION 4C: Highlighted Text Partitioning & Invariant Verification
  // ==========================================================================
  console.log("--- Section 4C: Highlighted Text Partitioning & Invariant Verification ---");

  const multiParaDoc =
    "In the first paragraph, academic writing presents initial context.\n\n" +
    "Furthermore, in the second paragraph, subsequent analysis proceeds. Moreover, extensive comparisons follow.\n\n" +
    "Finally, in the concluding paragraph, synthesis completes the submission.";

  const testFindings = [
    {
      findingId: "FND-CADENCE-1",
      indicatorCode: "UNIFORM_SENTENCE_CADENCE",
      severity: "Medium",
      isAnchored: true,
      status: "VALID",
      charStart: 0,
      charEnd: 67, // Whole first paragraph
      snippet: multiParaDoc.slice(0, 67),
    },
    {
      findingId: "FND-TRANS-1",
      indicatorCode: "ELEVATED_TRANSITION_DENSITY",
      severity: "High",
      isAnchored: true,
      status: "VALID",
      charStart: 69, // Second paragraph starts at 69
      charEnd: 137, // First sentence of 2nd para
      snippet: multiParaDoc.slice(69, 137),
    },
    {
      findingId: "FND-OVERLAP-1",
      indicatorCode: "FORMULAIC_PHRASE_USAGE",
      severity: "Low",
      isAnchored: true,
      status: "VALID",
      charStart: 82, // Inside the second paragraph first sentence (overlapping with TRANS-1)
      charEnd: 102,
      snippet: multiParaDoc.slice(82, 102),
    },
    // Document-level unanchored finding
    {
      findingId: "FND-DOC-1",
      indicatorCode: "LOW_LEXICAL_DIVERSITY",
      severity: "High",
      isAnchored: false,
      status: "UNANCHORED",
      charStart: null,
      charEnd: null,
      snippet: "Document-level MATTR ratio 0.60",
    },
  ];

  const partitionedParas = partitionTextIntoParagraphsAndSegments(multiParaDoc, testFindings);
  assert.equal(partitionedParas.length, 3, "3 paragraphs partitioned");

  // Invariant 1: Concatenation of all paragraphs with separators equals original text exactly
  const reconstructedDoc = partitionedParas.map((p) => p.text + p.separator).join("");
  assert.equal(reconstructedDoc, multiParaDoc, "Paragraphs + separators equal original text identically");

  // Invariant 2: In every paragraph, concatenating all segments equals paragraph text identically
  for (const p of partitionedParas) {
    const segReconstruction = p.segments.map((s) => s.text).join("");
    assert.equal(segReconstruction, p.text, `Segments in paragraph ${p.paragraphIndex} equal paragraph text identically`);
  }

  // Invariant 3: Overlapping segment has both finding IDs
  const para2 = partitionedParas[1];
  const overlapSeg = para2.segments.find((s) => s.findingIds.includes("FND-OVERLAP-1"));
  assert.ok(overlapSeg, "Overlapping segment exists in paragraph 2");
  assert.ok(overlapSeg.findingIds.includes("FND-TRANS-1"), "Overlapping segment includes FND-TRANS-1");
  assert.ok(overlapSeg.findingIds.includes("FND-OVERLAP-1"), "Overlapping segment includes FND-OVERLAP-1");
  assert.equal(overlapSeg.severity, "High", "Overlap resolves to highest severity (High > Low)");

  // Invariant 4: Unanchored document finding is NOT in text segments
  const allSegFindingIds = partitionedParas.flatMap((p) => p.segments.flatMap((s) => s.findingIds));
  assert.ok(!allSegFindingIds.includes("FND-DOC-1"), "Unanchored finding never produces text segment highlights");

  // Invariant 5: Exact slice match for all segment slices
  for (const p of partitionedParas) {
    for (const seg of p.segments) {
      assert.equal(multiParaDoc.slice(seg.charStart, seg.charEnd), seg.text, "Segment slice strictly matches original doc slice");
    }
  }

  reportPass("TEXT_PARTITIONING", "8. Highlighted text partition preserves exact document identity, resolves overlaps, and excludes unanchored findings");

  // ==========================================================================
  // SECTION 5: End-to-End Pipeline & Database Integration ('veriwrite_test')
  // ==========================================================================
  console.log("--- Section 5: Database Integration against 'veriwrite_test' ---");

  const testDbUri = process.env.MONGODB_TEST_URI;
  if (!testDbUri) {
    throw new Error("MONGODB_TEST_URI is required to run database integration test.");
  }

  await mongoose.connect(testDbUri, { dbName: TARGET_TEST_DB, serverSelectionTimeoutMS: 20000 });
  const activeDb = mongoose.connection.name || mongoose.connection.db?.databaseName;
  assert.notEqual(activeDb, PRODUCTION_DB, "FATAL: Must never connect to production DB 'veriwrite'!");
  assert.equal(activeDb, TARGET_TEST_DB, `Must connect to '${TARGET_TEST_DB}'`);
  reportPass("SAFETY", `Connected strictly to isolated test database: ${activeDb}`);

  const runId = crypto.randomUUID().slice(0, 8);
  const studentEmail = `__test_evd_student_${runId}@veriwrite.edu`;
  const otherStudentEmail = `__test_evd_otherstudent_${runId}@veriwrite.edu`;
  const teacherEmail = `__test_evd_teacher_${runId}@veriwrite.edu`;
  const otherTeacherEmail = `__test_evd_otherteacher_${runId}@veriwrite.edu`;

  let studentUser = null;
  let otherStudentUser = null;
  let teacherUser = null;
  let otherTeacherUser = null;
  let testAssignment = null;

  try {
    // Create test student and teachers in the same institute
    studentUser = await User.create({
      name: "Evidence Test Student",
      email: studentEmail,
      password: "TestPassword123!",
      role: "STUDENT",
      institution: "Harvard University",
      institutionNormalized: "harvard university",
      isEmailVerified: true,
    });

    otherStudentUser = await User.create({
      name: "Evidence Other Student",
      email: otherStudentEmail,
      password: "TestPassword123!",
      role: "STUDENT",
      institution: "Harvard University",
      institutionNormalized: "harvard university",
      isEmailVerified: true,
    });

    teacherUser = await User.create({
      name: "Evidence Assigned Teacher",
      email: teacherEmail,
      password: "TestPassword123!",
      role: "TEACHER",
      institution: "Harvard University",
      institutionNormalized: "harvard university",
      isEmailVerified: true,
    });

    otherTeacherUser = await User.create({
      name: "Evidence Other Teacher (Same Institute)",
      email: otherTeacherEmail,
      password: "TestPassword123!",
      role: "TEACHER",
      institution: "Harvard University",
      institutionNormalized: "harvard university",
      isEmailVerified: true,
    });

    const diffTeacherUser = await User.create({
      name: "Evidence Diff Institute Teacher",
      email: `__test_evd_diffteacher_${runId}@veriwrite.edu`,
      password: "TestPassword123!",
      role: "TEACHER",
      institution: "MIT",
      institutionNormalized: "mit",
      isEmailVerified: true,
    });

    // Run live Feature 1 analysis pipeline on sample text
    const liveAnalysis = runAnalysisPipeline(sampleDocument, 0);
    assert.ok(liveAnalysis.indicators.length > 0, "Feature 1 pipeline must produce indicators");

    // Verify deterministic findingId across pipeline runs
    const liveAnalysisRun2 = runAnalysisPipeline(sampleDocument, 0);
    const run1FindingIds = liveAnalysis.indicators.flatMap((ind) =>
      (ind.evidence || []).map((e) => e.findingId)
    );
    const run2FindingIds = liveAnalysisRun2.indicators.flatMap((ind) =>
      (ind.evidence || []).map((e) => e.findingId)
    );
    assert.deepEqual(run1FindingIds, run2FindingIds, "findingIds must be deterministic and identical across repeated runs");
    reportPass("DETERMINISM", "7. Analysis pipeline generates deterministic findingIds across repeated runs");

    // Create assignment without assigned teacher initially (unassigned)
    testAssignment = new Assignment({
      student: studentUser._id,
      teacher: null,
      title: `__TEST_EVD_ Assignment ${runId}`,
      course: "ENG101",
      institution: "Harvard University",
      institutionNormalized: "harvard university",
      originalFileName: "sample_essay.txt",
      storageKey: `test_evd_${runId}.txt`,
      storagePath: "storage/assignments/test_evd.txt",
      mimeType: "text/plain",
      fileExtension: ".txt",
      fileCategory: "TXT",
      fileSize: Buffer.byteLength(sampleDocument),
      extractedText: sampleDocument,
      extractionStatus: "Completed",
      wordCount: sampleDocument.split(/\s+/).length,
      analysisStatus: "Completed",
      summaryNote: "Analysis complete.",
    });

    // Validate and attach analysis result
    attachValidatedAnalysisResult(testAssignment, liveAnalysis);
    await testAssignment.save();

    // Verify saved subdocuments have findingId
    const reloaded = await Assignment.findById(testAssignment._id).select("+extractedText");
    const indicatorWithEvidence = reloaded.analysisResult.indicators.find(
      (ind) => Array.isArray(ind.evidence) && ind.evidence.length > 0
    );
    assert.ok(indicatorWithEvidence, "At least one indicator must have evidence");
    const evItem = indicatorWithEvidence.evidence[0];
    assert.ok(evItem.findingId, "Saved evidence item must possess findingId");
    assert.ok(evItem.findingId.startsWith("FND-"), "findingId must start with FND-");
    reportPass("PERSISTENCE", "8. Analysis pipeline generates and persists findingId on evidence subdocuments");

    // Test GET /api/assignments/:id/evidence controller execution as Student (Owner) -> 200
    const studentReq = {
      params: { id: testAssignment._id.toString() },
      user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
    };
    const studentRes = createMockRes();
    await getAssignmentEvidence(studentReq, studentRes);

    assert.equal(studentRes.statusCode, 200);
    assert.equal(studentRes.body.success, true);
    assert.ok(studentRes.body.evidenceMap);
    assert.ok(studentRes.body.evidenceMap.totalFindings > 0);

    // Verify exact slice invariant: extractedText.slice(charStart, charEnd) === snippet
    const anchored = studentRes.body.evidenceMap.findings.filter((f) => f.isAnchored);
    assert.ok(anchored.length > 0, "Must have at least one anchored finding");
    for (const f of anchored) {
      const slice = sampleDocument.slice(f.charStart, f.charEnd);
      assert.equal(slice, f.snippet, `Finding ${f.findingId} snippet must match slice exactly`);
      assert.equal(f.isExactMatch, true, `Finding ${f.findingId} isExactMatch must be true`);
    }
    reportPass("EXACT_MAPPING", "9. All anchored findings satisfy exact slice invariant extractedText.slice(charStart, charEnd) === snippet");

    // Test GET as Non-Owner Student -> 403 Forbidden
    const otherStudentReq = {
      params: { id: testAssignment._id.toString() },
      user: { id: otherStudentUser._id, role: "STUDENT", institution: "Harvard University" },
    };
    const otherStudentRes = createMockRes();
    await getAssignmentEvidence(otherStudentReq, otherStudentRes);
    assert.equal(otherStudentRes.statusCode, 403, "Non-owner student must be forbidden");
    reportPass("AUTHORIZATION", "10. Non-owner student access strictly denied with HTTP 403");

    // Test GET as Teacher before assignment ownership is established -> 403 Forbidden
    // Even though teacher belongs to same institute "Harvard University"!
    const unassignedTeacherReq = {
      params: { id: testAssignment._id.toString() },
      user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
    };
    const unassignedTeacherRes = createMockRes();
    await getAssignmentEvidence(unassignedTeacherReq, unassignedTeacherRes);
    assert.equal(unassignedTeacherRes.statusCode, 403, "Unassigned teacher must be forbidden even with matching institute");
    reportPass("AUTHORIZATION", "11. Unassigned teacher denied with HTTP 403 even within same institution");

    // Test: reviewer teacher without assignment.teacher ownership MUST BE DENIED with HTTP 403
    // (Verifies teacherReview.reviewedBy is REMOVED as an alternative ownership permission)
    testAssignment.teacherReview = {
      reviewedBy: teacherUser._id,
      reviewedAt: new Date(),
      verdict: "Pending",
      feedbackNotes: "Review in progress",
      isSharedWithStudent: false,
    };
    await testAssignment.save();

    const reviewerOnlyRes = createMockRes();
    await getAssignmentEvidence(unassignedTeacherReq, reviewerOnlyRes);
    assert.equal(reviewerOnlyRes.statusCode, 403, "Reviewer teacher without assignment.teacher must be denied with HTTP 403");
    reportPass("AUTHORIZATION", "12. teacherReview.reviewedBy rejected as alternative permission (only assignment.teacher === req.user.id authorizes)");

    // Now establish verified teacher ownership
    testAssignment.teacher = teacherUser._id;
    await testAssignment.save();

    // Test GET as Verified Owner Teacher -> 200 Success
    const ownerTeacherReq = {
      params: { id: testAssignment._id.toString() },
      user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
    };
    const ownerTeacherRes = createMockRes();
    await getAssignmentEvidence(ownerTeacherReq, ownerTeacherRes);
    assert.equal(ownerTeacherRes.statusCode, 200, "Verified owner teacher must be granted access");
    assert.equal(ownerTeacherRes.body.success, true);
    assert.ok(ownerTeacherRes.body.evidenceMap.totalFindings > 0);
    reportPass("AUTHORIZATION", "13. Verified owner teacher successfully retrieves evidence map with HTTP 200");

    // Test GET as Other Teacher from the SAME institute -> 403 Forbidden
    const otherTeacherReq = {
      params: { id: testAssignment._id.toString() },
      user: { id: otherTeacherUser._id, role: "TEACHER", institution: "Harvard University" },
    };
    const otherTeacherRes = createMockRes();
    await getAssignmentEvidence(otherTeacherReq, otherTeacherRes);
    assert.equal(otherTeacherRes.statusCode, 403, "Other teacher from same institute must be forbidden");
    reportPass("SECURITY_AUDIT", "14. Other teacher from same institution strictly denied with HTTP 403 (no institute bypass)");

    // Test GET as Teacher from DIFFERENT Institute -> 403 Forbidden
    const diffTeacherReq = {
      params: { id: testAssignment._id.toString() },
      user: { id: new mongoose.Types.ObjectId(), role: "TEACHER", institution: "Different University" },
    };
    const diffTeacherRes = createMockRes();
    await getAssignmentEvidence(diffTeacherReq, diffTeacherRes);
    assert.equal(diffTeacherRes.statusCode, 403, "Teacher from different institute must be forbidden");
    reportPass("SECURITY_AUDIT", "15. Cross-institution teacher access strictly blocked with HTTP 403");

    // ========================================================================
    // SECTION 6: Audit Other Assignment Endpoints for Teacher Access Leaks
    // ========================================================================
    console.log("--- Section 6: Audit Other Assignment Endpoints ---");

    // 1. GET /api/assignments/my must deny teachers with HTTP 403
    const getMyTeacherReq = {
      user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
    };
    const getMyTeacherRes = createMockRes();
    await getMyAssignments(getMyTeacherReq, getMyTeacherRes);
    assert.equal(getMyTeacherRes.statusCode, 403, "getMyAssignments must reject TEACHER role with 403");
    reportPass("SECURITY_AUDIT", "16. GET /api/assignments/my strictly rejects teacher access with HTTP 403");

    // 2. POST /api/assignments/:id/analyze must deny teachers with HTTP 403
    const analyzeTeacherReq = {
      params: { id: testAssignment._id.toString() },
      user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
      body: {},
    };
    const analyzeTeacherRes = createMockRes();
    await analyzeAssignment(analyzeTeacherReq, analyzeTeacherRes);
    assert.equal(analyzeTeacherRes.statusCode, 403, "analyzeAssignment must reject TEACHER role with 403");
    reportPass("SECURITY_AUDIT", "17. POST /api/assignments/:id/analyze strictly rejects teacher access with HTTP 403");

    // 3. POST /api/assignments/upload must deny teachers with HTTP 403
    const uploadTeacherReq = {
      user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
      verifiedUpload: { internalFilePath: "storage/test_tmp.txt" },
    };
    const uploadTeacherRes = createMockRes();
    await uploadAssignment(uploadTeacherReq, uploadTeacherRes);
    assert.equal(uploadTeacherRes.statusCode, 403, "uploadAssignment must reject TEACHER role with 403");
    reportPass("SECURITY_AUDIT", "18. POST /api/assignments/upload strictly rejects teacher access with HTTP 403");

    // 4. Verify existing/created assignments with null teacher field are safe
    const freshCreatedAssignment = await Assignment.create({
      student: studentUser._id,
      title: `__TEST_FRESH_ Assignment ${runId}`,
      course: "HIST201",
      institution: "Harvard University",
      institutionNormalized: "harvard university",
      originalFileName: "fresh_essay.txt",
      storageKey: `test_fresh_${runId}.txt`,
      storagePath: "storage/assignments/test_fresh.txt",
      mimeType: "text/plain",
      fileExtension: ".txt",
      fileCategory: "TXT",
      fileSize: 100,
      extractedText: "Some text",
      extractionStatus: "Completed",
      analysisStatus: "Completed",
      analysisResult: liveAnalysis,
    });
    assert.equal(freshCreatedAssignment.teacher, null, "Created assignment teacher field must default to null");

    // Verify null teacher assignment denies any teacher access to evidence
    const nullTeacherReq = {
      params: { id: freshCreatedAssignment._id.toString() },
      user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
    };
    const nullTeacherRes = createMockRes();
    await getAssignmentEvidence(nullTeacherReq, nullTeacherRes);
    assert.equal(nullTeacherRes.statusCode, 403, "Assignment with teacher === null must strictly deny teacher evidence access");
    reportPass("SECURITY_AUDIT", "19. Assignments with null teacher safely deny all teacher evidence requests with HTTP 403");

    await Assignment.deleteOne({ _id: freshCreatedAssignment._id });

    // ========================================================================
    // SECTION 7: Student Teacher Selection & Directory Verification
    // ========================================================================
    console.log("--- Section 7: Student Teacher Selection & Directory Verification ---");

    // 1. Student sees only registered teachers from their own institute
    const getTeachersReq = {
      user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
    };
    const getTeachersRes = createMockRes();
    await getInstituteTeachers(getTeachersReq, getTeachersRes);

    assert.equal(getTeachersRes.statusCode, 200);
    assert.equal(getTeachersRes.body.success, true);
    assert.ok(Array.isArray(getTeachersRes.body.teachers));
    const teacherIds = getTeachersRes.body.teachers.map((t) => t.id);
    assert.ok(teacherIds.includes(teacherUser._id.toString()), "Must include same-institute teacherUser");
    assert.ok(teacherIds.includes(otherTeacherUser._id.toString()), "Must include same-institute otherTeacherUser");
    assert.ok(getTeachersRes.body.teachers.every((t) => t.institution.toLowerCase() === "harvard university"));
    reportPass("TEACHER_DIRECTORY", "20. Student sees only registered teachers from their own institute");

    // 2. Teachers from other institutes are excluded
    assert.equal(teacherIds.includes(diffTeacherUser._id.toString()), false, "Cross-institute teacher must be excluded");
    // Ensure sensitive fields (passwords, tokens) are omitted
    for (const t of getTeachersRes.body.teachers) {
      assert.equal(t.password, undefined, "Password must not be exposed");
      assert.equal(t.resetPasswordToken, undefined, "Token must not be exposed");
    }
    reportPass("TEACHER_DIRECTORY", "21. Teachers from other institutes are excluded and account fields are sanitized");

    // 3. Non-student users cannot access the teacher directory endpoint
    const teacherDirReq = {
      user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
    };
    const teacherDirRes = createMockRes();
    await getInstituteTeachers(teacherDirReq, teacherDirRes);
    assert.equal(teacherDirRes.statusCode, 403, "Teacher accessing teacher directory must receive 403 Forbidden");
    reportPass("AUTHORIZATION", "22. Non-student callers strictly blocked from teacher directory with HTTP 403");

    // 4. Missing teacher ID on upload is rejected
    const missingTeacherReq = {
      user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
      verifiedUpload: { internalFilePath: "storage/assignments/fake.txt" },
      body: { title: "Title", course: "ENG101" },
    };
    const missingTeacherRes = createMockRes();
    await uploadAssignment(missingTeacherReq, missingTeacherRes);
    assert.equal(missingTeacherRes.statusCode, 400, "Missing teacher ID must be rejected with 400");
    reportPass("VALIDATION", "23. Upload rejected with HTTP 400 when teacher ID is missing");

    // 5. Invalid or nonexistent teacher ID is rejected
    const invalidTeacherReq = {
      user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
      verifiedUpload: { internalFilePath: "storage/assignments/fake.txt" },
      body: { title: "Title", course: "ENG101", teacherId: "not-a-valid-id" },
    };
    const invalidTeacherRes = createMockRes();
    await uploadAssignment(invalidTeacherReq, invalidTeacherRes);
    assert.equal(invalidTeacherRes.statusCode, 400, "Malformed teacher ID must be rejected with 400");

    const nonExistentId = new mongoose.Types.ObjectId().toString();
    const nonExistentTeacherReq = {
      user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
      verifiedUpload: { internalFilePath: "storage/assignments/fake.txt" },
      body: { title: "Title", course: "ENG101", teacherId: nonExistentId },
    };
    const nonExistentTeacherRes = createMockRes();
    await uploadAssignment(nonExistentTeacherReq, nonExistentTeacherRes);
    assert.equal(nonExistentTeacherRes.statusCode, 400, "Nonexistent teacher ID must be rejected with 400");
    reportPass("VALIDATION", "24. Malformed and nonexistent teacher IDs rejected with HTTP 400");

    // 6. A student account cannot be selected as a teacher
    const studentAsTeacherReq = {
      user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
      verifiedUpload: { internalFilePath: "storage/assignments/fake.txt" },
      body: { title: "Title", course: "ENG101", teacherId: otherStudentUser._id.toString() },
    };
    const studentAsTeacherRes = createMockRes();
    await uploadAssignment(studentAsTeacherReq, studentAsTeacherRes);
    assert.equal(studentAsTeacherRes.statusCode, 400, "Student selected as teacher must be rejected with 400");
    reportPass("VALIDATION", "25. Student account cannot be selected as teacher (rejected with HTTP 400)");

    // 7. A teacher from another institute is rejected
    const crossInstTeacherReq = {
      user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
      verifiedUpload: { internalFilePath: "storage/assignments/fake.txt" },
      body: { title: "Title", course: "ENG101", teacherId: diffTeacherUser._id.toString() },
    };
    const crossInstTeacherRes = createMockRes();
    await uploadAssignment(crossInstTeacherReq, crossInstTeacherRes);
    assert.equal(crossInstTeacherRes.statusCode, 400, "Cross-institute teacher must be rejected with 400");
    reportPass("VALIDATION", "26. Cross-institute teacher selection strictly rejected with HTTP 400");

    // 8. Valid same-institute teacher selection succeeds
    const testUploadFileName = `test_upload_fixture_${runId}.txt`;
    const testUploadFilePath = path.join(ASSIGNMENTS_STORAGE_DIR, testUploadFileName);
    fs.writeFileSync(testUploadFilePath, sampleDocument, "utf-8");

    let uploadedAssignmentId = null;
    try {
      const validUploadReq = {
        user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
        verifiedUpload: {
          internalFilePath: testUploadFilePath,
          originalFileName: "my_essay.txt",
          storageKey: `key_${runId}.txt`,
          mimeType: "text/plain",
          fileExtension: ".txt",
          fileCategory: "TXT",
          fileSize: Buffer.byteLength(sampleDocument),
        },
        body: {
          title: "My Verified Term Paper",
          course: "CS4820",
          notes: "Final submission",
          teacherId: teacherUser._id.toString(),
        },
      };
      const validUploadRes = createMockRes();
      await uploadAssignment(validUploadReq, validUploadRes);

      assert.equal(validUploadRes.statusCode, 201, "Valid upload must return HTTP 201");
      assert.equal(validUploadRes.body.success, true);
      assert.equal(validUploadRes.body.teacher, teacherUser._id.toString(), "Response must reflect assigned teacher");
      uploadedAssignmentId = validUploadRes.body.id;
      reportPass("UPLOAD", "27. Valid same-institute teacher selection succeeds with HTTP 201");

      // 9. The selected teacher ID is correctly saved in Assignment.teacher
      const persistedDoc = await Assignment.findById(uploadedAssignmentId).select("+extractedText");
      assert.ok(persistedDoc, "Assignment must be persisted in database");
      assert.equal(persistedDoc.teacher.toString(), teacherUser._id.toString(), "persistedDoc.teacher must match selected teacher ID");
      reportPass("PERSISTENCE", "28. Selected teacher ID correctly persisted in Assignment.teacher");

      // 10. Only the selected teacher can access assignment evidence. Another teacher from same institute receives 403.
      attachValidatedAnalysisResult(persistedDoc, liveAnalysis);
      persistedDoc.analysisStatus = "Completed";
      await persistedDoc.save();

      // Selected teacher accesses evidence -> 200 OK
      const assignedTeacherEvidenceReq = {
        params: { id: uploadedAssignmentId.toString() },
        user: { id: teacherUser._id, role: "TEACHER", institution: "Harvard University" },
      };
      const assignedTeacherEvidenceRes = createMockRes();
      await getAssignmentEvidence(assignedTeacherEvidenceReq, assignedTeacherEvidenceRes);
      assert.equal(assignedTeacherEvidenceRes.statusCode, 200, "Assigned teacher must access evidence with HTTP 200");
      assert.ok(assignedTeacherEvidenceRes.body.evidenceMap.totalFindings > 0);
      assert.equal(
        assignedTeacherEvidenceRes.body.extractedText,
        sampleDocument,
        "Assigned teacher receives authentic extractedText"
      );

      // Other teacher in same institute accesses evidence -> 403 Forbidden
      const unassignedTeacherEvidenceReq = {
        params: { id: uploadedAssignmentId.toString() },
        user: { id: otherTeacherUser._id, role: "TEACHER", institution: "Harvard University" },
      };
      const unassignedTeacherEvidenceRes = createMockRes();
      await getAssignmentEvidence(unassignedTeacherEvidenceReq, unassignedTeacherEvidenceRes);
      assert.equal(unassignedTeacherEvidenceRes.statusCode, 403, "Unassigned same-institute teacher must receive 403 Forbidden");

      // Cross-institute teacher accesses evidence -> 403 Forbidden
      const crossInstTeacherEvidenceReq = {
        params: { id: uploadedAssignmentId.toString() },
        user: { id: diffTeacherUser._id, role: "TEACHER", institution: "MIT" },
      };
      const crossInstTeacherEvidenceRes = createMockRes();
      await getAssignmentEvidence(crossInstTeacherEvidenceReq, crossInstTeacherEvidenceRes);
      assert.equal(crossInstTeacherEvidenceRes.statusCode, 403, "Cross-institute teacher must receive 403 Forbidden");

      // Student owner accesses evidence -> 200 OK
      const studentEvidenceReq = {
        params: { id: uploadedAssignmentId.toString() },
        user: { id: studentUser._id, role: "STUDENT", institution: "Harvard University" },
      };
      const studentEvidenceRes = createMockRes();
      await getAssignmentEvidence(studentEvidenceReq, studentEvidenceRes);
      assert.equal(studentEvidenceRes.statusCode, 200, "Student owner must access evidence with HTTP 200");
      assert.ok(
        typeof studentEvidenceRes.body.extractedText === "string" &&
          studentEvidenceRes.body.extractedText.length > 0,
        "Student owner receives original extractedText in response"
      );
      assert.equal(
        studentEvidenceRes.body.extractedText,
        sampleDocument,
        "Delivered extractedText matches original uploaded content identically"
      );
      assert.ok(
        Array.isArray(studentEvidenceRes.body.evidenceMap.paragraphSegments),
        "evidenceMap contains paragraphSegments"
      );
      if (studentEvidenceRes.body.evidenceMap.findings.length > 0) {
        const firstFnd = studentEvidenceRes.body.evidenceMap.findings[0];
        assert.ok(
          firstFnd.explanationDetails &&
            firstFnd.explanationDetails.studentFriendlyMeaning,
          "Finding contains pedagogical explanationDetails"
        );
      }

      // Unauthenticated request -> 401
      const unauthEvidenceReq = {
        params: { id: uploadedAssignmentId.toString() },
        user: null,
      };
      const unauthEvidenceRes = createMockRes();
      await getAssignmentEvidence(unauthEvidenceReq, unauthEvidenceRes);
      assert.equal(unauthEvidenceRes.statusCode, 401, "Unauthenticated request receives HTTP 401");

      reportPass("AUTHORIZATION", "29. Only assigned teacher and student owner access evidence; other teachers receive HTTP 403; unauth receives HTTP 401");
      reportPass("DELIVERY", "30. Authentic extractedText and pedagogical explanations safely delivered to authorized roles");
    } finally {
      if (uploadedAssignmentId) {
        await Assignment.deleteOne({ _id: uploadedAssignmentId });
      }
      try {
        fs.unlinkSync(testUploadFilePath);
      } catch {}
    }

  } finally {
    // Clean up test fixtures created by this run
    if (testAssignment) {
      await Assignment.deleteOne({ _id: testAssignment._id });
    }
    await User.deleteMany({ email: new RegExp(`__test_evd_.*${runId}`) });
    await mongoose.disconnect();
  }

  console.log("\n===============================================================================");
  console.log(`   VERIWRITE STEP 2 COMPLETE VERIFICATION: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("===============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
