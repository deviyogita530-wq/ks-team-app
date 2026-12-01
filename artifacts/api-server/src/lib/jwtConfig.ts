import crypto from "crypto";

if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
  console.warn("[SECURITY] JWT_SECRET not set in production. Using derived secret. Set JWT_SECRET env var for security.");
}

const JWT_SECRET = process.env.JWT_SECRET || crypto.createHash("sha256").update("ksteam_jwt_secret_2024_" + (process.env.REPL_ID || "dev")).digest("hex");

export { JWT_SECRET };
