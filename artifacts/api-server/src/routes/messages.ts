import { Router } from "express";
import { db } from "@workspace/db";
import { conversationsTable, messagesTable, usersTable } from "@workspace/db/schema";
import { eq, or, and, desc, sql, ne, isNull } from "drizzle-orm";
import { requireAuth } from "../lib/authMiddleware";

const router = Router();

router.get("/conversations", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const convos = await db
    .select()
    .from(conversationsTable)
    .where(
      or(
        eq(conversationsTable.participant1Id, userId),
        eq(conversationsTable.participant2Id, userId)
      )
    )
    .orderBy(desc(conversationsTable.lastMessageAt));

  const results = await Promise.all(
    convos.map(async (c) => {
      const otherId = c.participant1Id === userId ? c.participant2Id : c.participant1Id;
      const [otherUser] = await db
        .select({
          id: usersTable.id,
          username: usersTable.username,
          name: usersTable.name,
          role: usersTable.role,
          profilePhoto: usersTable.profilePhoto,
        })
        .from(usersTable)
        .where(eq(usersTable.id, otherId))
        .limit(1);

      const [unread] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(messagesTable)
        .where(
          and(
            eq(messagesTable.conversationId, c.id),
            eq(messagesTable.isRead, false),
            ne(messagesTable.senderId, userId),
            isNull(messagesTable.deletedAt)
          )
        );

      return {
        id: c.id,
        otherUser: otherUser || null,
        lastMessageText: c.lastMessageText,
        lastMessageAt: c.lastMessageAt,
        unreadCount: unread?.count ?? 0,
        createdAt: c.createdAt,
      };
    })
  );

  res.json(results);
});

router.post("/conversations", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const { otherUserId } = req.body;
  if (!otherUserId || otherUserId === userId) {
    res.status(400).json({ error: "Valid otherUserId required" });
    return;
  }

  const [otherUser] = await db
    .select({ id: usersTable.id, role: usersTable.role })
    .from(usersTable)
    .where(eq(usersTable.id, otherUserId))
    .limit(1);

  if (!otherUser) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  if (!req.authUser!.isAdmin && otherUser.role !== "admin") {
    res.status(403).json({ error: "Non-admin users can only message admins" });
    return;
  }

  const existing = await db
    .select()
    .from(conversationsTable)
    .where(
      or(
        and(
          eq(conversationsTable.participant1Id, userId),
          eq(conversationsTable.participant2Id, otherUserId)
        ),
        and(
          eq(conversationsTable.participant1Id, otherUserId),
          eq(conversationsTable.participant2Id, userId)
        )
      )
    )
    .limit(1);

  if (existing.length > 0) {
    res.json(existing[0]);
    return;
  }

  const [convo] = await db
    .insert(conversationsTable)
    .values({ participant1Id: userId, participant2Id: otherUserId })
    .returning();

  res.json(convo);
});

router.get("/conversations/:id/messages", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const convoId = Number(req.params.id);
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const before = req.query.before ? Number(req.query.before) : undefined;

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, convoId))
    .limit(1);

  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (convo.participant1Id !== userId && convo.participant2Id !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  const conditions = [
    eq(messagesTable.conversationId, convoId),
    isNull(messagesTable.deletedAt),
  ];
  if (before) {
    conditions.push(sql`${messagesTable.id} < ${before}`);
  }

  const messages = await db
    .select()
    .from(messagesTable)
    .where(and(...conditions))
    .orderBy(desc(messagesTable.createdAt))
    .limit(limit);

  res.json(messages.reverse());
});

router.post("/conversations/:id/messages", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const convoId = Number(req.params.id);
  const { text, imageUrl } = req.body;

  if (!text?.trim() && !imageUrl) {
    res.status(400).json({ error: "Message text or image required" });
    return;
  }

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, convoId))
    .limit(1);

  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (convo.participant1Id !== userId && convo.participant2Id !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  const msgText = text?.trim() || "";
  const [message] = await db
    .insert(messagesTable)
    .values({
      conversationId: convoId,
      senderId: userId,
      text: msgText,
      imageUrl: imageUrl || null,
    })
    .returning();

  const previewText = imageUrl ? (msgText || "📷 Photo") : msgText;
  await db
    .update(conversationsTable)
    .set({ lastMessageText: previewText, lastMessageAt: new Date() })
    .where(eq(conversationsTable.id, convoId));

  res.json(message);
});

