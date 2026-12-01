import { Router } from "express";
import { db } from "@workspace/db";
import { applicationsTable } from "@workspace/db/schema";
import { eq, desc, sql } from "drizzle-orm";
import { requireAuth } from "../lib/authMiddleware";
import { ObjectStorageService } from "../lib/objectStorage";

const router = Router();
const objectStorageService = new ObjectStorageService();

router.get("/", async (req, res) => {
  const apps = await db.select().from(applicationsTable).orderBy(desc(applicationsTable.createdAt));
  res.json(apps);
});

router.get("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const rows = await db.select().from(applicationsTable).where(eq(applicationsTable.id, id)).limit(1);
  if (!rows.length) { res.status(404).json({ error: "Not Found" }); return; }
  res.json(rows[0]);
});

router.post("/", requireAuth, async (req, res) => {
  const authUser = req.authUser!;
  if (!authUser.isAdmin) {
    res.status(403).json({ error: "Only admins can add applications" });
    return;
  }
  const { name, description, logoPath, apkPath, apkSize } = req.body;
  if (!name || !apkPath) {
    res.status(400).json({ error: "Bad Request", message: "name and apkPath required" });
    return;
  }
  const inserted = await db.insert(applicationsTable).values({
    name,
    description: description || "",
    logoPath: logoPath || null,
    apkPath,
    apkSize: apkSize || 0,
    uploadedBy: authUser.username,
  }).returning();
  res.status(201).json(inserted[0]);
});

router.delete("/:id", requireAuth, async (req, res) => {
  const authUser = req.authUser!;
  if (!authUser.isAdmin) {
    res.status(403).json({ error: "Only admins can delete applications" });
    return;
  }
  const id = parseInt(req.params.id);
  await db.delete(applicationsTable).where(eq(applicationsTable.id, id));
  res.json({ success: true });
});

router.post("/:id/download", async (req, res) => {
  const id = parseInt(req.params.id);
  await db.update(applicationsTable)
    .set({ downloadCount: sql`${applicationsTable.downloadCount} + 1` })
    .where(eq(applicationsTable.id, id));
  res.json({ success: true });
});

router.get("/:id/download-apk", async (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid application ID" }); return; }
  const rows = await db.select().from(applicationsTable).where(eq(applicationsTable.id, id)).limit(1);
  if (!rows.length) { res.status(404).json({ error: "Not Found" }); return; }
  const app = rows[0];
  if (!app.apkPath) { res.status(404).json({ error: "No APK file" }); return; }
  try {
    const signedUrl = await objectStorageService.getObjectEntityDownloadURL(app.apkPath);
    const fileName = `${app.name.replace(/[^a-zA-Z0-9._-]/g, "_")}.apk`;
    res.setHeader("Content-Type", "application/vnd.android.package-archive");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    const upstream = await fetch(signedUrl);
    if (!upstream.ok) { res.status(502).json({ error: "Failed to fetch APK" }); return; }
    if (upstream.headers.get("content-length")) {
      res.setHeader("Content-Length", upstream.headers.get("content-length")!);
    }
    const reader = upstream.body?.getReader();
    if (!reader) { res.status(502).json({ error: "No body" }); return; }
    res.on("close", () => { reader.cancel().catch(() => {}); });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.writable) break;
      res.write(value);
    }
    res.end();
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: "Download failed", message: err.message });
    } else {
      res.end();
    }
  }
});

export default router;
