import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router = Router();

router.put("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const { name, profilePhoto, email } = req.body;

  if (!name?.trim()) {
    res.status(400).json({ error: "Bad Request", message: "Name is required" });
    return;
  }

  const updates: Record<string, any> = { name: name.trim() };
  if (profilePhoto !== undefined) updates.profilePhoto = profilePhoto;
  if (email?.trim()) updates.email = email.trim();

  const updated = await db
    .update(usersTable)
    .set(updates)
    .where(eq(usersTable.id, id))
    .returning();

  if (!updated.length) {
    res.status(404).json({ error: "Not Found", message: "User not found" });
    return;
  }

  const u = updated[0];
  res.json({
    id: u.id,
    username: u.username,
    email: u.email,
    name: u.name,
    role: u.role,
    profilePhoto: u.profilePhoto ?? null,
  });
});

router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  const users = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!users.length) {
    res.status(404).json({ error: "Not Found", message: "User not found" });
    return;
  }
  const u = users[0];
  res.json({
    id: u.id,
    username: u.username,
    email: u.email,
    name: u.name,
    role: u.role,
    profilePhoto: u.profilePhoto ?? null,
  });
});

export default router;
