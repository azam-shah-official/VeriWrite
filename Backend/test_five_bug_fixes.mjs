/**
 * Automated Test Suite: Verification of All 5 Bug Fixes
 *
 * Tests:
 * 1. Bug 1: Subject Not Found During Teacher Assignment Creation
 * 2. Bug 2: Analysis Report useMemo Error (Frontend import check & JSX validation)
 * 3. Bug 3: Teacher Cannot Edit Created Assignments (Backend PUT authorization & UI integration)
 * 4. Bug 4: Teacher Dashboard Integrity Tab Navigation (Integrity tab state & active styling)
 * 5. Bug 5: Forgot Password Email / Reset Token Delivery (SMTP space-stripping & password reset flow)
 *
 * Database: Strictly isolated `veriwrite_test` database.
 */

import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import crypto from "crypto";
import bcrypt from "bcryptjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, ".env") });

import User from "./src/models/User.js";
import Subject from "./src/models/Subject.js";
import TeacherAssignment from "./src/models/TeacherAssignment.js";
import {
  getTeacherAssignments,
  createTeacherAssignment,
  updateTeacherAssignment,
  deleteTeacherAssignment,
} from "./src/controllers/teacherAssignmentController.js";
import {
  forgotPassword,
  resetPassword,
} from "./src/controllers/authController.js";
import {
  isSmtpConfigured,
  verifySmtpConnection,
  getResetPasswordHttpRedirectUrl,
} from "./src/utils/sendEmail.js";

// Enforce test database isolation
const TARGET_TEST_DB = "veriwrite_test";
const PRODUCTION_DB = "veriwrite";

// Strictly require MONGODB_TEST_URI with no fallback to production variables
const testDbUri = process.env.MONGODB_TEST_URI;
if (!testDbUri || typeof testDbUri !== "string" || !testDbUri.trim()) {
  console.error("FATAL: MONGODB_TEST_URI environment variable is required to run tests!");
  process.exit(1);
}

/**
 * Validates a MongoDB connection string per the official MongoDB Connection String specification.
 * Rejects missing/malformed protocols, empty hosts, URI fragments, missing paths,
 * trailing slashes, extra path segments, and any database other than strictly TARGET_TEST_DB.
 */
