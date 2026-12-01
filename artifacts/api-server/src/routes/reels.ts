import { Router } from "express";
import { db } from "@workspace/db";
import { reelsTable, reelLikesTable, reelCommentsTable, commentLikesTable, usersTable } from "@workspace/db/schema";
import { eq, and, desc, inArray, asc } from "drizzle-orm";
import { requireAuth } from "../lib/authMiddleware";

const ADMIN_USERNAMES = ["himanshu", "ashish", "aarush"];

const router = Router();

router.get("/", async (req, res) => {
  const reels = await db.select().from(reelsTable).orderBy(desc(reelsTable.createdAt));

  const allCollaborators: { username: string; name: string }[][] = reels.map(r => {
    if (r.collaborators) {
      try { return JSON.parse(r.collaborators); } catch {}
    } else if (r.collaboratorUsername && r.collaboratorName) {
      return [{ username: r.collaboratorUsername, name: r.collaboratorName }];
    }
    return [];
  });

  const allUsernames = new Set(reels.map(r => r.uploadedBy));
  for (const arr of allCollaborators) {
    for (const c of arr) allUsernames.add(c.username);
  }

  let profileMap: Record<string, string | null> = {};
  if (allUsernames.size > 0) {
    const users = await db.select({ username: usersTable.username, profilePhoto: usersTable.profilePhoto })
      .from(usersTable)
      .where(inArray(usersTable.username, [...allUsernames]));
    for (const u of users) {
      profileMap[u.username] = u.profilePhoto;
    }
  }

  const enriched = reels.map((r, i) => {
    const collaboratorsArr = allCollaborators[i].map((c: { username: string; name: string }) => ({
      ...c,
      profilePhoto: profileMap[c.username] || null,
    }));
    return {
      ...r,
      uploaderProfilePhoto: profileMap[r.uploadedBy] || null,
      collaboratorsArr,
    };
  });
  res.json(enriched);
});

router.post("/", async (req, res) => {
  const { instagramUrl, caption, uploadedBy, uploadedByName, collaboratorUsername, collaboratorName, collaborators, videoPath } = req.body;
  if (!instagramUrl || !uploadedBy || !uploadedByName) {
    res.status(400).json({ error: "Bad Request", message: "instagramUrl, uploadedBy and uploadedByName are required" });
    return;
  }

  let collaboratorsJson: string | null = null;
  if (collaborators && Array.isArray(collaborators) && collaborators.length > 0) {
    collaboratorsJson = JSON.stringify(collaborators.slice(0, 5));
  } else if (collaboratorUsername && collaboratorName) {
    collaboratorsJson = JSON.stringify([{ username: collaboratorUsername, name: collaboratorName }]);
  }

  const inserted = await db.insert(reelsTable).values({
    instagramUrl,
    caption: caption || "",
    uploadedBy,
    uploadedByName,
    collaboratorUsername: collaboratorUsername || null,
    collaboratorName: collaboratorName || null,
    collaborators: collaboratorsJson,
    videoPath: videoPath || null,
  }).returning();
  res.status(201).json(inserted[0]);
});

router.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  await db.delete(reelsTable).where(eq(reelsTable.id, id));
  res.json({ success: true });
});

router.post("/:id/like", async (req, res) => {
  const reelId = Number(req.params.id);
  const { userId } = req.body;
  if (!userId) {
    res.status(400).json({ error: "Bad Request", message: "userId required" });
    return;
  }

  const existing = await db.select().from(reelLikesTable)
    .where(and(eq(reelLikesTable.reelId, reelId), eq(reelLikesTable.userId, userId)))
    .limit(1);

  if (existing.length) {
    await db.delete(reelLikesTable).where(eq(reelLikesTable.id, existing[0].id));
    const reels = await db.select().from(reelsTable).where(eq(reelsTable.id, reelId)).limit(1);
    const current = reels[0]?.likesCount ?? 0;
    await db.update(reelsTable).set({ likesCount: Math.max(0, current - 1) }).where(eq(reelsTable.id, reelId));
    res.json({ liked: false });
  } else {
    await db.insert(reelLikesTable).values({ reelId, userId });
    const reels = await db.select().from(reelsTable).where(eq(reelsTable.id, reelId)).limit(1);
    const current = reels[0]?.likesCount ?? 0;
    await db.update(reelsTable).set({ likesCount: current + 1 }).where(eq(reelsTable.id, reelId));
    res.json({ liked: true });
  }
});

router.get("/:id/like-status", async (req, res) => {
  const reelId = Number(req.params.id);
  const userId = Number(req.query.userId);
  if (!userId) { res.json({ liked: false }); return; }
  const existing = await db.select().from(reelLikesTable)
    .where(and(eq(reelLikesTable.reelId, reelId), eq(reelLikesTable.userId, userId)))
    .limit(1);
  res.json({ liked: existing.length > 0 });
});

