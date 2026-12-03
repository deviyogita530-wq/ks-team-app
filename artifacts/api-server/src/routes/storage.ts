import { Router, type IRouter, type Request, type Response } from "express";
import { ObjectStorageService, ObjectNotFoundError } from "../lib/objectStorage";

const router: IRouter = Router();
const objectStorageService = new ObjectStorageService();

router.post("/storage/uploads/request-url", async (req: Request, res: Response) => {
  const { name, size, contentType } = req.body;
  if (!name || !contentType) {
    res.status(400).json({ error: "Missing required fields: name, contentType" });
    return;
  }
  try {
    const { uploadURL, objectPath } = await objectStorageService.getObjectEntityUploadURL(name);
    res.json({ uploadURL, objectPath });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to generate upload URL", message: err.message });
  }
});

router.get("/storage/objects/*path", async (req: Request, res: Response) => {
  const rawPath = (req.params as any).path;
  const cleanPath = Array.isArray(rawPath) ? rawPath.join("/") : String(rawPath || "");
  const objectPath = `/objects/${cleanPath}`;
  try {
    const signedUrl = await objectStorageService.getObjectEntityDownloadURL(objectPath);
    res.redirect(302, signedUrl);
  } catch (err: any) {
    if (err instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Not found" });
    } else {
      res.status(500).json({ error: "Storage error", message: err.message });
    }
  }
});

router.get("/storage/resolve-url", async (req: Request, res: Response) => {
  const objectPath = req.query.path as string;
  if (!objectPath || !objectPath.startsWith("/objects/")) {
    res.status(400).json({ error: "Missing or invalid 'path' query parameter" });
    return;
  }
  try {
    const signedUrl = await objectStorageService.getObjectEntityDownloadURL(objectPath);
    res.json({ url: signedUrl });
  } catch (err: any) {
    if (err instanceof ObjectNotFoundError) {
      res.status(404).json({ error: "Not found" });
    } else {
      res.status(500).json({ error: "Storage error", message: err.message });
    }
  }
});

router.post("/storage/resolve-urls", async (req: Request, res: Response) => {
  const { paths } = req.body;
  if (!Array.isArray(paths) || paths.length === 0) {
    res.status(400).json({ error: "Missing 'paths' array" });
    return;
  }
  const limitedPaths = paths.slice(0, 20);
  const results: Record<string, string | null> = {};
  await Promise.all(
    limitedPaths.map(async (p: string) => {
      if (!p || !p.startsWith("/objects/")) { results[p] = null; return; }
      try {
        results[p] = await objectStorageService.getObjectEntityDownloadURL(p);
      } catch {
        results[p] = null;
      }
    })
  );
  res.json({ urls: results });
});

export default router;
