import { Router } from "express";
import { db } from "@workspace/db";
import { productsTable, productRatingsTable } from "@workspace/db/schema";
import { eq, and, sql } from "drizzle-orm";

const router = Router();

function formatProduct(p: any) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price: parseFloat(p.price),
    discount: parseFloat(p.discount),
    category: p.category,
    imageUrl: p.imageUrl || null,
    createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
  };
}

router.get("/", async (req, res) => {
  const { category, search, sort } = req.query;
  let results = await db.select().from(productsTable);
  if (category && category !== "All") results = results.filter(p => p.category === category);
  if (search) {
    const s = (search as string).toLowerCase();
    results = results.filter(p => p.name.toLowerCase().includes(s) || p.description.toLowerCase().includes(s));
  }
  if (sort === "price_asc") results.sort((a, b) => parseFloat(a.price) - parseFloat(b.price));
  else if (sort === "price_desc") results.sort((a, b) => parseFloat(b.price) - parseFloat(a.price));
  res.json(results.map(formatProduct));
});

router.get("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const rows = await db.select().from(productsTable).where(eq(productsTable.id, id)).limit(1);
  if (!rows.length) { res.status(404).json({ error: "Not Found" }); return; }
  res.json(formatProduct(rows[0]));
});

router.post("/", async (req, res) => {
  const { name, description, price, discount, category, imageUrl } = req.body;
  if (!name || !description || price === undefined || !category) {
    res.status(400).json({ error: "Bad Request", message: "All fields required" }); return;
  }
  const inserted = await db.insert(productsTable).values({
    name, description, price: price.toString(), discount: (discount || 0).toString(), category,
    imageUrl: imageUrl || null,
  }).returning();
  res.status(201).json(formatProduct(inserted[0]));
});

router.put("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const { name, description, price, discount, category, imageUrl } = req.body;
  const updated = await db.update(productsTable)
    .set({ name, description, price: price.toString(), discount: (discount || 0).toString(), category, imageUrl: imageUrl ?? null })
    .where(eq(productsTable.id, id)).returning();
  if (!updated.length) { res.status(404).json({ error: "Not Found" }); return; }
  res.json(formatProduct(updated[0]));
});

router.delete("/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const refs: any = await db.execute(sql`
      SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.contype = 'f' AND c.confrelid = 'products'::regclass
    `);
    for (const r of (refs.rows || refs || [])) {
      try { await db.execute(sql.raw(`DELETE FROM ${r.tbl} WHERE "${r.col}" = ${id}`)); } catch {}
    }
    try { await db.execute(sql`DELETE FROM ks_product_files WHERE product_id = ${id}`); } catch {}
    await db.delete(productsTable).where(eq(productsTable.id, id));
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.cause?.message || e?.message || "Delete failed" });
  }
});

router.get("/:id/rating", async (req, res) => {
  const productId = parseInt(req.params.id);
  const userId = req.query.userId ? parseInt(req.query.userId as string) : null;

  const ratings = await db.select().from(productRatingsTable).where(eq(productRatingsTable.productId, productId));
  const count = ratings.length;
  const avg = count > 0 ? ratings.reduce((s, r) => s + r.rating, 0) / count : 0;
  let userRating = 0;
  if (userId) {
    const ur = ratings.find(r => r.userId === userId);
    userRating = ur?.rating ?? 0;
  }
  res.json({ average: parseFloat(avg.toFixed(1)), count, userRating });
});

router.post("/:id/rate", async (req, res) => {
  const productId = parseInt(req.params.id);
  const { userId, rating } = req.body;
  if (!userId || !rating || rating < 1 || rating > 5) {
    res.status(400).json({ error: "Bad Request", message: "userId and rating (1-5) required" }); return;
  }
  const existing = await db.select().from(productRatingsTable)
    .where(and(eq(productRatingsTable.productId, productId), eq(productRatingsTable.userId, userId))).limit(1);
  if (existing.length) {
    await db.update(productRatingsTable).set({ rating }).where(eq(productRatingsTable.id, existing[0].id));
  } else {
    await db.insert(productRatingsTable).values({ productId, userId, rating });
  }
  const all = await db.select().from(productRatingsTable).where(eq(productRatingsTable.productId, productId));
  const avg = all.reduce((s, r) => s + r.rating, 0) / all.length;
  res.json({ average: parseFloat(avg.toFixed(1)), count: all.length, userRating: rating });
});

export default router;