router.get("/:id/comments", async (req, res) => {
  const reelId = Number(req.params.id);
  const comments = await db.select().from(reelCommentsTable)
    .where(eq(reelCommentsTable.reelId, reelId))
    .orderBy(desc(reelCommentsTable.isPinned), desc(reelCommentsTable.createdAt));

  const userIds = [...new Set(comments.map(c => c.userId))];
  let userMap: Record<number, { profilePhoto: string | null; role: string }> = {};
  if (userIds.length > 0) {
    const users = await db.select({ id: usersTable.id, profilePhoto: usersTable.profilePhoto, role: usersTable.role })
      .from(usersTable)
      .where(inArray(usersTable.id, userIds));
    for (const u of users) {
      userMap[u.id] = { profilePhoto: u.profilePhoto, role: u.role };
    }
  }

  const enriched = comments.map(c => ({
    ...c,
    profilePhoto: c.profilePhoto || userMap[c.userId]?.profilePhoto || null,
    role: userMap[c.userId]?.role || "client",
  }));
  res.json(enriched);
});

router.post("/:id/comments", async (req, res) => {
  const reelId = Number(req.params.id);
  const { userId, username, name, text, profilePhoto, parentId } = req.body;
  if (!userId || !username || !name || !text?.trim()) {
    res.status(400).json({ error: "Bad Request", message: "userId, username, name and text required" });
    return;
  }

  let validParentId: number | null = null;
  if (parentId) {
    const parent = await db.select().from(reelCommentsTable)
      .where(and(eq(reelCommentsTable.id, Number(parentId)), eq(reelCommentsTable.reelId, reelId)))
      .limit(1);
    if (!parent.length) {
      res.status(400).json({ error: "Bad Request", message: "Parent comment not found on this reel" });
      return;
    }
    if (parent[0].parentId) {
      res.status(400).json({ error: "Bad Request", message: "Cannot reply to a reply" });
      return;
    }
    validParentId = Number(parentId);
  }

  const inserted = await db.insert(reelCommentsTable).values({
    reelId,
    userId,
    username,
    name,
    profilePhoto: profilePhoto || null,
    text: text.trim(),
    parentId: validParentId,
  }).returning();

  const reels = await db.select().from(reelsTable).where(eq(reelsTable.id, reelId)).limit(1);
  const current = reels[0]?.commentsCount ?? 0;
  await db.update(reelsTable).set({ commentsCount: current + 1 }).where(eq(reelsTable.id, reelId));

  res.status(201).json({ ...inserted[0], role: ADMIN_USERNAMES.includes(username.toLowerCase()) ? "admin" : "client" });
});

router.delete("/:reelId/comments/:commentId", requireAuth, async (req, res) => {
  const reelId = Number(req.params.reelId);
  const commentId = Number(req.params.commentId);
  const authUser = req.authUser!;

  const comment = await db.select().from(reelCommentsTable)
    .where(and(eq(reelCommentsTable.id, commentId), eq(reelCommentsTable.reelId, reelId)))
    .limit(1);

  if (!comment.length) {
    res.status(404).json({ error: "Comment not found" });
    return;
  }

  const isOwner = comment[0].userId === authUser.id;

  if (!authUser.isAdmin && !isOwner) {
    res.status(403).json({ error: "Not authorized to delete this comment" });
    return;
  }

  const replies = await db.select().from(reelCommentsTable)
    .where(and(eq(reelCommentsTable.parentId, commentId), eq(reelCommentsTable.reelId, reelId)));
  const deleteCount = 1 + replies.length;

  if (replies.length > 0) {
    const replyIds = replies.map(r => r.id);
    await db.delete(commentLikesTable).where(inArray(commentLikesTable.commentId, replyIds));
    await db.delete(reelCommentsTable).where(and(inArray(reelCommentsTable.id, replyIds), eq(reelCommentsTable.reelId, reelId)));
  }

  await db.delete(commentLikesTable).where(eq(commentLikesTable.commentId, commentId));
  await db.delete(reelCommentsTable).where(and(eq(reelCommentsTable.id, commentId), eq(reelCommentsTable.reelId, reelId)));

  const reels = await db.select().from(reelsTable).where(eq(reelsTable.id, reelId)).limit(1);
  const current = reels[0]?.commentsCount ?? 0;
  await db.update(reelsTable).set({ commentsCount: Math.max(0, current - deleteCount) }).where(eq(reelsTable.id, reelId));

  res.json({ success: true });
});

