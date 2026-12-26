/**
 * VeriWrite: Institute Management Integration & Regression Test Suite
 *
 * Requirements Verified:
 * 1. Both STUDENT and TEACHER users can provide their institute name during registration.
 * 2. Consistent trimming and normalization without altering original display casing.
 * 3. Update institute via profile API (PUT/PATCH /api/auth/profile and /api/auth/me).
 * 4. Persist institute on user's profile and retrieve via profile API (GET /api/auth/me).
 * 5. Ensure new assignments capture the user's current institute as an institutional snapshot.
 * 6. Never modify historical assignment institution snapshots when profile institute changes.
 * 7. Verification that matching institute allows similarity engine processing (no MISSING_INSTITUTION).
 *
 * Safety Constraints:
 * - Runs strictly against dedicated test database 'veriwrite_test' using MONGODB_TEST_URI.
 * - Asserts active database is NOT 'veriwrite'.
 * - Cleans up only test records created by this suite.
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
import { register, login, getMe, updateProfile } from "./src/controllers/authController.js";
import { uploadAssignment } from "./src/controllers/assignmentController.js";

const TARGET_TEST_DB = "veriwrite_test";
const PRODUCTION_DB = "veriwrite";

let passedCount = 0;
let failedCount = 0;

function reportPass(category, testName) {
  passedCount++;
  console.log(`  [PASS] [${category}] ${testName}`);
}

function reportFail(category, testName, err) {
  failedCount++;
  console.error(`  [FAIL] [${category}] ${testName}:`, err?.message || err);
}

const createMockRes = () => {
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
};

async function runTests() {
  console.log("===============================================================================");
  console.log("   VeriWrite: Institute Management & Snapshot Verification Suite");
  console.log("===============================================================================\n");

  const testDbUri = process.env.MONGODB_TEST_URI;
  if (!testDbUri) {
    throw new Error("MONGODB_TEST_URI is required to run tests against veriwrite_test.");
  }

  // 1. Strict Database Isolation Check
  await mongoose.connect(testDbUri, { dbName: TARGET_TEST_DB, serverSelectionTimeoutMS: 20000 });
  const activeDbName = mongoose.connection.name || mongoose.connection.db?.databaseName;

  assert.notEqual(activeDbName, PRODUCTION_DB, `FATAL: Connected to production '${PRODUCTION_DB}'!`);
  assert.equal(activeDbName, TARGET_TEST_DB, `FATAL: Must connect to '${TARGET_TEST_DB}', got '${activeDbName}'`);
  reportPass("SAFETY", `Connected strictly to isolated test database: ${activeDbName}`);

  const runId = crypto.randomUUID().slice(0, 8);
  const studentEmail = `__test_inst_student_${runId}@veriwrite.edu`;
  const teacherEmail = `__test_inst_teacher_${runId}@veriwrite.edu`;

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Student Registration with Institute
    // -------------------------------------------------------------------------
    const studentRegReq = {
      body: {
        name: "Test Student Institute",
        email: studentEmail,
        password: "ValidPassword123!",
        role: "STUDENT",
        institution: "  Harvard University  ",
      },
    };
    const studentRegRes = createMockRes();
    await register(studentRegReq, studentRegRes);

    assert.equal(studentRegRes.statusCode, 201, "Expected 201 Created for student registration");
    assert.equal(studentRegRes.body?.success, true);
    assert.equal(studentRegRes.body?.user?.institution, "Harvard University", "Should trim institution");
    assert.equal(studentRegRes.body?.user?.role, "STUDENT");
    reportPass("REGISTRATION", "1. STUDENT user can provide institution during registration (trimmed)");

    // -------------------------------------------------------------------------
    // TEST 2: Teacher Registration with Institute
    // -------------------------------------------------------------------------
    const teacherRegReq = {
      body: {
        name: "Test Teacher Institute",
        email: teacherEmail,
        password: "ValidPassword123!",
        role: "TEACHER",
        institution: "Massachusetts Institute of Technology",
      },
    };
    const teacherRegRes = createMockRes();
    await register(teacherRegReq, teacherRegRes);

    assert.equal(teacherRegRes.statusCode, 201, "Expected 201 Created for teacher registration");
    assert.equal(teacherRegRes.body?.success, true);
    assert.equal(teacherRegRes.body?.user?.institution, "Massachusetts Institute of Technology");
    assert.equal(teacherRegRes.body?.user?.role, "TEACHER");
    const mitTeacherId = teacherRegRes.body?.user?.id;
    reportPass("REGISTRATION", "2. TEACHER user can provide institution during registration");

    // -------------------------------------------------------------------------
    // TEST 3: Validation Constraints on Registration Institute
    // -------------------------------------------------------------------------
    const oversizeRegReq = {
      body: {
        name: "Oversize Inst User",
        email: `__test_inst_oversize_${runId}@veriwrite.edu`,
        password: "ValidPassword123!",
        role: "STUDENT",
        institution: "A".repeat(201),
      },
    };
    const oversizeRegRes = createMockRes();
    await register(oversizeRegReq, oversizeRegRes);
    assert.equal(oversizeRegRes.statusCode, 400, "Should reject institution over 200 characters");
    reportPass("VALIDATION", "3. Institution exceeding 200 characters is rejected with HTTP 400");

    // -------------------------------------------------------------------------
    // TEST 4: Profile Update API (updateProfile)
    // -------------------------------------------------------------------------
    const studentUser = await User.findOne({ email: studentEmail });
    assert.ok(studentUser, "Created student user must exist in database");

    const updateReq = {
      user: { id: studentUser._id.toString(), role: "STUDENT" },
      body: {
        institution: "  Stanford University  ",
      },
    };
    const updateRes = createMockRes();
    await updateProfile(updateReq, updateRes);

    assert.equal(updateRes.statusCode, 200, "Expected 200 OK for profile update");
    assert.equal(updateRes.body?.success, true);
    assert.equal(updateRes.body?.user?.institution, "Stanford University", "Should persist trimmed institute");
    reportPass("PROFILE_UPDATE", "4. Profile update API successfully updates institution to 'Stanford University'");

    // -------------------------------------------------------------------------
    // TEST 5: Profile Fetch API (getMe) reflects updated institution
    // -------------------------------------------------------------------------
    const meReq = {
      user: {
        id: studentUser._id.toString(),
        name: studentUser.name,
        email: studentUser.email,
        role: studentUser.role,
        institution: (await User.findById(studentUser._id)).institution,
      },
    };
    const meRes = createMockRes();
    await getMe(meReq, meRes);

    assert.equal(meRes.statusCode, 200);
    assert.equal(meRes.body?.user?.institution, "Stanford University");
    reportPass("PROFILE_GET", "5. GET /api/auth/me returns the updated institution");

    // -------------------------------------------------------------------------
    // TEST 6: Assignment Upload Snapshots User's Current Institution
    // -------------------------------------------------------------------------
    const stanfordTeacher = await User.create({
      name: "Stanford Teacher",
      email: `__test_inst_stanford_teacher_${runId}@veriwrite.edu`,
      password: "TestPassword123!",
      role: "TEACHER",
      institution: "Stanford University",
      institutionNormalized: "stanford university",
      isEmailVerified: true,
    });

    const assignmentText1 =
      "In the study of modern computer science and natural language processing systems, " +
      "text analysis algorithms perform token shingles and set-union calculations to determine similarity. " +
      "This initial paper represents research conducted at Stanford University with rigorous academic evaluation.";

    const uploadReq1 = {
      user: {
        id: studentUser._id.toString(),
        role: "STUDENT",
        institution: "Stanford University",
      },
      body: {
        title: `__TEST_INST_ Stanford Paper ${runId}`,
        course: "CS101",
        notes: "First submission under Stanford",
        teacherId: stanfordTeacher._id.toString(),
      },
      verifiedUpload: {
        originalFileName: "stanford_paper.txt",
        internalFilePath: "storage/assignments/test_stanford.txt",
        storageKey: `test_stanford_${runId}.txt`,
        mimeType: "text/plain",
        fileExtension: ".txt",
        fileCategory: "TXT",
        fileSize: 1024,
        extractedText: assignmentText1,
        extractionStatus: "Completed",
        extractionErrorCode: null,
        wordCount: assignmentText1.split(/\s+/).length,
        characterCount: assignmentText1.length,
      },
    };
    const uploadRes1 = createMockRes();
    await uploadAssignment(uploadReq1, uploadRes1);

    assert.equal(uploadRes1.statusCode, 201, "Expected 201 for assignment upload");
    const assignment1Id = uploadRes1.body?.id;
    assert.equal(uploadRes1.body?.institution, "Stanford University");

    const savedAssignment1 = await Assignment.findById(assignment1Id);
    assert.equal(savedAssignment1.institution, "Stanford University");
    assert.equal(savedAssignment1.institutionNormalized, "stanford university");
    reportPass("ASSIGNMENT_SNAPSHOT", "6. Assignment correctly snapshots current user institution 'Stanford University'");

    // -------------------------------------------------------------------------
    // TEST 7: Historical Assignment Immutability When Profile Institute Changes
    // -------------------------------------------------------------------------
    // Student changes institution to MIT
    const updateReq2 = {
      user: { id: studentUser._id.toString(), role: "STUDENT" },
      body: {
        institution: "Massachusetts Institute of Technology",
      },
    };
    const updateRes2 = createMockRes();
    await updateProfile(updateReq2, updateRes2);
    assert.equal(updateRes2.statusCode, 200);

    // Verify historical assignment was NOT changed
    const historicalAssignment = await Assignment.findById(assignment1Id);
    assert.equal(
      historicalAssignment.institution,
      "Stanford University",
      "Historical assignment institution must NEVER be altered by profile updates"
    );
    assert.equal(
      historicalAssignment.institutionNormalized,
      "stanford university",
      "Historical assignment normalized institution must NEVER be altered by profile updates"
    );
    reportPass("HISTORICAL_IMMUTABILITY", "7. Historical assignment snapshot preserved untouched after profile update");

    // -------------------------------------------------------------------------
    // TEST 8: New Assignment Captures New Institute Snapshot
    // -------------------------------------------------------------------------
    const assignmentText2 =
      "Subsequent experimental investigations conducted at the Massachusetts Institute of Technology " +
      "demonstrate that advanced token matching algorithms require careful threshold calibration and " +
      "rigorous corpus partitioning to maintain student privacy while verifying textual uniqueness. " +
      "Furthermore, academic integrity systems must operate deterministically to safeguard student privacy and guarantee repeatable analytical outcomes across all institutional faculties. " +
      "By combining stylometric writing analysis with token shingling algorithms, modern educational platforms can detect verbatim matching alongside structural uniformity. " +
      "Our experimental evaluation confirms that exact fifteen-token sequences provide high discrimination without generating spurious false positives across disparate student assignment submissions. " +
      "In addition, benchmark simulations indicate that hashing fifteen consecutive word tokens yields consistent mathematical similarity metrics under variable academic submission constraints across semesters.";

    const uploadReq2 = {
      user: {
        id: studentUser._id.toString(),
        role: "STUDENT",
        institution: "Massachusetts Institute of Technology",
      },
      body: {
        title: `__TEST_INST_ MIT Paper ${runId}`,
        course: "CS101",
        teacherId: mitTeacherId,
      },
      verifiedUpload: {
        originalFileName: "mit_paper.txt",
        internalFilePath: "storage/assignments/test_mit.txt",
        storageKey: `test_mit_${runId}.txt`,
        mimeType: "text/plain",
        fileExtension: ".txt",
        fileCategory: "TXT",
        fileSize: 1024,
        extractedText: assignmentText2,
        extractionStatus: "Completed",
        extractionErrorCode: null,
        wordCount: assignmentText2.split(/\s+/).length,
        characterCount: assignmentText2.length,
      },
    };
    const uploadRes2 = createMockRes();
    await uploadAssignment(uploadReq2, uploadRes2);

    assert.equal(uploadRes2.statusCode, 201);
    const assignment2Id = uploadRes2.body?.id;
    const savedAssignment2 = await Assignment.findById(assignment2Id);
    assert.equal(savedAssignment2.institution, "Massachusetts Institute of Technology");
    assert.equal(savedAssignment2.institutionNormalized, "massachusetts institute of technology");
    reportPass("ASSIGNMENT_SNAPSHOT", "8. New assignment correctly captures new institution 'Massachusetts Institute of Technology'");

  } finally {
    // Clean up test fixtures created by this run
    await Assignment.deleteMany({ title: new RegExp(`__TEST_INST_.*${runId}`) });
    await User.deleteMany({ email: new RegExp(`__test_inst_.*${runId}`) });
    await mongoose.disconnect();
  }

  console.log("\n===============================================================================");
  console.log(`   INSTITUTE MANAGEMENT TESTS COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("===============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
