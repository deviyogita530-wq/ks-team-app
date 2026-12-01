import { Router } from "express";
import { db } from "@workspace/db";
import { videosTable } from "@workspace/db/schema";
import { eq, desc, sql } from "drizzle-orm";

const router = Router();

router.get("/", async (req, res) => {
  const videos = await db.select().from(videosTable).orderBy(desc(videosTable.createdAt));
  res.json(videos);
});

router.post("/", async (req, res) => {
  const { title, description, videoPath, uploadedBy, uploadedByName } = req.body;
  if (!title || !videoPath || !uploadedBy || !uploadedByName) {
    res.status(400).json({ error: "Bad Request", message: "title, videoPath, uploadedBy and uploadedByName are required" });
    return;
  }
  const inserted = await db.insert(videosTable).values({
    title,
    description: description || "",
    videoPath,
    uploadedBy,
    uploadedByName,
  }).returning();
  res.status(201).json(inserted[0]);
});

router.post("/:id/like", async (req, res) => {
  const id = Number(req.params.id);
  const updated = await db
    .update(videosTable)
    .set({ likesCount: sql`${videosTable.likesCount} + 1` })
    .where(eq(videosTable.id, id))
    .returning();
  if (!updated.length) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  res.json({ likesCount: updated[0].likesCount });
});

router.post("/:id/unlike", async (req, res) => {
  const id = Number(req.params.id);
  const updated = await db
    .update(videosTable)
    .set({ likesCount: sql`GREATEST(${videosTable.likesCount} - 1, 0)` })
    .where(eq(videosTable.id, id))
    .returning();
  if (!updated.length) {
    res.status(404).json({ error: "Video not found" });
    return;
  }
  res.json({ likesCount: updated[0].likesCount });
});

router.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(videosTable).where(eq(videosTable.id, id));
  res.json({ success: true });
});

export default router;