router.patch("/:reelId/comments/:commentId/pin", requireAuth, async (req, res) => {
  const reelId = Number(req.params.reelId);
  const commentId = Number(req.params.commentId);
  const authUser = req.authUser!;
  const { isPinned } = req.body;

  if (!authUser.isAdmin) {
    res.status(403).json({ error: "Only admins can pin comments" });
    return;
  }

  const updated = await db.update(reelCommentsTable)
    .set({ isPinned: !!isPinned })
    .where(and(eq(reelCommentsTable.id, commentId), eq(reelCommentsTable.reelId, reelId)))
    .returning();

  if (!updated.length) {
    res.status(404).json({ error: "Comment not found" });
    return;
  }

  res.json(updated[0]);
});

router.post("/:reelId/comments/:commentId/like", requireAuth, async (req, res) => {
  const reelId = Number(req.params.reelId);
  const commentId = Number(req.params.commentId);
  const userId = req.authUser!.id;

  const comment = await db.select().from(reelCommentsTable)
    .where(and(eq(reelCommentsTable.id, commentId), eq(reelCommentsTable.reelId, reelId)))
    .limit(1);
  if (!comment.length) { res.status(404).json({ error: "Comment not found" }); return; }

  const existing = await db.select().from(commentLikesTable)
    .where(and(eq(commentLikesTable.commentId, commentId), eq(commentLikesTable.userId, userId)))
    .limit(1);

  if (existing.length > 0) {
    res.json({ liked: true, likesCount: comment[0].likesCount ?? 0 });
    return;
  }

  await db.insert(commentLikesTable).values({ commentId, userId });
  const newCount = (comment[0].likesCount ?? 0) + 1;
  await db.update(reelCommentsTable).set({ likesCount: newCount })
    .where(and(eq(reelCommentsTable.id, commentId), eq(reelCommentsTable.reelId, reelId)));
  res.json({ liked: true, likesCount: newCount });
});

router.post("/:reelId/comments/:commentId/unlike", requireAuth, async (req, res) => {
  const reelId = Number(req.params.reelId);
  const commentId = Number(req.params.commentId);
  const userId = req.authUser!.id;

  const comment = await db.select().from(reelCommentsTable)
    .where(and(eq(reelCommentsTable.id, commentId), eq(reelCommentsTable.reelId, reelId)))
    .limit(1);
  if (!comment.length) { res.status(404).json({ error: "Comment not found" }); return; }

  const deleted = await db.delete(commentLikesTable)
    .where(and(eq(commentLikesTable.commentId, commentId), eq(commentLikesTable.userId, userId)))
    .returning();

  if (deleted.length > 0) {
    const newCount = Math.max(0, (comment[0].likesCount ?? 0) - 1);
    await db.update(reelCommentsTable).set({ likesCount: newCount })
      .where(and(eq(reelCommentsTable.id, commentId), eq(reelCommentsTable.reelId, reelId)));
    res.json({ liked: false, likesCount: newCount });
  } else {
    res.json({ liked: false, likesCount: comment[0].likesCount ?? 0 });
  }
});

router.get("/:reelId/comments/liked", async (req, res) => {
  const { userId } = req.query;
  if (!userId) { res.json([]); return; }
  const reelId = Number(req.params.reelId);
  const comments = await db.select().from(reelCommentsTable).where(eq(reelCommentsTable.reelId, reelId));
  const commentIds = comments.map(c => c.id);
  if (commentIds.length === 0) { res.json([]); return; }
  const liked = await db.select().from(commentLikesTable)
    .where(and(inArray(commentLikesTable.commentId, commentIds), eq(commentLikesTable.userId, Number(userId))));
  res.json(liked.map(l => l.commentId));
});

router.get("/:reelId/comments/admin-likers", async (req, res) => {
  const reelId = Number(req.params.reelId);
  const comments = await db.select().from(reelCommentsTable).where(eq(reelCommentsTable.reelId, reelId));
  const commentIds = comments.map(c => c.id);
  if (commentIds.length === 0) { res.json({}); return; }

  const adminUsers = await db.select({ id: usersTable.id, username: usersTable.username, name: usersTable.name, profilePhoto: usersTable.profilePhoto })
    .from(usersTable)
    .where(inArray(usersTable.username, ADMIN_USERNAMES));
  const adminIds = adminUsers.map(u => u.id);
  if (adminIds.length === 0) { res.json({}); return; }
  const adminById: Record<number, { username: string; name: string; profilePhoto: string | null }> = {};
  for (const u of adminUsers) adminById[u.id] = { username: u.username, name: u.name, profilePhoto: u.profilePhoto };

  const adminLikes = await db.select().from(commentLikesTable)
    .where(and(inArray(commentLikesTable.commentId, commentIds), inArray(commentLikesTable.userId, adminIds)));

  const result: Record<number, { username: string; name: string; profilePhoto: string | null }[]> = {};
  for (const like of adminLikes) {
    if (!result[like.commentId]) result[like.commentId] = [];
    const admin = adminById[like.userId];
    if (admin && !result[like.commentId].some(a => a.username === admin.username)) {
      result[like.commentId].push(admin);
    }
  }
  res.json(result);
});

export default router;