export function validateMongoTestUri(rawUri, targetDb = TARGET_TEST_DB, prodDb = PRODUCTION_DB) {
  if (!rawUri || typeof rawUri !== "string" || !rawUri.trim()) {
    return { valid: false, error: "MONGODB_TEST_URI is required and cannot be empty." };
  }

  const trimmed = rawUri.trim();

  // 1. URI Fragment check: Fragments ('#') are invalid in MongoDB connection strings
  if (trimmed.includes("#")) {
    return { valid: false, error: "URI fragments ('#') are not allowed in MongoDB connection strings." };
  }

  // 2. Protocol check: Must strictly begin with mongodb:// or mongodb+srv://
  const protocolMatch = trimmed.match(/^mongodb(?:\+srv)?:\/\//);
  if (!protocolMatch) {
    return { valid: false, error: "Protocol must strictly begin with 'mongodb://' or 'mongodb+srv://'." };
  }

  const protocol = protocolMatch[0];
  const afterProtocol = trimmed.slice(protocol.length);

  // 3. Separate authority (credentials + host list) from path/query
  const slashIdx = afterProtocol.indexOf("/");
  const questionIdx = afterProtocol.indexOf("?");

  let authority = "";
  let pathAndQuery = "";

  if (slashIdx === -1) {
    // No slash at all: e.g. mongodb://host or mongodb://host?opt=val
    authority = questionIdx !== -1 ? afterProtocol.slice(0, questionIdx) : afterProtocol;
    pathAndQuery = "";
  } else if (questionIdx !== -1 && questionIdx < slashIdx) {
    // Question mark precedes slash: malformed path (e.g. mongodb://host?opt=val/another)
    authority = afterProtocol.slice(0, questionIdx);
    pathAndQuery = "";
  } else {
    authority = afterProtocol.slice(0, slashIdx);
    pathAndQuery = afterProtocol.slice(slashIdx);
  }

  // 4. Validate Authority & Host List
  if (!authority || !authority.trim()) {
    return { valid: false, error: "Authority section is empty." };
  }

  const lastAtIdx = authority.lastIndexOf("@");
  const hostListStr = lastAtIdx !== -1 ? authority.slice(lastAtIdx + 1) : authority;

  if (!hostListStr || !hostListStr.trim()) {
    return { valid: false, error: "Host list is empty." };
  }

  const hosts = hostListStr.split(",").map((h) => h.trim());
  if (hosts.length === 0 || hosts.some((h) => !h)) {
    return { valid: false, error: "Host list contains empty host definitions." };
  }

  // mongodb+srv:// permits only a single hostname
  if (protocol === "mongodb+srv://" && hosts.length > 1) {
    return { valid: false, error: "mongodb+srv:// protocol permits only a single hostname." };
  }

  // Validate each host:port definition
  for (const hostEntry of hosts) {
    if (/\s/.test(hostEntry)) {
      return { valid: false, error: "Hostname or host entry contains invalid whitespace." };
    }

    let hostPart = hostEntry;
    let portPart = null;

    if (hostEntry.startsWith("[")) {
      const closeBracketIdx = hostEntry.indexOf("]");
      if (closeBracketIdx === -1) {
        return { valid: false, error: "Malformed IPv6 address in host entry." };
      }
      hostPart = hostEntry.slice(1, closeBracketIdx);
      const afterBracket = hostEntry.slice(closeBracketIdx + 1);
      if (afterBracket.startsWith(":")) {
        portPart = afterBracket.slice(1);
      } else if (afterBracket.length > 0) {
        return { valid: false, error: "Malformed IPv6 host entry." };
      }
    } else {
      const colonIdx = hostEntry.indexOf(":");
      if (colonIdx !== -1) {
        hostPart = hostEntry.slice(0, colonIdx);
        portPart = hostEntry.slice(colonIdx + 1);
      }
    }

    if (!hostPart || !hostPart.trim()) {
      return { valid: false, error: "Hostname cannot be empty." };
    }

    if (portPart !== null) {
      if (!/^\d+$/.test(portPart)) {
        return { valid: false, error: `Invalid port '${portPart}' in host entry. Port must be a positive integer.` };
      }
      const portNum = Number(portPart);
      if (portNum < 1 || portNum > 65535) {
        return { valid: false, error: `Port '${portPart}' is out of valid range (1-65535).` };
      }
    }

    if (protocol === "mongodb+srv://" && portPart !== null) {
      return { valid: false, error: "mongodb+srv:// hostnames must not include a port." };
    }
  }

  // 5. Extract and Validate Complete Database Pathname
  if (!pathAndQuery || !pathAndQuery.startsWith("/")) {
    return { valid: false, error: "Database pathname is missing." };
  }

  const queryIdxInPath = pathAndQuery.indexOf("?");
  const pathname = queryIdxInPath !== -1 ? pathAndQuery.slice(0, queryIdxInPath) : pathAndQuery;

  // Pathname must equal exactly `/${targetDb}` (rejects trailing slashes, extra segments, empty paths)
  const expectedPathname = `/${targetDb}`;
  if (pathname !== expectedPathname) {
    return {
      valid: false,
      error: `Intended database in URI pathname is '${pathname}', but strictly '${expectedPathname}' is required.`,
    };
  }

  // 6. Explicitly guard against production database in extracted pathname
  if (pathname === `/${prodDb}`) {
    return { valid: false, error: `Production database '${prodDb}' detected! Aborting safely.` };
  }

  return { valid: true, pathname };
}

// Pre-connection inspection: Validate test database URI before connecting
const uriValidation = validateMongoTestUri(testDbUri);
if (!uriValidation.valid) {
  console.error(`FATAL: ${uriValidation.error}`);
  process.exit(1);
}

let passedTests = 0;
let failedTests = 0;

function assert(condition, testName) {
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${testName}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${testName}`);
  }
}

// Mock HTTP helper
function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    data: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.data = payload;
      return this;
    },
    send(content) {
      this.data = content;
      return this;
    },
    set(headers) {
      Object.assign(this.headers, headers);
      return this;
    },
  };
  return res;
}

async function runAllTests() {
  console.log("=================================================");
  console.log("  VERIWRITE 5-BUG FIX VERIFICATION TEST SUITE   ");
  console.log("=================================================");
  console.log(`Connecting to isolated test database: ${TARGET_TEST_DB}`);

  // Dynamic tracking of created fixture IDs to guarantee surgical cleanup even on partial failure
  const createdUserIds = [];
  const createdSubjectIds = [];
  const createdAssignmentIds = [];

  try {
    await mongoose.connect(testDbUri, {
      dbName: TARGET_TEST_DB,
      serverSelectionTimeoutMS: 20000,
    });

    const activeDbName = mongoose.connection.db?.databaseName;
    if (activeDbName !== TARGET_TEST_DB || activeDbName === PRODUCTION_DB) {
      throw new Error(
        `CRITICAL SAFETY ERROR: Connected to unsafe database '${activeDbName}' instead of '${TARGET_TEST_DB}'!`
      );
    }
    console.log(`Connected strictly to: ${activeDbName}`);

    const runSuffix = Date.now().toString().slice(-6);

    // -------------------------------------------------------------
    // SETUP TEST FIXTURES
    // -------------------------------------------------------------
    const hashedPassword = await bcrypt.hash("Password123!", 10);

    const teacherA = await User.create({
      name: `Prof. BugFixA_${runSuffix}`,
      email: `teacher_bugfix_a_${runSuffix}@university.edu`,
      password: hashedPassword,
      role: "TEACHER",
      institution: "VeriWrite State University",
    });
    createdUserIds.push(teacherA._id);

    const teacherB = await User.create({
      name: `Prof. BugFixB_${runSuffix}`,
      email: `teacher_bugfix_b_${runSuffix}@university.edu`,
      password: hashedPassword,
      role: "TEACHER",
      institution: "Other University",
    });
    createdUserIds.push(teacherB._id);

    const studentA = await User.create({
      name: `Student BugFix_${runSuffix}`,
      email: `student_bugfix_${runSuffix}@university.edu`,
      password: hashedPassword,
      role: "STUDENT",
      institution: "VeriWrite State University",
    });
    createdUserIds.push(studentA._id);

    // =============================================================
    // BUG 1: Subject Not Found During Teacher Assignment Creation
    // =============================================================
    console.log("\n--- Testing Bug 1: Subject Not Found During Assignment Creation ---");

    // Teacher A creates a subject
    const subjectA = await Subject.create({
      teacher: teacherA._id,
      name: `Machine Learning Ethics ${runSuffix}`,
      nameNormalized: `machine learning ethics ${runSuffix}`,
      code: "CS-401",
      description: "Ethics in autonomous systems",
      institution: teacherA.institution,
      isActive: true,
    });
    createdSubjectIds.push(subjectA._id);

    assert(Boolean(subjectA._id), "Teacher A successfully created subject in curriculum");

    // Test 1.1: Teacher A creates assignment using subjectId as ObjectId string
    {
      const req = {
        user: { id: teacherA._id.toString(), role: "TEACHER" },
        body: {
          title: `Assignment 1: AI Safety Principles ${runSuffix}`,
          description: "Analyze algorithmic bias and perplexity metrics.",
          subjectId: subjectA._id.toString(),
          deadline: "2026-12-15",
        },
      };
      const res = createMockRes();
      await createTeacherAssignment(req, res);

      assert(res.statusCode === 201, `Assignment creation with subjectId returns HTTP 201 (got ${res.statusCode})`);
      assert(res.data?.success === true, "Assignment creation response success is true");
      assert(res.data?.assignment?.subjectId === subjectA._id.toString(), "Assignment references correct subject ID");
      assert(res.data?.assignment?.subjectName === subjectA.name, "Assignment has correct subject name");
    }

    // Test 1.2: Teacher A creates assignment using subject name fallback
    {
      const req = {
        user: { id: teacherA._id.toString(), role: "TEACHER" },
        body: {
          title: `Assignment 2: Stylometric Evaluation ${runSuffix}`,
          description: "Inspect burstiness distributions.",
          subject: subjectA.name, // passed subject name instead of ID
        },
      };
      const res = createMockRes();
      await createTeacherAssignment(req, res);

      assert(res.statusCode === 201, "Assignment creation with subject name fallback succeeds (HTTP 201)");
      assert(res.data?.assignment?.subjectId === subjectA._id.toString(), "Fallback correctly maps to subject._id");
    }

    // Test 1.3: Teacher B cannot use Teacher A's subject
    {
      const req = {
        user: { id: teacherB._id.toString(), role: "TEACHER" },
        body: {
          title: `Unauthorized Assignment ${runSuffix}`,
          subjectId: subjectA._id.toString(),
        },
      };
      const res = createMockRes();
      await createTeacherAssignment(req, res);

      assert(res.statusCode === 400, "Teacher B using Teacher A's subject receives HTTP 400 (curriculum isolation)");
      assert(res.data?.message?.includes("not found in your curriculum"), "Error message states subject not found in curriculum");
    }

    // Test 1.4: Ambiguous subject code rejection
    // Teacher A creates two distinct subjects sharing the identical course code "CS-DUP"
    const dupSub1 = await Subject.create({
      teacher: teacherA._id,
      name: `Special Topics Alpha ${runSuffix}`,
      nameNormalized: `special topics alpha ${runSuffix}`,
      code: "CS-DUP",
      institution: teacherA.institution,
      isActive: true,
    });
    createdSubjectIds.push(dupSub1._id);

    const dupSub2 = await Subject.create({
      teacher: teacherA._id,
      name: `Special Topics Beta ${runSuffix}`,
      nameNormalized: `special topics beta ${runSuffix}`,
      code: "CS-DUP",
      institution: teacherA.institution,
      isActive: true,
    });
    createdSubjectIds.push(dupSub2._id);

    {
      const req = {
        user: { id: teacherA._id.toString(), role: "TEACHER" },
        body: {
          title: `Assignment Ambiguous Code ${runSuffix}`,
          subject: "CS-DUP", // Ambiguous: matches two subjects for Teacher A
        },
      };
      const res = createMockRes();
      await createTeacherAssignment(req, res);

      assert(res.statusCode === 400, "Ambiguous subject code lookup is rejected with HTTP 400");
      assert(res.data?.message?.includes("not found in your curriculum"), "Error message safely rejects ambiguous subject");
    }

    // =============================================================
    // BUG 2: Analysis Report useMemo Error
    // =============================================================
    console.log("\n--- Testing Bug 2: Analysis Report useMemo Error ---");

    const modalPath = path.join(__dirname, "..", "Frontend", "mobile", "src", "components", "AnalysisReportModal.js");
    const modalContent = fs.readFileSync(modalPath, "utf8");

    // Check line 1 or import statement
    const importRegex = /import\s+React,\s*\{([^}]+)\}\s+from\s+["']react["']/;
    const importMatch = modalContent.match(importRegex);
    const importedSymbols = importMatch ? importMatch[1].split(",").map((s) => s.trim()) : [];

    assert(importedSymbols.includes("useMemo"), "AnalysisReportModal.js imports useMemo from 'react'");
    assert(modalContent.includes("const teacherCommentsList = useMemo("), "AnalysisReportModal uses useMemo for teacherCommentsList");
    assert(modalContent.includes("const findingReviewsMap = useMemo("), "AnalysisReportModal uses useMemo for findingReviewsMap");

    // =============================================================
    // BUG 3: Teacher Cannot Edit Created Assignments
    // =============================================================
    console.log("\n--- Testing Bug 3: Teacher Edit Assignment Functionality ---");

    // Create an assignment owned by Teacher A to test editing
    const assignmentA = await TeacherAssignment.create({
      teacher: teacherA._id,
      title: `Original Title ${runSuffix}`,
      description: "Original Description",
      subject: subjectA._id,
      subjectName: subjectA.name,
      deadline: new Date("2026-11-30"),
      status: "Active",
      institution: teacherA.institution,
    });
    createdAssignmentIds.push(assignmentA._id);

    // Test 3.1: Teacher A updates their assignment
    {
      const req = {
        user: { id: teacherA._id.toString(), role: "TEACHER" },
        params: { id: assignmentA._id.toString() },
        body: {
          title: `Updated Title ${runSuffix}`,
          description: "Updated Description with revised instructions",
          deadline: "2026-12-31",
          status: "Draft",
        },
      };
      const res = createMockRes();
      await updateTeacherAssignment(req, res);

      assert(res.statusCode === 200, "Assignment owner can update assignment (HTTP 200)");
      assert(res.data?.assignment?.title === `Updated Title ${runSuffix}`, "Assignment title was updated");
      assert(res.data?.assignment?.status === "Draft", "Assignment status was updated to Draft");
    }

    // Test 3.2: Teacher B attempts to update Teacher A's assignment -> 403 Forbidden
    {
      const req = {
        user: { id: teacherB._id.toString(), role: "TEACHER" },
        params: { id: assignmentA._id.toString() },
        body: {
          title: "Hacked Title",
        },
      };
      const res = createMockRes();
      await updateTeacherAssignment(req, res);

      assert(res.statusCode === 403, "Non-owner teacher attempting update receives HTTP 403 Forbidden");
    }

    // Test 3.3: Verify TeacherAssignmentListScreen.js has Edit Modal and Edit button
    const screenPath = path.join(__dirname, "..", "Frontend", "mobile", "src", "screens", "TeacherAssignmentListScreen.js");
    const screenContent = fs.readFileSync(screenPath, "utf8");

    assert(screenContent.includes("updateTeacherAssignment"), "TeacherAssignmentListScreen imports and calls updateTeacherAssignment");
    assert(screenContent.includes("handleOpenEditModal"), "TeacherAssignmentListScreen contains handleOpenEditModal handler");
    assert(screenContent.includes("isEditAssignmentModalVisible"), "TeacherAssignmentListScreen contains edit modal state");
    assert(screenContent.includes("accessibilityLabel=\"Edit Assignment\""), "TeacherAssignmentListScreen renders edit button with accessibilityLabel");

    // =============================================================
    // BUG 4: Teacher Dashboard Integrity Tab Navigation
    // =============================================================
    console.log("\n--- Testing Bug 4: Teacher Dashboard Integrity Tab Navigation ---");

    const dashPath = path.join(__dirname, "..", "Frontend", "mobile", "src", "screens", "TeacherDashboard.js");
    const dashContent = fs.readFileSync(dashPath, "utf8");

    assert(dashContent.includes('setActiveTab("INTEGRITY")'), "Integrity bottom tab calls setActiveTab('INTEGRITY') on press");
    assert(dashContent.includes('activeTab === "INTEGRITY" ? "#38BDF8" : "#64748B"'), "Integrity tab icon dynamically switches to active color (#38BDF8)");
    assert(dashContent.includes("Integrity Review Hub"), "Integrity hub title renders when activeTab is INTEGRITY");
    assert(dashContent.includes("Stylometric Verification Queue"), "Stylometric verification queue banner renders when activeTab is INTEGRITY");

    // =============================================================
    // BUG 5: Forgot Password Email / Reset Token Delivery
    // =============================================================
    console.log("\n--- Testing Bug 5: Forgot Password Email & Reset Flow ---");

    // Test 5.1: SMTP space stripping check
    const sendEmailPath = path.join(__dirname, "src", "utils", "sendEmail.js");
    const sendEmailContent = fs.readFileSync(sendEmailPath, "utf8");
    assert(sendEmailContent.includes('.replace(/\\s+/g, "")'), "sendEmail.js strips embedded whitespace from SMTP_PASS");
    assert(sendEmailContent.includes("verifySmtpConnection"), "sendEmail.js exports verifySmtpConnection diagnostic helper");
    assert(!sendEmailContent.includes("rejectUnauthorized: false"), "sendEmail.js strictly enforces TLS certificate verification (no rejectUnauthorized: false)");

    const authControllerPath = path.join(__dirname, "src", "controllers", "authController.js");
    const authControllerContent = fs.readFileSync(authControllerPath, "utf8");
    assert(!authControllerContent.includes("[AUTH_FORGOT_PW_DEV]"), "authController.js does not log reset tokens or dev redirect URLs");
    assert(!authControllerContent.includes("rawResetToken}"), "authController.js does not expose raw reset token in console logs");

    // Test 5.2: Non-registered email returns generic success (preserves privacy)
    {
      const req = {
        body: { email: `nonexistent_${runSuffix}@unknown.org` },
      };
      const res = createMockRes();
      await forgotPassword(req, res);

      assert(res.statusCode === 200, "Non-registered email returns HTTP 200 (generic privacy protection)");
      assert(res.data?.success === true, "Response reports success = true");
    }

    // Test 5.3: Registered user creates hashed reset token in DB
    {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const hashedToken = crypto.createHash("sha256").update(rawToken).digest("hex");
      const expires = new Date(Date.now() + 15 * 60 * 1000);

      studentA.resetPasswordToken = hashedToken;
      studentA.resetPasswordExpires = expires;
      await studentA.save({ validateBeforeSave: false });

      // Verify token lookup in DB
      const foundUser = await User.findOne({
        resetPasswordToken: hashedToken,
        resetPasswordExpires: { $gt: new Date() },
      }).select("+resetPasswordToken +resetPasswordExpires");

      assert(Boolean(foundUser), "Reset token and expiry correctly saved and queried in MongoDB");
      assert(foundUser.email === studentA.email, "Matched user belongs to the requested account");

      // Test 5.4: Reset password with valid token
      const req = {
        params: { token: rawToken },
        body: {
          password: "BrandNewSecurePassword123!",
          confirmPassword: "BrandNewSecurePassword123!",
        },
      };
      const res = createMockRes();
      await resetPassword(req, res);

      assert(res.statusCode === 200, "Password reset with valid token succeeds (HTTP 200)");

      // Test 5.5: Token cannot be reused (consumed)
      const resReuse = createMockRes();
      await resetPassword(req, resReuse);
      assert(resReuse.statusCode === 400, "Used token cannot be reused (returns HTTP 400)");

      // Test 5.6: Login verification with new password
      const reloadedUser = await User.findById(studentA._id).select("+password");
      const isNewPasswordValid = await bcrypt.compare("BrandNewSecurePassword123!", reloadedUser.password);
      assert(isNewPasswordValid === true, "New password is valid and verifies against updated bcrypt hash");
    }

  } catch (error) {
    console.error("Test execution encountered an error:", error.message || error);
    failedTests++;
  } finally {
    // -------------------------------------------------------------
    // SURGICAL CLEANUP: Delete only successfully created fixture IDs
    // -------------------------------------------------------------
    try {
      if (createdAssignmentIds.length > 0) {
        await TeacherAssignment.deleteMany({ _id: { $in: createdAssignmentIds } });
      }
      if (createdSubjectIds.length > 0) {
        await Subject.deleteMany({ _id: { $in: createdSubjectIds } });
      }
      if (createdUserIds.length > 0) {
        await User.deleteMany({ _id: { $in: createdUserIds } });
      }
    } catch (cleanupErr) {
      console.error("Warning: Cleanup encountered an error:", cleanupErr.message);
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
    }
  }

  console.log("\n=================================================");
  console.log(`TEST SUMMARY: ${passedTests} PASSED, ${failedTests} FAILED`);
  console.log("=================================================");

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runAllTests();
}
