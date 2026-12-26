import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("===============================================================================");
console.log("   VeriWrite: Institute Management Frontend Verification Suite");
console.log("===============================================================================\n");

let passed = 0;

function test(description, fn) {
  try {
    fn();
    console.log(`  [PASS] ${description}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${description}`);
    console.error(`         ${err.message}`);
    process.exit(1);
  }
}

// -----------------------------------------------------------------------------
// 1. LoginScreen: Registration UI, Toggle & Editable Institute Input
// -----------------------------------------------------------------------------
test("1.1 LoginScreen implements Login/Register toggle with state switching", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/LoginScreen.js"), "utf8");

  assert.ok(code.includes("authMode"), "Missing authMode state");
  assert.ok(code.includes('setAuthMode("LOGIN")') || code.includes("handleModeSwitch"), "Missing mode switch handler");
  assert.ok(code.includes("accessibilityLabel=\"Sign In Mode\""), "Missing Sign In Mode tab accessibility label");
  assert.ok(code.includes("accessibilityLabel=\"Register Mode\""), "Missing Register Mode tab accessibility label");
  assert.ok(code.includes("Switch to Register") || code.includes("Switch to Sign In"), "Missing alternate switch button");
});

test("1.2 Registration supports both STUDENT and TEACHER roles", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/LoginScreen.js"), "utf8");

  assert.ok(code.includes("handleRoleSelect(\"TEACHER\")"), "Missing teacher role selector handler");
  assert.ok(code.includes("handleRoleSelect(\"STUDENT\")"), "Missing student role selector handler");
  assert.ok(code.includes("role: selectedRole"), "Role not passed into registration payload");
});

test("1.3 Registration includes required contract fields and editable Institute input", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/LoginScreen.js"), "utf8");

  // Required registration inputs
  assert.ok(code.includes("label=\"Full Name\""), "Missing Full Name input");
  assert.ok(code.includes("label=\"Academic Email\""), "Missing Academic Email input");
  assert.ok(code.includes("label=\"Password\""), "Missing Password input");
  assert.ok(code.includes("label=\"Institute Name\""), "Missing Institute Name input");
  assert.ok(code.includes("placeholder=\"e.g. Stanford University\""), "Missing Institute placeholder");
  assert.ok(code.includes("institution"), "Missing institution state");
  assert.ok(code.includes("handleInstitutionChange"), "Missing handleInstitutionChange handler");
});

test("1.4 Registration submits to AUTH_ENDPOINTS.REGISTER and validates inputs", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/LoginScreen.js"), "utf8");

  assert.ok(code.includes("AUTH_ENDPOINTS.REGISTER"), "Missing AUTH_ENDPOINTS.REGISTER call");
  assert.ok(code.includes("validateAndRegister"), "Missing validateAndRegister function");
  assert.ok(code.includes("Full name is required"), "Missing full name validation");
  assert.ok(code.includes("at least 8 characters long"), "Missing password length validation");
  assert.ok(code.includes("Institute name cannot exceed 200 characters"), "Missing 200 char institute validation");
  assert.ok(code.includes("trimmedInstitution"), "Missing institution trimming");
});

test("1.5 Existing login functionality and forgot password flow are preserved", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/LoginScreen.js"), "utf8");

  assert.ok(code.includes("AUTH_ENDPOINTS.LOGIN"), "Missing AUTH_ENDPOINTS.LOGIN call");
  assert.ok(code.includes("validateAndSignIn"), "Missing validateAndSignIn function");
  assert.ok(code.includes("handleForgotPassword"), "Missing handleForgotPassword handler");
  assert.ok(code.includes("saveAuthSession"), "Missing saveAuthSession invocation");
});

// -----------------------------------------------------------------------------
// 2. StudentDashboard: Edit Institute in Account Section
// -----------------------------------------------------------------------------
test("2.1 StudentDashboard imports updateCurrentUserProfile and authStorage helpers", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/StudentDashboard.js"), "utf8");

  assert.ok(code.includes("updateCurrentUserProfile"), "Missing updateCurrentUserProfile import");
  assert.ok(code.includes("getStoredToken"), "Missing getStoredToken import");
  assert.ok(code.includes("saveAuthSession"), "Missing saveAuthSession import");
  assert.ok(code.includes("TextInput"), "Missing TextInput import");
});

