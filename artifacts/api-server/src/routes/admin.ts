import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable, productsTable, cartTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const router = Router();

router.get("/stats", async (_req, res) => {
  const users = await db.select().from(usersTable);
  const products = await db.select().from(productsTable);
  const cartItems = await db.select().from(cartTable);

  const totalUsers = users.filter(u => u.role === "client").length;
  const totalProducts = products.length;
  const totalOrders = cartItems.length;

  res.json({
    totalUsers,
    totalProducts,
    totalOrders,
    recentActivity: [
      { label: "Users", count: totalUsers },
      { label: "Products", count: totalProducts },
      { label: "Cart Items", count: totalOrders },
    ],
  });
});

router.get("/users", async (_req, res) => {
  const users = await db.select().from(usersTable).where(eq(usersTable.role, "client"));
  res.json(users.map(u => ({
    id: u.id,
    username: u.username,
    email: u.email,
    name: u.name,
    role: u.role,
    profilePhoto: u.profilePhoto ?? null,
    createdAt: u.createdAt instanceof Date ? u.createdAt.toISOString() : u.createdAt,
  })));
});

router.delete("/users/:id", async (req, res) => {
  const id = Number(req.params.id);
  const rows = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!rows.length) { res.status(404).json({ error: "Not Found" }); return; }
  if (rows[0].role === "admin") {
    res.status(403).json({ error: "Forbidden", message: "Cannot delete admin users" }); return;
  }
  await db.delete(cartTable).where(eq(cartTable.userId, id));
  await db.delete(usersTable).where(eq(usersTable.id, id));
  res.json({ success: true });
});

export default router;
