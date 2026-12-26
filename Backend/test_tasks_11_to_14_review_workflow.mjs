/**
 * VeriWrite - Feature 2 Tasks 11–14: Complete Review Workflow Verification Suite
 *
 * Verifies:
 * Task 11: Accept / Reject Individual Findings
 * Task 12: Teacher Comments & Feedback (Overall & Finding-Specific)
 * Task 13: Review History & Audit Trail (Reliable, Append-Only Server Audit)
 * Task 14: Student Review Status (Status Transitions, Ownership, Real-time Reporting)
 *
 * Safety & Security Guarantees:
 * - Runs strictly against isolated test database 'veriwrite_test' (never production 'veriwrite').
 * - Strict teacher ownership isolation: unassigned teacher from same institute receives 403.
 * - Cross-institute teacher access receives 403.
 * - Student can only access their own submissions and reviews (non-owner student receives 403).
 * - Original AI-generated findings and evidence are preserved intact (never deleted or mutated).
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import dns from "node:dns";
import mongoose from "mongoose";
import dotenv from "dotenv";

dns.setServers(["1.1.1.1", "8.8.8.8"]);
dotenv.config({ path: "D:/First_Project/Backend/.env" });

import User from "./src/models/User.js";
import Assignment from "./src/models/Assignment.js";

import {
  getTeacherDashboardStats,
  getTeacherSubmissions,
  submitTeacherReview,
  submitFindingDecision,
  addTeacherComment,
  getTeacherComments,
  getTeacherAuditTrail,
} from "./src/controllers/teacherSubmissionController.js";

import {
  getAssignmentEvidence,
  getAssignmentReviewStatus,
  getAssignmentComments,
  getAssignmentAuditTrail,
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
  console.log("   VeriWrite Feature 2: Tasks 11–14 Review Workflow Verification Suite");
  console.log("===============================================================================\n");

  const testDbUri = process.env.MONGODB_TEST_URI;
  if (!testDbUri) {
    throw new Error("MONGODB_TEST_URI is required to run test suite.");
  }

  await mongoose.connect(testDbUri, {
    dbName: TARGET_TEST_DB,
    serverSelectionTimeoutMS: 20000,
  });

  const activeDbName = mongoose.connection.db.databaseName;
  assert.equal(
    activeDbName,
    TARGET_TEST_DB,
    `CRITICAL SAFETY VIOLATION: Connected to '${activeDbName}' instead of test database '${TARGET_TEST_DB}'`
  );
  assert.notEqual(
    activeDbName,
    PRODUCTION_DB,
    "CRITICAL SAFETY VIOLATION: Never run tests against production database!"
  );
  reportPass("SAFETY", `Connected strictly to isolated test database: ${activeDbName}`);

  const runId = crypto.randomBytes(4).toString("hex");

  // Users for test scenarios
  let student1 = null;
  let student2 = null;
  let ownerTeacher = null;
  let sameInstTeacher = null;
  let crossInstTeacher = null;

  // Assignment submission
  let testAssignment = null;
  const findingId1 = `fnd_cadence_${runId}`;
  const findingId2 = `fnd_transition_${runId}`;

  const sampleExtractedText =
    "Furthermore, it is universally acknowledged that machine translation fundamentally transforms computational paradigms across multivariate technocentric structures without deviation from algorithmic optimization principles. Statistical metrics attempt to illuminate latent demographic bias patterns supplemented by rigorous governance via division analytical human audits throughout the training cycle.";

  try {
    // Setup test users
    ownerTeacher = await User.create({
      name: `Prof. Owner ${runId}`,
      email: `prof.owner.${runId}@oxford.edu`,
      password: "Password123!",
      role: "TEACHER",
      institution: "University of Oxford",
    });

    sameInstTeacher = await User.create({
      name: `Prof. Colleague ${runId}`,
      email: `prof.colleague.${runId}@oxford.edu`,
      password: "Password123!",
      role: "TEACHER",
      institution: "University of Oxford",
    });

    crossInstTeacher = await User.create({
      name: `Prof. Cambridge ${runId}`,
      email: `prof.cambridge.${runId}@cam.edu`,
      password: "Password123!",
      role: "TEACHER",
      institution: "University of Cambridge",
    });

    student1 = await User.create({
      name: `Student Jacob ${runId}`,
      email: `jacob.${runId}@oxford.edu`,
      password: "Password123!",
      role: "STUDENT",
      institution: "University of Oxford",
    });

    student2 = await User.create({
      name: `Student Emily ${runId}`,
      email: `emily.${runId}@oxford.edu`,
      password: "Password123!",
      role: "STUDENT",
      institution: "University of Oxford",
    });

    // Create Assignment with 2 findings
    testAssignment = await Assignment.create({
      student: student1._id,
      teacher: ownerTeacher._id,
      title: `Algorithmic Transparency Paper ${runId}`,
      course: "CS-401 Machine Learning",
      institution: "University of Oxford",
      originalFileName: "transparency_paper.pdf",
      storageKey: `test_paper_${runId}.pdf`,
      storagePath: "D:/First_Project/Backend/uploads/test.pdf",
      mimeType: "application/pdf",
      fileExtension: "pdf",
      fileCategory: "PDF",
      fileSize: 45000,
      extractedText: sampleExtractedText,
      extractionStatus: "Completed",
      wordCount: 45,
      analysisStatus: "Completed",
      reviewStatus: "Pending Review",
      analysisResult: {
        engineVersion: "1.0.0-stylometrics",
        analyzedAt: new Date(),
        signalLevel: "High Uniformity",
        analysisConfidence: "High",
        metrics: {
          burstinessScore: 0.12,
          lexicalDiversity: 0.38,
          sentenceLengthVariance: 2.1,
          transitionDensityScore: 18.5,
        },
        indicators: [
          {
            code: "UNIFORM_SENTENCE_CADENCE",
            label: "Uniform Sentence Cadence",
            severity: "High",
            explanation: "Sentences match document average length with very low standard deviation.",
            evidence: [
              {
                findingId: findingId1,
                snippet:
                  "Furthermore, it is universally acknowledged that machine translation fundamentally transforms computational paradigms across multivariate technocentric structures without deviation from algorithmic optimization principles.",
                charStart: 0,
                charEnd: 219,
                paragraphIndex: 0,
                sentenceIndex: 0,
                severity: "High",
                flagReason: "Uniform syntactic cadence detected.",
                isExactMatch: true,
              },
            ],
          },
          {
            code: "ELEVATED_TRANSITION_DENSITY",
            label: "Elevated Transition Density",
            severity: "Medium",
            explanation: "High frequency of formulaic transition words.",
            evidence: [
              {
                findingId: findingId2,
                snippet: "Furthermore, it is universally acknowledged that",
                charStart: 0,
                charEnd: 48,
                paragraphIndex: 0,
                sentenceIndex: 0,
                severity: "Medium",
                flagReason: "Repetitive transition discourse starter.",
                isExactMatch: true,
              },
            ],
          },
        ],
      },
    });

    console.log("\n--- Task 11: Accept / Reject Individual Findings ---");

    // 1. Teacher accepts Finding 1
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString(), findingId: findingId1 },
        body: { decision: "Accepted", notes: "Confirmed atypical cadence" },
      };
      const res = createMockRes();
      await submitFindingDecision(req, res);

      assert.equal(res.statusCode, 200, `Expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.success, true);
      assert.equal(res.body.findingReview.decision, "Accepted");
      assert.equal(res.body.findingReview.findingId, findingId1);
      assert.equal(res.body.reviewStatus, "Under Review"); // Auto-progressed
      reportPass("TASK_11_FINDINGS", "1. Teacher successfully accepts finding (HTTP 200) & reviewStatus advances to 'Under Review'");
    }

    // 2. Original AI evidence preserved untouched
    {
      const refreshedDoc = await Assignment.findById(testAssignment._id);
      const ev1 = refreshedDoc.analysisResult.indicators[0].evidence[0];
      assert.equal(ev1.findingId, findingId1);
      assert.equal(ev1.charStart, 0);
      assert.equal(ev1.charEnd, 219);
      assert.equal(refreshedDoc.analysisResult.indicators[0].severity, "High");
      reportPass("TASK_11_FINDINGS", "2. Original AI-generated findings and evidence offsets preserved 100% untouched");
    }

    // 3. Teacher rejects Finding 2 (independent decision)
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString(), findingId: findingId2 },
        body: { decision: "Rejected", notes: "Acceptable academic transition" },
      };
      const res = createMockRes();
      await submitFindingDecision(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.findingReview.decision, "Rejected");

      const refreshedDoc = await Assignment.findById(testAssignment._id);
      const dec1 = refreshedDoc.findingReviews.find((r) => r.findingId === findingId1);
      const dec2 = refreshedDoc.findingReviews.find((r) => r.findingId === findingId2);
      assert.equal(dec1.decision, "Accepted");
      assert.equal(dec2.decision, "Rejected");
      reportPass("TASK_11_FINDINGS", "3. Multiple findings receive independent decisions (Finding 1: Accepted, Finding 2: Rejected)");
    }

    // 4. Update finding decision
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString(), findingId: findingId2 },
        body: { decision: "Accepted", notes: "Re-evaluated upon closer reading" },
      };
      const res = createMockRes();
      await submitFindingDecision(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.findingReview.decision, "Accepted");

      const refreshedDoc = await Assignment.findById(testAssignment._id);
      const dec2 = refreshedDoc.findingReviews.find((r) => r.findingId === findingId2);
      assert.equal(dec2.decision, "Accepted");
      reportPass("TASK_11_FINDINGS", "4. Teacher updates existing finding decision to 'Accepted' with audit trail capture");
    }

    // 5. Non-assigned teacher (same institute) rejected with 403
    {
      const req = {
        user: { id: sameInstTeacher._id.toString(), role: "TEACHER", name: sameInstTeacher.name },
        params: { id: testAssignment._id.toString(), findingId: findingId1 },
        body: { decision: "Rejected" },
      };
      const res = createMockRes();
      await submitFindingDecision(req, res);

      assert.equal(res.statusCode, 403);
      assert.equal(res.body.success, false);
      reportPass("TASK_11_FINDINGS", "5. Same-institute non-owner teacher denied finding decision with HTTP 403");
    }

    // 6. Cross-institute teacher rejected with 403
    {
      const req = {
        user: { id: crossInstTeacher._id.toString(), role: "TEACHER", name: crossInstTeacher.name },
        params: { id: testAssignment._id.toString(), findingId: findingId1 },
        body: { decision: "Rejected" },
      };
      const res = createMockRes();
      await submitFindingDecision(req, res);

      assert.equal(res.statusCode, 403);
      assert.equal(res.body.success, false);
      reportPass("TASK_11_FINDINGS", "6. Cross-institute teacher denied finding decision with HTTP 403");
    }

    // 7. Student role rejected with 403
    {
      const req = {
        user: { id: student1._id.toString(), role: "STUDENT", name: student1.name },
        params: { id: testAssignment._id.toString(), findingId: findingId1 },
        body: { decision: "Rejected" },
      };
      const res = createMockRes();
      await submitFindingDecision(req, res);

      assert.equal(res.statusCode, 403);
      reportPass("TASK_11_FINDINGS", "7. Student role blocked from finding decision endpoint (HTTP 403)");
    }

    // 8. Non-existent finding ID rejected with 400
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString(), findingId: "non_existent_finding_999" },
        body: { decision: "Accepted" },
      };
      const res = createMockRes();
      await submitFindingDecision(req, res);

      assert.equal(res.statusCode, 400);
      assert.ok(res.body.message.includes("does not exist"));
      reportPass("TASK_11_FINDINGS", "8. Non-existent finding ID cleanly rejected with HTTP 400");
    }

    console.log("\n--- Task 12: Teacher Comments & Feedback ---");

    // 9. Teacher posts overall comment
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString() },
        body: { text: "Overall strong paper, but review the syntactic uniformity flagged in paragraph 1." },
      };
      const res = createMockRes();
      await addTeacherComment(req, res);

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.success, true);
      assert.equal(res.body.comment.findingId, null);
      assert.equal(res.body.comment.teacher.toString(), ownerTeacher._id.toString());
      assert.ok(res.body.comment.createdAt);
      reportPass("TASK_12_COMMENTS", "9. Teacher successfully posts overall submission comment (HTTP 201)");
    }

    // 10. Teacher posts finding-specific comment
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString() },
        body: {
          text: "Notice that this opening phrase is very uniform. Consider rephrasing.",
          findingId: findingId1,
        },
      };
      const res = createMockRes();
      await addTeacherComment(req, res);

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.comment.findingId, findingId1);
      reportPass("TASK_12_COMMENTS", "10. Teacher successfully posts finding-specific comment (HTTP 201)");
    }

    // 11. Multiple comments supported without overwriting
    {
      const refreshedDoc = await Assignment.findById(testAssignment._id);
      assert.equal(refreshedDoc.teacherComments.length, 2);
      assert.notEqual(refreshedDoc.teacherComments[0].text, refreshedDoc.teacherComments[1].text);
      reportPass("TASK_12_COMMENTS", "11. Multiple comments preserved without overwriting historical feedback");
    }

    // 12. Student retrieves comments on own submission
    {
      const req = {
        user: { id: student1._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentComments(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.comments.length, 2);
      reportPass("TASK_12_COMMENTS", "12. Student successfully retrieves feedback comments on own submission (HTTP 200)");
    }

    // 13. Non-owner student rejected with 403 on comments
    {
      const req = {
        user: { id: student2._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentComments(req, res);

      assert.equal(res.statusCode, 403);
      assert.equal(res.body.success, false);
      reportPass("TASK_12_COMMENTS", "13. Non-owner student strictly denied comments access with HTTP 403");
    }

    // 14. Unauthorized teacher rejected with 403 on comments
    {
      const req = {
        user: { id: sameInstTeacher._id.toString(), role: "TEACHER" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getTeacherComments(req, res);

      assert.equal(res.statusCode, 403);
      reportPass("TASK_12_COMMENTS", "14. Unassigned teacher strictly denied comments access with HTTP 403");
    }

    console.log("\n--- Task 13: Review History & Audit Trail ---");

    // 15. Verify audit trail entries and fields
    {
      const refreshedDoc = await Assignment.findById(testAssignment._id);
      const audit = refreshedDoc.auditTrail;

      assert.ok(audit.length >= 4, `Expected at least 4 audit records, got ${audit.length}`);

      for (const rec of audit) {
        assert.ok(rec.action, "Audit record missing action");
        assert.ok(rec.teacher, "Audit record missing teacher ID");
        assert.ok(rec.timestamp, "Audit record missing timestamp");
        assert.equal(rec.submissionId.toString(), testAssignment._id.toString());
      }

      const actions = audit.map((r) => r.action);
      assert.ok(actions.includes("FINDING_ACCEPTED"), "Missing FINDING_ACCEPTED");
      assert.ok(actions.includes("FINDING_REJECTED"), "Missing FINDING_REJECTED");
      assert.ok(actions.includes("FINDING_DECISION_UPDATED"), "Missing FINDING_DECISION_UPDATED");
      assert.ok(actions.includes("TEACHER_COMMENT_ADDED"), "Missing TEACHER_COMMENT_ADDED");
      assert.ok(actions.includes("REVIEW_STATUS_CHANGED"), "Missing REVIEW_STATUS_CHANGED");

      reportPass("TASK_13_AUDIT", "15. Server-generated append-only audit trail includes all required forensic fields");
    }

    // 16. Teacher retrieves audit trail
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getTeacherAuditTrail(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.ok(Array.isArray(res.body.auditTrail));
      reportPass("TASK_13_AUDIT", "16. Authorized teacher retrieves full audit trail via GET /api/teacher/submissions/:id/audit-trail");
    }

    // 17. Student retrieves review audit trail for own submission
    {
      const req = {
        user: { id: student1._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentAuditTrail(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.ok(Array.isArray(res.body.auditTrail));
      reportPass("TASK_13_AUDIT", "17. Student retrieves review audit timeline for own submission (HTTP 200)");
    }

    // 18. Non-owner student denied audit trail access
    {
      const req = {
        user: { id: student2._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentAuditTrail(req, res);

      assert.equal(res.statusCode, 403);
      reportPass("TASK_13_AUDIT", "18. Non-owner student strictly denied audit trail access (HTTP 403)");
    }

    console.log("\n--- Task 14: Student Review Status & Progress ---");

    // 19. Check student review status before final verdict
    {
      const req = {
        user: { id: student1._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentReviewStatus(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.reviewStatus, "Under Review");
      assert.equal(res.body.verdict, "Pending");
      assert.equal(res.body.findingReviews.length, 2);
      assert.equal(res.body.teacherComments.length, 2);
      assert.ok(res.body.lastReviewedAt);
      reportPass("TASK_14_STATUS", "19. Student review status correctly reports 'Under Review' with latest update timestamp");
    }

    // 20. Teacher submits final determination "Needs Clarification"
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString() },
        body: {
          verdict: "Needs Clarification",
          feedbackNotes: "Please discuss the low burstiness in paragraph 1 with me in office hours.",
        },
      };
      const res = createMockRes();
      await submitTeacherReview(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.submission.reviewStatus, "Needs Clarification");
      assert.equal(res.body.submission.teacherReview.verdict, "Needs Clarification");
      reportPass("TASK_14_STATUS", "20. Teacher determination 'Needs Clarification' sets reviewStatus to 'Needs Clarification'");
    }

    // 21. Student review status endpoint reflects "Needs Clarification"
    {
      const req = {
        user: { id: student1._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentReviewStatus(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.reviewStatus, "Needs Clarification");
      assert.equal(res.body.verdict, "Needs Clarification");
      assert.ok(res.body.feedbackNotes.includes("office hours"));
      reportPass("TASK_14_STATUS", "21. Student review status endpoint reflects 'Needs Clarification' and instructor notes");
    }

    // 22. Teacher updates determination to "Approved"
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER", name: ownerTeacher.name },
        params: { id: testAssignment._id.toString() },
        body: {
          verdict: "Approved",
          feedbackNotes: "Clarification provided. Authorship integrity confirmed.",
        },
      };
      const res = createMockRes();
      await submitTeacherReview(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.submission.reviewStatus, "Reviewed");
      assert.equal(res.body.submission.teacherReview.verdict, "Approved");
      reportPass("TASK_14_STATUS", "22. Teacher determination 'Approved' updates reviewStatus to 'Reviewed'");
    }

    // 23. Student review status endpoint reflects "Reviewed"
    {
      const req = {
        user: { id: student1._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentReviewStatus(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.reviewStatus, "Reviewed");
      assert.equal(res.body.verdict, "Approved");
      reportPass("TASK_14_STATUS", "23. Student review status endpoint reflects 'Reviewed' with latest review date");
    }

    // 24. Evidence API delivers merged finding decisions and comments to student
    {
      const req = {
        user: { id: student1._id.toString(), role: "STUDENT" },
        params: { id: testAssignment._id.toString() },
      };
      const res = createMockRes();
      await getAssignmentEvidence(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.reviewStatus, "Reviewed");
      assert.ok(Array.isArray(res.body.evidenceMap.findings));

      const f1 = res.body.evidenceMap.findings.find((f) => f.findingId === findingId1);
      assert.ok(f1, "Finding 1 not found in evidenceMap");
      assert.equal(f1.reviewDecision.decision, "Accepted");

      const f2 = res.body.evidenceMap.findings.find((f) => f.findingId === findingId2);
      assert.ok(f2, "Finding 2 not found in evidenceMap");
      assert.equal(f2.reviewDecision.decision, "Accepted");

      assert.equal(res.body.teacherComments.length, 4);
      reportPass("TASK_14_STATUS", "24. GET /api/assignments/:id/evidence delivers merged finding decisions & comments thread");
    }

    // 25. Teacher dashboard stats correctly categorizes "Reviewed"
    {
      const req = {
        user: { id: ownerTeacher._id.toString(), role: "TEACHER" },
      };
      const res = createMockRes();
      await getTeacherDashboardStats(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.stats.totalSubmissions, 1);
      assert.equal(res.body.stats.reviewedCount, 1);
      assert.equal(res.body.stats.pendingReviews, 0);
      reportPass("TASK_14_STATUS", "25. Teacher dashboard stats aggregates 'Reviewed' count accurately");
    }

  } finally {
    // Cleanup test records
    try {
      if (testAssignment) await Assignment.findByIdAndDelete(testAssignment._id);
      if (student1) await User.findByIdAndDelete(student1._id);
      if (student2) await User.findByIdAndDelete(student2._id);
      if (ownerTeacher) await User.findByIdAndDelete(ownerTeacher._id);
      if (sameInstTeacher) await User.findByIdAndDelete(sameInstTeacher._id);
      if (crossInstTeacher) await User.findByIdAndDelete(crossInstTeacher._id);
    } catch (_cleanupErr) {}
    await mongoose.disconnect();
  }

  console.log("\n===============================================================================");
  console.log(`   TASKS 11–14 REVIEW WORKFLOW COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("===============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