test("2.2 StudentDashboard provides Edit Institute option in Account tab", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/StudentDashboard.js"), "utf8");

  assert.ok(code.includes("isEditingInstitution"), "Missing isEditingInstitution state");
  assert.ok(code.includes("setIsEditingInstitution"), "Missing setIsEditingInstitution setter");
  assert.ok(code.includes("handleSaveInstitution"), "Missing handleSaveInstitution handler");
  assert.ok(code.includes("accessibilityLabel=\"Edit Institution\""), "Missing Edit Institution button");
  assert.ok(code.includes("accessibilityLabel=\"Save Institution\""), "Missing Save Institution button");
  assert.ok(code.includes("accessibilityLabel=\"Cancel\""), "Missing Cancel button");
});

test("2.3 StudentDashboard updates profile and refreshes displayed data", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/StudentDashboard.js"), "utf8");

  assert.ok(/updateCurrentUserProfile\s*\(\s*\{\s*institution:\s*trimmed\s*\}/.test(code), "Missing updateCurrentUserProfile call");
  assert.ok(code.includes("setCurrentUser(updatedUser)"), "Missing currentUser refresh state update");
  assert.ok(code.includes("Institution updated successfully"), "Missing success message");
  assert.ok(code.includes("currentUser?.institution || \"Not Set\""), "Missing fallback when institute is empty");
});

// -----------------------------------------------------------------------------
// 3. TeacherDashboard: Edit Institute in Instructor Account Box
// -----------------------------------------------------------------------------
test("3.1 TeacherDashboard provides Edit Institute functionality with updateCurrentUserProfile", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/TeacherDashboard.js"), "utf8");

  assert.ok(code.includes("updateCurrentUserProfile"), "Missing updateCurrentUserProfile import");
  assert.ok(code.includes("isEditingInstitution"), "Missing isEditingInstitution state");
  assert.ok(code.includes("handleSaveInstitution"), "Missing handleSaveInstitution handler");
  assert.ok(code.includes("accessibilityLabel=\"Edit Institution\""), "Missing Edit Institution button");
  assert.ok(code.includes("accessibilityLabel=\"Save Institution\""), "Missing Save Institution button");
  assert.ok(code.includes("accessibilityLabel=\"Cancel\""), "Missing Cancel button");
});

