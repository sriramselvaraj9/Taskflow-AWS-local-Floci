const path = require("path");

if (process.env.SKIP_DOTENV !== "true") {
  require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
}

// Published npm package @sri_ram188/shared-env-validator@1.0.1
const { checkEnvVariables } = require("@sri_ram188/shared-env-validator");

// Required frontend environment variables (no hardcoded secrets or values)
const requiredEnvVars = [
  "NEXT_PUBLIC_API_URL",
  "NEXT_PUBLIC_FILM_UI_URL",
  "NODE_ENV",
  "NEXTAUTH_URL",
  "NEXTAUTH_SECRET",
];

function runPreDeployment(env = process.env) {
  console.log("==================================================");
  console.log(" TaskFlow Frontend Pre-Deployment Gate");
  console.log("==================================================");
  console.log("[INFO] Validating environment variables using @sri_ram188/shared-env-validator (v1.0.1)...");

  // Validate presence, non-empty, and non-whitespace using published package
  const result = checkEnvVariables(env, requiredEnvVars);

  if (!result.valid) {
    console.error("[FAIL] Frontend environment validation failed: missing, empty, or whitespace-only variables.");
    if (require.main === module) {
      process.exit(1);
    }
    return false;
  }

  console.log("[PASS] All required frontend environment variables validated successfully.");
  console.log("==================================================");
  return true;
}

if (require.main === module) {
  const success = runPreDeployment();
  if (!success) {
    process.exit(1);
  }
}

module.exports = {
  requiredEnvVars,
  checkEnvVariables,
  validateEnvironment: runPreDeployment,
  runPreDeployment,
};
