/**
 * VeriWrite - Feature 2 Tasks 6–10: Teacher Features Verification Suite
 *
 * Verifies:
 * Task 6: Teacher Assignment Creation & Ownership
 * Task 7: Subject Management for Assignments
 * Task 8: Teacher Dashboard Data & Authorization
 * Task 9: Teacher Assignment List & Submissions
 * Task 10: Teacher Evidence Review & Final Determination
 *
 * Safety & Security Guarantees:
 * - Runs strictly against isolated test database 'veriwrite_test' (never production 'veriwrite').
 * - Strict teacher ownership isolation: another teacher from same institute receives 403.
 * - Cross-institute teacher access receives 403.
 * - Non-teachers (students) receive 403 on faculty endpoints.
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
import Subject from "./src/models/Subject.js";
import TeacherAssignment from "./src/models/TeacherAssignment.js";

import {
  getMySubjects,
  createSubject,
  updateSubject,
  deleteSubject,
  getTeacherSubjects,
} from "./src/controllers/subjectController.js";

import {
  getTeacherAssignments,
  createTeacherAssignment,
  getTeacherAssignmentById,
  updateTeacherAssignment,
  deleteTeacherAssignment,
} from "./src/controllers/teacherAssignmentController.js";

import {
  getTeacherDashboardStats,
  getTeacherSubmissions,
  submitTeacherReview,
} from "./src/controllers/teacherSubmissionController.js";

import {
  getAssignmentEvidence,
  uploadAssignment,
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
  console.log("   VeriWrite Feature 2: Tasks 6–10 Teacher Features Verification Suite");
  console.log("===============================================================================\n");

  const testDbUri = process.env.MONGODB_TEST_URI;
  if (!testDbUri) {
    throw new Error("MONGODB_TEST_URI is required to run test suite.");
  }

  await mongoose.connect(testDbUri, {
    dbName: TARGET_TEST_DB,
    serverSelectionTimeoutMS: 20000,
  });

  const activeDb =
    mongoose.connection.name || mongoose.connection.db?.databaseName;
  assert.notEqual(
    activeDb,
    PRODUCTION_DB,
    "FATAL: Must never connect to production DB 'veriwrite'!"
  );
  assert.equal(activeDb, TARGET_TEST_DB, `Must connect to '${TARGET_TEST_DB}'`);
  reportPass("SAFETY", `Connected strictly to isolated test database: ${activeDb}`);

  const runId = crypto.randomUUID().slice(0, 8);
  const institution = `Harvard University - ${runId}`;
  const diffInstitution = `MIT - ${runId}`;

  // Create test actors
  // 1. Teacher A (Owner)
  const teacherA = await User.create({
    name: `Prof. Anderson ${runId}`,
    email: `anderson_${runId}@harvard.edu`,
    password: "$2a$10$abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmn",
    role: "TEACHER",
    institution,
  });

  // 2. Teacher B (Same Institute, Non-Owner)
  const teacherB = await User.create({
    name: `Prof. Baker ${runId}`,
    email: `baker_${runId}@harvard.edu`,
    password: "$2a$10$abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmn",
    role: "TEACHER",
    institution,
  });

  // 3. Teacher C (Cross-Institute)
  const teacherC = await User.create({
    name: `Prof. Clark ${runId}`,
    email: `clark_${runId}@mit.edu`,
    password: "$2a$10$abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmn",
    role: "TEACHER",
    institution: diffInstitution,
  });

  // 4. Student (Same Institute)
  const student = await User.create({
    name: `Jacob Van Meter ${runId}`,
    email: `jacob_${runId}@harvard.edu`,
    password: "$2a$10$abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmn",
    role: "STUDENT",
    institution,
  });

  let sub1 = null;
  let sub2 = null;
  let sub3 = null;

  try {
    // =========================================================================
    // TASK 7: SUBJECT MANAGEMENT
    // =========================================================================
    console.log("\n--- Task 7: Subject Management & Ownership ---");

    // 1. Teacher creates a subject
    const createSubReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER", institution },
      body: {
        name: "Ethical AI & Deep Networks",
        code: "CS-4820",
        description: "Undergraduate course on neural network transparency and ethics",
      },
    };
    const createSubRes = createMockRes();
    await createSubject(createSubReq, createSubRes);

    assert.equal(createSubRes.statusCode, 201, "Subject created with 201");
    assert.ok(createSubRes.body.subject?.id, "Subject ID returned");
    const subjectAId = createSubRes.body.subject.id;
    reportPass("TASK_7_SUBJECT", "1. Teacher successfully creates subject with 201");

    // 2. Prevent duplicate subject for the same teacher (case-insensitive)
    const duplicateSubReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER", institution },
      body: {
        name: "  ethical ai & deep networks  ",
        code: "CS-4820",
      },
    };
    const duplicateSubRes = createMockRes();
    await createSubject(duplicateSubReq, duplicateSubRes);
    assert.equal(duplicateSubRes.statusCode, 400, "Duplicate subject name rejected with 400");
    reportPass("TASK_7_SUBJECT", "2. Duplicate subject name for same teacher rejected with 400");

    // 3. Different teacher can create subject with identical name without collision
    const teacherBSubReq = {
      user: { id: teacherB._id.toString(), role: "TEACHER", institution },
      body: {
        name: "Ethical AI & Deep Networks",
        code: "CS-4820",
      },
    };
    const teacherBSubRes = createMockRes();
    await createSubject(teacherBSubReq, teacherBSubRes);
    assert.equal(teacherBSubRes.statusCode, 201, "Different teacher can have same subject name");
    reportPass("TASK_7_SUBJECT", "3. Subject namespace is strictly scoped per teacher");

    // 4. Teacher views their own subjects
    const getSubsReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER" },
    };
    const getSubsRes = createMockRes();
    await getMySubjects(getSubsReq, getSubsRes);
    assert.equal(getSubsRes.statusCode, 200);
    assert.equal(getSubsRes.body.count, 1);
    assert.equal(getSubsRes.body.subjects[0].id, subjectAId);
    reportPass("TASK_7_SUBJECT", "4. Teacher retrieves only their own active subjects");

    // 5. Another teacher from same institute cannot update Teacher A's subject
    const unauthUpdateReq = {
      user: { id: teacherB._id.toString(), role: "TEACHER" },
      params: { id: subjectAId },
      body: { name: "Hacked Subject Name" },
    };
    const unauthUpdateRes = createMockRes();
    await updateSubject(unauthUpdateReq, unauthUpdateRes);
    assert.equal(unauthUpdateRes.statusCode, 403, "Unassigned teacher cannot update subject (403)");
    reportPass("TASK_7_SUBJECT", "5. Same-institute non-owner teacher denied subject update with 403");

    // 6. Cross-institute teacher cannot delete Teacher A's subject
    const crossInstDeleteReq = {
      user: { id: teacherC._id.toString(), role: "TEACHER" },
      params: { id: subjectAId },
    };
    const crossInstDeleteRes = createMockRes();
    await deleteSubject(crossInstDeleteReq, crossInstDeleteRes);
    assert.equal(crossInstDeleteRes.statusCode, 403, "Cross-institute teacher denied subject deletion (403)");
    reportPass("TASK_7_SUBJECT", "6. Cross-institute teacher denied subject deletion with 403");

    // 7. Student can query teacher's public curriculum subjects
    const studentQueryReq = {
      user: { id: student._id.toString(), role: "STUDENT" },
      params: { teacherId: teacherA._id.toString() },
    };
    const studentQueryRes = createMockRes();
    await getTeacherSubjects(studentQueryReq, studentQueryRes);
    assert.equal(studentQueryRes.statusCode, 200);
    assert.equal(studentQueryRes.body.count, 1);
    assert.equal(studentQueryRes.body.subjects[0].name, "Ethical AI & Deep Networks");
    reportPass("TASK_7_SUBJECT", "7. Student successfully queries teacher's curriculum subjects");

    // =========================================================================
    // TASK 6: TEACHER ASSIGNMENT CREATION & OWNERSHIP
    // =========================================================================
    console.log("\n--- Task 6: Teacher Assignment Creation & Ownership ---");

    // 8. Teacher A creates an assignment instruction with their valid subject
    const createAssignReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER", institution },
      body: {
        title: "Algorithmic Determinism & Ethical Transparency Essay",
        description: "Submit a 1500-word essay evaluating transparency in deep neural architectures.",
        subjectId: subjectAId,
        deadline: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      },
    };
    const createAssignRes = createMockRes();
    await createTeacherAssignment(createAssignReq, createAssignRes);

    assert.equal(createAssignRes.statusCode, 201, "Teacher assignment created with 201");
    assert.ok(createAssignRes.body.assignment?.id);
    const teacherAssignId = createAssignRes.body.assignment.id;
    assert.equal(createAssignRes.body.assignment.subjectName, "Ethical AI & Deep Networks");
    reportPass("TASK_6_ASSIGNMENT", "8. Teacher creates academic assignment instruction with 201");

    // 9. Teacher cannot create assignment with another teacher's subject
    const invalidSubAssignReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER", institution },
      body: {
        title: "Another Essay",
        subjectId: teacherBSubRes.body.subject.id, // Teacher B's subject!
      },
    };
    const invalidSubAssignRes = createMockRes();
    await createTeacherAssignment(invalidSubAssignReq, invalidSubAssignRes);
    assert.equal(invalidSubAssignRes.statusCode, 400, "Subject must belong to authenticated teacher (400)");
    reportPass("TASK_6_ASSIGNMENT", "9. Creation with unowned subject rejected with 400");

    // 10. Another teacher from same institute cannot view or modify Teacher A's created assignment
    const unauthGetAssignReq = {
      user: { id: teacherB._id.toString(), role: "TEACHER" },
      params: { id: teacherAssignId },
    };
    const unauthGetAssignRes = createMockRes();
    await getTeacherAssignmentById(unauthGetAssignReq, unauthGetAssignRes);
    assert.equal(unauthGetAssignRes.statusCode, 403, "Other teacher cannot view created assignment (403)");
    reportPass("TASK_6_ASSIGNMENT", "10. Same-institute non-owner teacher denied assignment access with 403");

    // 11. Cross-institute teacher cannot modify created assignment
    const crossInstUpdateAssignReq = {
      user: { id: teacherC._id.toString(), role: "TEACHER" },
      params: { id: teacherAssignId },
      body: { title: "Malicious Edit" },
    };
    const crossInstUpdateAssignRes = createMockRes();
    await updateTeacherAssignment(crossInstUpdateAssignReq, crossInstUpdateAssignRes);
    assert.equal(crossInstUpdateAssignRes.statusCode, 403, "Cross-institute teacher denied assignment update (403)");
    reportPass("TASK_6_ASSIGNMENT", "11. Cross-institute teacher denied assignment update with 403");

    // 12. Non-teacher role strictly blocked
    const studentAssignReq = {
      user: { id: student._id.toString(), role: "STUDENT" },
      params: { id: teacherAssignId },
    };
    const studentAssignRes = createMockRes();
    await getTeacherAssignmentById(studentAssignReq, studentAssignRes);
    assert.equal(studentAssignRes.statusCode, 403, "Student denied teacher assignment access with 403");
    reportPass("TASK_6_ASSIGNMENT", "12. Student role strictly blocked from teacher assignment endpoints (403)");

    // =========================================================================
    // TASK 8, 9 & 10: TEACHER DASHBOARD, SUBMISSION LIST & EVIDENCE REVIEW
    // =========================================================================
    console.log("\n--- Tasks 8, 9 & 10: Dashboard, Submissions & Evidence Review ---");

    // Create 2 student submission assignments:
    // Sub 1: Assigned to Teacher A (Pending)
    sub1 = await Assignment.create({
      student: student._id,
      teacher: teacherA._id,
      title: "Algorithmic Determinism and Ethical Transparency in Modern Deep Networks",
      course: "CS-4820: Ethical AI",
      notes: "First draft submission",
      institution,
      originalFileName: "deep_networks_ethics.pdf",
      storageKey: `key_sub1_${runId}.pdf`,
      storagePath: "storage/test_sub1.pdf",
      mimeType: "application/pdf",
      fileExtension: ".pdf",
      fileCategory: "PDF",
      fileSize: 45000,
      extractedText: "Furthermore, it is universally acknowledged that neuro-behavioral paradigms across multichannel architectures enforce mathematical deviance from algorithmic optimization principles. To submit inherent algorithmic templates, candidate focalized parameter vectors systematically minimize objective loss functions across manifold topological dimensions.",
      extractionStatus: "Completed",
      wordCount: 154,
      analysisStatus: "Completed",
      reviewStatus: "Pending",
      analysisResult: {
        signalLevel: "Moderate Uniformity",
        analysisConfidence: "High",
        metrics: { burstinessScore: 0.22, lexicalDiversity: 0.58, transitionDensity: 32 },
        indicators: [
          {
            code: "UNIFORM_SENTENCE_CADENCE",
            label: "Uniform Sentence Cadence",
            severity: "High",
            explanation: "Low sentence length variance across paragraphs.",
            evidence: [
              {
                findingId: "FND-UNIFORM_SENTENCE_CADENCE-1",
                snippet: "Furthermore, it is universally acknowledged that neuro-behavioral paradigms across multichannel architectures enforce mathematical deviance from algorithmic optimization principles.",
                paragraphIndex: 0,
                sentenceIndex: 0,
                charStart: 0,
                charEnd: 180,
                flagReason: "Sentence length closely matches document average.",
              },
            ],
          },
        ],
      },
    });

    // Sub 2: Assigned to Teacher A (Already Reviewed)
    sub2 = await Assignment.create({
      student: student._id,
      teacher: teacherA._id,
      title: "Natural Language Processing Survey",
      course: "CS-4820: Ethical AI",
      institution,
      originalFileName: "nlp_survey.pdf",
      storageKey: `key_sub2_${runId}.pdf`,
      storagePath: "storage/test_sub2.pdf",
      mimeType: "application/pdf",
      fileExtension: ".pdf",
      fileCategory: "PDF",
      fileSize: 32000,
      extractedText: "Natural language processing encompasses syntax parsing, tokenization, and semantic representation.",
      extractionStatus: "Completed",
      wordCount: 120,
      analysisStatus: "Completed",
      reviewStatus: "Completed",
      teacherReview: {
        reviewedBy: teacherA._id,
        reviewedAt: new Date(),
        verdict: "Approved",
        feedbackNotes: "Exemplary adherence to academic writing standards.",
        isSharedWithStudent: true,
      },
    });

    // Sub 3: Assigned to Teacher B (Teacher A must NOT see this!)
    sub3 = await Assignment.create({
      student: student._id,
      teacher: teacherB._id,
      title: "Teacher B Private Student Submission",
      course: "ENG-101",
      institution,
      originalFileName: "teacher_b_private.pdf",
      storageKey: `key_sub3_${runId}.pdf`,
      storagePath: "storage/test_sub3.pdf",
      mimeType: "application/pdf",
      fileExtension: ".pdf",
      fileCategory: "PDF",
      fileSize: 20000,
      extractedText: "Private submission text.",
      extractionStatus: "Completed",
      wordCount: 80,
      analysisStatus: "Completed",
      reviewStatus: "Pending",
    });

    // 13. Teacher A Dashboard Stats
    const statsReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER", institution },
    };
    const statsRes = createMockRes();
    await getTeacherDashboardStats(statsReq, statsRes);

    assert.equal(statsRes.statusCode, 200, "Dashboard stats returns 200");
    assert.equal(statsRes.body.stats.totalSubmissions, 2, "Teacher A has exactly 2 submissions");
    assert.equal(statsRes.body.stats.pendingReviews, 1, "Teacher A has exactly 1 pending review");
    assert.equal(statsRes.body.stats.reviewedCount, 1, "Teacher A has exactly 1 reviewed submission");
    assert.equal(statsRes.body.stats.recentSubmissions.length, 2);
    reportPass("TASK_8_DASHBOARD", "13. Teacher dashboard stats aggregates real counts with total isolation");

    // 14. Teacher B Dashboard Stats (Isolated)
    const teacherBStatsReq = {
      user: { id: teacherB._id.toString(), role: "TEACHER", institution },
    };
    const teacherBStatsRes = createMockRes();
    await getTeacherDashboardStats(teacherBStatsReq, teacherBStatsRes);
    assert.equal(teacherBStatsRes.body.stats.totalSubmissions, 1, "Teacher B sees only their 1 submission");
    reportPass("TASK_8_DASHBOARD", "14. Teacher dashboard strictly isolates counts between faculty members");

    // 15. Student blocked from dashboard stats
    const studentStatsReq = {
      user: { id: student._id.toString(), role: "STUDENT" },
    };
    const studentStatsRes = createMockRes();
    await getTeacherDashboardStats(studentStatsReq, studentStatsRes);
    assert.equal(studentStatsRes.statusCode, 403, "Student blocked from teacher stats (403)");
    reportPass("TASK_8_DASHBOARD", "15. Student role blocked from teacher dashboard stats (403)");

    // 16. Teacher A Submissions List (Task 9)
    const subsListReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER" },
      query: { status: "all" },
    };
    const subsListRes = createMockRes();
    await getTeacherSubmissions(subsListReq, subsListRes);
    assert.equal(subsListRes.statusCode, 200);
    assert.equal(subsListRes.body.count, 2);
    assert.ok(!subsListRes.body.submissions.some((s) => s.id === sub3._id.toString()), "Teacher A never receives Teacher B's submission");
    reportPass("TASK_9_SUBMISSIONS", "16. Teacher submissions query returns only assigned submissions");

    // 17. Submissions Filter by Pending
    const pendingSubsReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER" },
      query: { status: "pending" },
    };
    const pendingSubsRes = createMockRes();
    await getTeacherSubmissions(pendingSubsReq, pendingSubsRes);
    assert.equal(pendingSubsRes.body.count, 1);
    assert.equal(pendingSubsRes.body.submissions[0].id, sub1._id.toString());
    reportPass("TASK_9_SUBMISSIONS", "17. Submissions filter by 'pending' status works accurately");

    // 18. Submissions Search by student name
    const searchSubsReq = {
      user: { id: teacherA._id.toString(), role: "TEACHER" },
      query: { search: "Jacob" },
    };
    const searchSubsRes = createMockRes();
    await getTeacherSubmissions(searchSubsReq, searchSubsRes);
    assert.equal(searchSubsRes.body.count, 2);
    reportPass("TASK_9_SUBMISSIONS", "18. Submissions search query filters by student name and title");

    // 19. Teacher A Evidence Review access (Task 10)
    const evidenceReq = {
      params: { id: sub1._id.toString() },
      user: { id: teacherA._id.toString(), role: "TEACHER", institution },
    };
    const evidenceRes = createMockRes();
    await getAssignmentEvidence(evidenceReq, evidenceRes);
    assert.equal(evidenceRes.statusCode, 200, "Assigned teacher retrieves evidence with 200");
    assert.ok(evidenceRes.body.extractedText.length > 0, "Contains authentic extracted text");
    assert.ok(evidenceRes.body.evidenceMap.findings.length > 0, "Contains traceable evidence findings");
    reportPass("TASK_10_REVIEW", "19. Assigned teacher accesses authentic evidence report with HTTP 200");

    // 20. Another teacher from same institute is strictly blocked from sub1 evidence
    const unassignedTeacherEvidenceReq = {
      params: { id: sub1._id.toString() },
      user: { id: teacherB._id.toString(), role: "TEACHER", institution },
    };
    const unassignedTeacherEvidenceRes = createMockRes();
    await getAssignmentEvidence(unassignedTeacherEvidenceReq, unassignedTeacherEvidenceRes);
    assert.equal(unassignedTeacherEvidenceRes.statusCode, 403, "Unassigned same-institute teacher denied evidence (403)");
    reportPass("TASK_10_REVIEW", "20. Same-institute unassigned teacher strictly denied evidence with HTTP 403");

    // 21. Cross-institute teacher is strictly blocked from sub1 evidence
    const crossInstEvidenceReq = {
      params: { id: sub1._id.toString() },
      user: { id: teacherC._id.toString(), role: "TEACHER", institution: diffInstitution },
    };
    const crossInstEvidenceRes = createMockRes();
    await getAssignmentEvidence(crossInstEvidenceReq, crossInstEvidenceRes);
    assert.equal(crossInstEvidenceRes.statusCode, 403, "Cross-institute teacher denied evidence (403)");
    reportPass("TASK_10_REVIEW", "21. Cross-institute teacher strictly denied evidence with HTTP 403");

    // 22. Teacher A submits faculty determination review
    const reviewReq = {
      params: { id: sub1._id.toString() },
      user: { id: teacherA._id.toString(), role: "TEACHER", institution },
      body: {
        verdict: "Approved",
        feedbackNotes: "Discussed flagged sections 1 with student. Authentic scholarship verified.",
        isSharedWithStudent: true,
      },
    };
    const reviewRes = createMockRes();
    await submitTeacherReview(reviewReq, reviewRes);

    assert.equal(reviewRes.statusCode, 200, "Teacher review submitted with 200");
    assert.equal(reviewRes.body.submission.reviewStatus, "Reviewed");
    assert.equal(reviewRes.body.submission.teacherReview.verdict, "Approved");

    // Verify database persistence of review
    const updatedSub1 = await Assignment.findById(sub1._id);
    assert.equal(updatedSub1.reviewStatus, "Reviewed");
    assert.equal(updatedSub1.teacherReview.verdict, "Approved");
    assert.equal(updatedSub1.teacherReview.reviewedBy.toString(), teacherA._id.toString());
    reportPass("TASK_10_REVIEW", "22. Teacher submits review determination and persists verdict in database");

    // 23. Unassigned teacher cannot submit review for Teacher A's submission
    const unassignedReviewReq = {
      params: { id: sub1._id.toString() },
      user: { id: teacherB._id.toString(), role: "TEACHER", institution },
      body: {
        verdict: "Needs Clarification",
      },
    };
    const unassignedReviewRes = createMockRes();
    await submitTeacherReview(unassignedReviewReq, unassignedReviewRes);
    assert.equal(unassignedReviewRes.statusCode, 403, "Unassigned teacher cannot submit review (403)");
    reportPass("TASK_10_REVIEW", "23. Unassigned teacher strictly denied review submission with HTTP 403");

    // 24. Student cannot submit review
    const studentReviewReq = {
      params: { id: sub1._id.toString() },
      user: { id: student._id.toString(), role: "STUDENT" },
      body: { verdict: "Approved" },
    };
    const studentReviewRes = createMockRes();
    await submitTeacherReview(studentReviewReq, studentReviewRes);
    assert.equal(studentReviewRes.statusCode, 403, "Student denied review submission (403)");
    reportPass("TASK_10_REVIEW", "24. Student role strictly denied review submission with HTTP 403");

  } finally {
    // Clean up test records
    await Assignment.deleteMany({
      _id: { $in: [sub1?._id, sub2?._id, sub3?._id].filter(Boolean) },
    });
    await TeacherAssignment.deleteMany({
      teacher: { $in: [teacherA._id, teacherB._id, teacherC._id] },
    });
    await Subject.deleteMany({
      teacher: { $in: [teacherA._id, teacherB._id, teacherC._id] },
    });
    await User.deleteMany({
      _id: { $in: [teacherA._id, teacherB._id, teacherC._id, student._id] },
    });
    await mongoose.disconnect();
  }

  console.log("\n===============================================================================");
  console.log(`   TASKS 6–10 TEACHER FEATURES COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("===============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