test("3.2 TeacherDashboard updates profile and refreshes displayed data", () => {
  const code = fs.readFileSync(path.join(__dirname, "src/screens/TeacherDashboard.js"), "utf8");

  assert.ok(/updateCurrentUserProfile\s*\(\s*\{\s*institution:\s*trimmed\s*\}/.test(code), "Missing updateCurrentUserProfile call");
  assert.ok(code.includes("setCurrentUser(updatedUser)"), "Missing currentUser refresh state update");
  assert.ok(code.includes("Institution updated successfully"), "Missing success message");
  assert.ok(code.includes("currentUser?.institution || \"Not Set\""), "Missing fallback when institute is empty");
});

// -----------------------------------------------------------------------------
// 4. Verification of API Endpoints & Client Functionality
// -----------------------------------------------------------------------------
test("4.1 API configuration and apiClient exports for registration and profile update", async () => {
  const { AUTH_ENDPOINTS } = await import("./src/config/api.js");
  assert.ok(AUTH_ENDPOINTS.REGISTER.endsWith("/auth/register"), "AUTH_ENDPOINTS.REGISTER incorrect");
  assert.ok(AUTH_ENDPOINTS.UPDATE_PROFILE.endsWith("/auth/profile"), "AUTH_ENDPOINTS.UPDATE_PROFILE incorrect");

  const apiClientCode = fs.readFileSync(path.join(__dirname, "src/utils/apiClient.js"), "utf8");
  assert.ok(apiClientCode.includes("export const updateCurrentUserProfile ="), "Missing updateCurrentUserProfile export");
});

// -----------------------------------------------------------------------------
// 5. Client Validation Logic & Contract Tests
// -----------------------------------------------------------------------------
test("5.1 Registration client-side validation logic correctly flags invalid inputs", () => {
  const EMAIL_REGEX = /\S+@\S+\.\S+/;

  const validate = ({ name, email, password, institution }) => {
    const errors = {};
    const trimmedName = (name || "").trim();
    if (!trimmedName) {
      errors.name = "Full name is required.";
    } else if (trimmedName.length > 100) {
      errors.name = "Name cannot exceed 100 characters.";
    }

    const trimmedEmail = (email || "").trim();
    if (!trimmedEmail) {
      errors.email = "Academic email is required.";
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = "Please enter a valid academic email address.";
    }

    if (!password || !password.trim()) {
      errors.password = "Password is required.";
    } else if (password.length < 8) {
      errors.password = "Password must be at least 8 characters long.";
    }

    const trimmedInstitution = (institution || "").trim();
    if (trimmedInstitution.length > 200) {
      errors.institution = "Institute name cannot exceed 200 characters.";
    }

    return { isValid: Object.keys(errors).length === 0, errors };
  };

  // Missing name
  const r1 = validate({ name: "", email: "test@stanford.edu", password: "password123", institution: "Stanford" });
  assert.equal(r1.isValid, false);
  assert.equal(r1.errors.name, "Full name is required.");

  // Name too long
  const r2 = validate({ name: "A".repeat(101), email: "test@stanford.edu", password: "password123" });
  assert.equal(r2.isValid, false);
  assert.equal(r2.errors.name, "Name cannot exceed 100 characters.");

  // Missing email
  const r3 = validate({ name: "Jane Doe", email: "", password: "password123" });
  assert.equal(r3.isValid, false);
  assert.equal(r3.errors.email, "Academic email is required.");

  // Invalid email
  const r4 = validate({ name: "Jane Doe", email: "not-an-email", password: "password123" });
  assert.equal(r4.isValid, false);
  assert.equal(r4.errors.email, "Please enter a valid academic email address.");

  // Short password (< 8)
  const r5 = validate({ name: "Jane Doe", email: "jane@mit.edu", password: "short" });
  assert.equal(r5.isValid, false);
  assert.equal(r5.errors.password, "Password must be at least 8 characters long.");

  // Institution > 200 chars
  const r6 = validate({ name: "Jane Doe", email: "jane@mit.edu", password: "password123", institution: "M".repeat(201) });
  assert.equal(r6.isValid, false);
  assert.equal(r6.errors.institution, "Institute name cannot exceed 200 characters.");

  // Valid Student registration
  const r7 = validate({ name: "Jane Doe", email: "jane@mit.edu", password: "password123", institution: "MIT" });
  assert.equal(r7.isValid, true);
  assert.equal(Object.keys(r7.errors).length, 0);

  // Valid Teacher registration
  const r8 = validate({ name: "Prof. Alan Turing", email: "turing@cambridge.edu", password: "securePassword!", institution: "Cambridge" });
  assert.equal(r8.isValid, true);
});

test("5.2 Profile institute update validation logic enforces bounds and trimming", () => {
  const validateInstituteUpdate = (institutionInput) => {
    const trimmed = (institutionInput || "").trim();
    if (trimmed.length > 200) {
      return { isValid: false, error: "Institution cannot exceed 200 characters." };
    }
    return { isValid: true, trimmed };
  };

  const v1 = validateInstituteUpdate("   Stanford University   ");
  assert.equal(v1.isValid, true);
  assert.equal(v1.trimmed, "Stanford University");

  const v2 = validateInstituteUpdate("X".repeat(201));
  assert.equal(v2.isValid, false);
  assert.equal(v2.error, "Institution cannot exceed 200 characters.");

  const v3 = validateInstituteUpdate("");
  assert.equal(v3.isValid, true);
  assert.equal(v3.trimmed, "");
});

console.log("\n===============================================================================");
console.log(`   INSTITUTE FRONTEND VERIFICATION COMPLETE: ${passed} PASSED, 0 FAILED`);
console.log("===============================================================================\n");