router.delete("/conversations/:id/messages/:msgId", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const convoId = Number(req.params.id);
  const msgId = Number(req.params.msgId);

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, convoId))
    .limit(1);

  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (convo.participant1Id !== userId && convo.participant2Id !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  const [msg] = await db
    .select()
    .from(messagesTable)
    .where(
      and(
        eq(messagesTable.id, msgId),
        eq(messagesTable.conversationId, convoId),
        eq(messagesTable.senderId, userId),
        isNull(messagesTable.deletedAt)
      )
    )
    .limit(1);

  if (!msg) {
    res.status(404).json({ error: "Message not found or already deleted" });
    return;
  }

  await db
    .update(messagesTable)
    .set({ deletedAt: new Date() })
    .where(eq(messagesTable.id, msgId));

  const [lastMsg] = await db
    .select()
    .from(messagesTable)
    .where(
      and(
        eq(messagesTable.conversationId, convoId),
        isNull(messagesTable.deletedAt)
      )
    )
    .orderBy(desc(messagesTable.createdAt))
    .limit(1);

  await db
    .update(conversationsTable)
    .set({
      lastMessageText: lastMsg?.text || lastMsg?.imageUrl ? (lastMsg?.imageUrl ? "📷 Photo" : lastMsg?.text) : null,
      lastMessageAt: lastMsg?.createdAt || null,
    })
    .where(eq(conversationsTable.id, convoId));

  res.json({ ok: true });
});

router.post("/conversations/:id/read", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const convoId = Number(req.params.id);

  const [convo] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.id, convoId))
    .limit(1);

  if (!convo) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (convo.participant1Id !== userId && convo.participant2Id !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  await db
    .update(messagesTable)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(messagesTable.conversationId, convoId),
        eq(messagesTable.isRead, false),
        ne(messagesTable.senderId, userId)
      )
    );

  res.json({ ok: true });
});

router.get("/unread-count", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;

  const userConvos = await db
    .select({ id: conversationsTable.id })
    .from(conversationsTable)
    .where(
      or(
        eq(conversationsTable.participant1Id, userId),
        eq(conversationsTable.participant2Id, userId)
      )
    );

  if (userConvos.length === 0) {
    res.json({ count: 0 });
    return;
  }

  const convoIds = userConvos.map((c) => c.id);
  const [result] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(messagesTable)
    .where(
      and(
        sql`${messagesTable.conversationId} IN (${sql.join(convoIds.map(id => sql`${id}`), sql`, `)})`,
        eq(messagesTable.isRead, false),
        ne(messagesTable.senderId, userId),
        isNull(messagesTable.deletedAt)
      )
    );

  res.json({ count: result?.count ?? 0 });
});

router.get("/users-list", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;
  const isAdmin = req.authUser!.isAdmin;

  let users;
  if (isAdmin) {
    users = await db
      .select({
        id: usersTable.id,
        username: usersTable.username,
        name: usersTable.name,
        role: usersTable.role,
        profilePhoto: usersTable.profilePhoto,
      })
      .from(usersTable)
      .where(ne(usersTable.id, userId))
      .orderBy(usersTable.name);
  } else {
    users = await db
      .select({
        id: usersTable.id,
        username: usersTable.username,
        name: usersTable.name,
        role: usersTable.role,
        profilePhoto: usersTable.profilePhoto,
      })
      .from(usersTable)
      .where(
        and(
          ne(usersTable.id, userId),
          eq(usersTable.role, "admin")
        )
      )
      .orderBy(usersTable.name);
  }

  res.json(users);
});

export default router;
