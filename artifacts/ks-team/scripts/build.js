const { execSync } = require("child_process");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..");

console.log("Building Expo web export...");

try {
  execSync("pnpm exec expo export --platform web", {
    cwd: projectRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
    },
  });
  console.log("Web export completed successfully!");
} catch (error) {
  console.error("Build failed:", error.message);
  process.exit(1);
}
