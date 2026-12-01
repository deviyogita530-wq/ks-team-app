import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable } from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../lib/jwtConfig";

const router = Router();

const ADMIN_CREDENTIALS: Record<string, { password: string; name: string }> = {
  himanshu: { password: "ksteam", name: "Himanshu Sharma" },
  ashish: { password: "ksteam", name: "Ashish Kumawat" },
  aarush: { password: "ksteam", name: "Aarush Kumawat" },
};

function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password + "ksteam_salt_2024").digest("hex");
}

function generateToken(userId: number, role: string): string {
  return jwt.sign({ userId, role }, JWT_SECRET, { expiresIn: "30d" });
}

router.post("/login", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    res.status(400).json({ error: "Bad Request", message: "Username and password required" });
    return;
  }

  const adminCreds = ADMIN_CREDENTIALS[username.toLowerCase()];
  if (adminCreds && adminCreds.password === password) {
    let adminUser = await db.select().from(usersTable).where(eq(usersTable.username, username.toLowerCase())).limit(1);
    
    if (!adminUser.length) {
      try {
        const inserted = await db.insert(usersTable).values({
          username: username.toLowerCase(),
          email: `${username.toLowerCase()}@ksteam.in`,
          name: adminCreds.name,
          password: hashPassword(password),
          role: "admin",
        }).returning();
        adminUser = inserted;
      } catch {
        adminUser = await db.select().from(usersTable).where(eq(usersTable.username, username.toLowerCase())).limit(1);
      }
    }

    if (!adminUser.length) {
      res.status(500).json({ error: "Failed to create admin user" });
      return;
    }

    const user = adminUser[0];
    const token = generateToken(user.id, "admin");
    res.json({
      token,
      user: { id: user.id, username: user.username, email: user.email, name: user.name, role: user.role, profilePhoto: user.profilePhoto ?? null },
    });
    return;
  }

  const users = await db.select().from(usersTable).where(eq(usersTable.username, username.toLowerCase())).limit(1);
  if (!users.length) {
    res.status(401).json({ error: "Unauthorized", message: "Invalid credentials" });
    return;
  }

  const user = users[0];
  if (user.password !== hashPassword(password)) {
    res.status(401).json({ error: "Unauthorized", message: "Invalid credentials" });
    return;
  }

  const token = generateToken(user.id, user.role);
  res.json({
    token,
    user: { id: user.id, username: user.username, email: user.email, name: user.name, role: user.role, profilePhoto: user.profilePhoto ?? null },
  });
});

router.post("/register", async (req, res) => {
  const { username, email, password, name } = req.body;

  if (!username || !email || !password || !name) {
    res.status(400).json({ error: "Bad Request", message: "All fields required" });
    return;
  }

  if (ADMIN_CREDENTIALS[username.toLowerCase()]) {
    res.status(400).json({ error: "Bad Request", message: "Username not available" });
    return;
  }

  const existing = await db.select().from(usersTable).where(eq(usersTable.username, username.toLowerCase())).limit(1);
  if (existing.length) {
    res.status(400).json({ error: "Bad Request", message: "Username already taken" });
    return;
  }

  const inserted = await db.insert(usersTable).values({
    username: username.toLowerCase(),
    email,
    name,
    password: hashPassword(password),
    role: "client",
  }).returning();

  const user = inserted[0];
  const token = generateToken(user.id, "client");
  res.status(201).json({
    token,
    user: { id: user.id, username: user.username, email: user.email, name: user.name, role: user.role, profilePhoto: user.profilePhoto ?? null },
  });
});

router.get("/admin-profiles", async (_req, res) => {
  const admins = await db.select({
    username: usersTable.username,
    name: usersTable.name,
    profilePhoto: usersTable.profilePhoto,
  }).from(usersTable).where(eq(usersTable.role, "admin"));
  res.json(admins.map(a => ({
    username: a.username,
    name: a.name,
    profilePhoto: a.profilePhoto ?? null,
  })));
});

export default router;
