import { Router } from "express";
import { db } from "@workspace/db";
import { cartTable, productsTable } from "@workspace/db/schema";
import { eq, and } from "drizzle-orm";

const router = Router();

async function getCartWithProducts(userId: number) {
  const cartItems = await db.select().from(cartTable).where(eq(cartTable.userId, userId));
  
  const result = await Promise.all(cartItems.map(async (item) => {
    const products = await db.select().from(productsTable).where(eq(productsTable.id, item.productId)).limit(1);
    const product = products[0];
    return {
      id: item.id,
      userId: item.userId,
      productId: item.productId,
      quantity: item.quantity,
      product: product ? {
        id: product.id,
        name: product.name,
        description: product.description,
        price: parseFloat(product.price),
        discount: parseFloat(product.discount),
        category: product.category,
        createdAt: product.createdAt.toISOString(),
      } : null,
    };
  }));

  return result.filter(item => item.product !== null);
}

router.get("/", async (req, res) => {
  const userId = parseInt(req.query.userId as string);
  if (!userId) {
    res.status(400).json({ error: "Bad Request", message: "userId required" });
    return;
  }

  const cart = await getCartWithProducts(userId);
  res.json(cart);
});

router.post("/", async (req, res) => {
  const { userId, productId, quantity } = req.body;

  if (!userId || !productId) {
    res.status(400).json({ error: "Bad Request", message: "userId and productId required" });
    return;
  }

  const existing = await db.select().from(cartTable)
    .where(and(eq(cartTable.userId, userId), eq(cartTable.productId, productId)))
    .limit(1);

  if (existing.length) {
    const updated = await db.update(cartTable)
      .set({ quantity: existing[0].quantity + (quantity || 1) })
      .where(eq(cartTable.id, existing[0].id))
      .returning();
    
    const products = await db.select().from(productsTable).where(eq(productsTable.id, productId)).limit(1);
    const product = products[0];
    const item = updated[0];
    res.json({
      id: item.id,
      userId: item.userId,
      productId: item.productId,
      quantity: item.quantity,
      product: { id: product.id, name: product.name, description: product.description, price: parseFloat(product.price), discount: parseFloat(product.discount), category: product.category, createdAt: product.createdAt.toISOString() },
    });
    return;
  }

  const inserted = await db.insert(cartTable).values({
    userId,
    productId,
    quantity: quantity || 1,
  }).returning();

  const products = await db.select().from(productsTable).where(eq(productsTable.id, productId)).limit(1);
  const product = products[0];
  const item = inserted[0];
  res.json({
    id: item.id,
    userId: item.userId,
    productId: item.productId,
    quantity: item.quantity,
    product: { id: product.id, name: product.name, description: product.description, price: parseFloat(product.price), discount: parseFloat(product.discount), category: product.category, createdAt: product.createdAt.toISOString() },
  });
});

router.put("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const { quantity } = req.body;

  const updated = await db.update(cartTable)
    .set({ quantity })
    .where(eq(cartTable.id, id))
    .returning();

  if (!updated.length) {
    res.status(404).json({ error: "Not Found", message: "Cart item not found" });
    return;
  }

  const item = updated[0];
  const products = await db.select().from(productsTable).where(eq(productsTable.id, item.productId)).limit(1);
  const product = products[0];
  res.json({
    id: item.id,
    userId: item.userId,
    productId: item.productId,
    quantity: item.quantity,
    product: { id: product.id, name: product.name, description: product.description, price: parseFloat(product.price), discount: parseFloat(product.discount), category: product.category, createdAt: product.createdAt.toISOString() },
  });
});

router.delete("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  await db.delete(cartTable).where(eq(cartTable.id, id));
  res.json({ success: true, message: "Item removed from cart" });
});

export default router;
