import { Router } from "express";
import { db } from "@workspace/db";
import { postsTable, postLikesTable, postCommentsTable, postCommentLikesTable, usersTable } from "@workspace/db/schema";
import { eq, and, desc, inArray } from "drizzle-orm";
import { requireAuth } from "../lib/authMiddleware";

const ADMIN_USERNAMES = ["himanshu", "ashish", "aarush"];

const router = Router();

router.get("/", async (req, res) => {
  const posts = await db.select().from(postsTable).orderBy(desc(postsTable.createdAt));

  const allCollaborators: { username: string; name: string }[][] = posts.map(r => {
    if (r.collaborators) {
      try { return JSON.parse(r.collaborators); } catch {}
    } else if (r.collaboratorUsername && r.collaboratorName) {
      return [{ username: r.collaboratorUsername, name: r.collaboratorName }];
    }
    return [];
  });

  const allUsernames = new Set(posts.map(r => r.uploadedBy));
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

  const enriched = posts.map((r, i) => {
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

router.post("/", requireAuth, async (req, res) => {
  try {
    const authUser = (req as any).authUser;
    if (!authUser || !ADMIN_USERNAMES.includes(authUser.username.toLowerCase())) {
      res.status(403).json({ error: "Forbidden", message: "Only admins can create posts" });
      return;
    }

    const { caption, imagePath, audioPath, audioStart, audioDuration, audioName, collaboratorUsername, collaboratorName, collaborators } = req.body;

    let collaboratorsJson: string | null = null;
    if (collaborators && Array.isArray(collaborators) && collaborators.length > 0) {
      collaboratorsJson = JSON.stringify(collaborators.slice(0, 5));
    } else if (collaboratorUsername && collaboratorName) {
      collaboratorsJson = JSON.stringify([{ username: collaboratorUsername, name: collaboratorName }]);
    }

    const inserted = await db.insert(postsTable).values({
      caption: caption || "",
      imagePath: imagePath || null,
      audioPath: audioPath || null,
      audioStart: audioStart != null ? String(audioStart) : null,
      audioDuration: audioDuration != null ? String(audioDuration) : null,
      audioName: audioName || null,
      uploadedBy: authUser.username,
      uploadedByName: authUser.name,
      collaboratorUsername: collaboratorUsername || null,
      collaboratorName: collaboratorName || null,
      collaborators: collaboratorsJson,
    }).returning();
    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error("Create post error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const authUser = (req as any).authUser;
    if (!authUser || !ADMIN_USERNAMES.includes(authUser.username.toLowerCase())) {
      res.status(403).json({ error: "Forbidden", message: "Only admins can delete posts" });
      return;
    }
    const id = Number(req.params.id);
    if (isNaN(id)) { res.status(400).json({ error: "Invalid post ID" }); return; }
    await db.delete(postsTable).where(eq(postsTable.id, id));
    res.json({ success: true });
  } catch (err) {
    console.error("Delete post error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/:id/like", async (req, res) => {
  try {
    const postId = Number(req.params.id);
    const userId = Number(req.body.userId);
    if (isNaN(postId) || isNaN(userId)) {
      res.status(400).json({ error: "Bad Request", message: "Valid postId and userId required" });
      return;
    }

    const existing = await db.select().from(postLikesTable)
      .where(and(eq(postLikesTable.postId, postId), eq(postLikesTable.userId, userId)))
      .limit(1);

    if (existing.length) {
      await db.delete(postLikesTable).where(eq(postLikesTable.id, existing[0].id));
      const posts = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
      const current = posts[0]?.likesCount ?? 0;
      await db.update(postsTable).set({ likesCount: Math.max(0, current - 1) }).where(eq(postsTable.id, postId));
      res.json({ liked: false });
    } else {
      await db.insert(postLikesTable).values({ postId, userId });
      const posts = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
      const current = posts[0]?.likesCount ?? 0;
      await db.update(postsTable).set({ likesCount: current + 1 }).where(eq(postsTable.id, postId));
      res.json({ liked: true });
    }
  } catch (err) {
    console.error("Like post error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:id/like-status", async (req, res) => {
  const postId = Number(req.params.id);
  const userId = Number(req.query.userId);
  if (!userId) { res.json({ liked: false }); return; }
  const existing = await db.select().from(postLikesTable)
    .where(and(eq(postLikesTable.postId, postId), eq(postLikesTable.userId, userId)))
    .limit(1);
  res.json({ liked: existing.length > 0 });
});

router.get("/:id/comments", async (req, res) => {
  const postId = Number(req.params.id);
  const comments = await db.select().from(postCommentsTable)
    .where(eq(postCommentsTable.postId, postId))
    .orderBy(desc(postCommentsTable.isPinned), desc(postCommentsTable.createdAt));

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
  const postId = Number(req.params.id);
  const { userId, username, name, text, profilePhoto, parentId } = req.body;
  if (!userId || !username || !name || !text?.trim()) {
    res.status(400).json({ error: "Bad Request", message: "userId, username, name and text required" });
    return;
  }

  let validParentId: number | null = null;
  if (parentId) {
    const parent = await db.select().from(postCommentsTable)
      .where(and(eq(postCommentsTable.id, Number(parentId)), eq(postCommentsTable.postId, postId)))
      .limit(1);
    if (!parent.length) {
      res.status(400).json({ error: "Bad Request", message: "Parent comment not found" });
      return;
    }
    if (parent[0].parentId) {
      res.status(400).json({ error: "Bad Request", message: "Cannot reply to a reply" });
      return;
    }
    validParentId = Number(parentId);
  }

  const inserted = await db.insert(postCommentsTable).values({
    postId,
    userId,
    username,
    name,
    profilePhoto: profilePhoto || null,
    text: text.trim(),
    parentId: validParentId,
  }).returning();

  const posts = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  const current = posts[0]?.commentsCount ?? 0;
  await db.update(postsTable).set({ commentsCount: current + 1 }).where(eq(postsTable.id, postId));

  res.status(201).json({ ...inserted[0], role: ADMIN_USERNAMES.includes(username.toLowerCase()) ? "admin" : "client" });
});

router.delete("/:postId/comments/:commentId", requireAuth, async (req, res) => {
  const postId = Number(req.params.postId);
  const commentId = Number(req.params.commentId);
  const authUser = req.authUser!;

  const comment = await db.select().from(postCommentsTable)
    .where(and(eq(postCommentsTable.id, commentId), eq(postCommentsTable.postId, postId)))
    .limit(1);

  if (!comment.length) {
    res.status(404).json({ error: "Comment not found" });
    return;
  }

  const isOwner = comment[0].userId === authUser.id;
  if (!authUser.isAdmin && !isOwner) {
    res.status(403).json({ error: "Not authorized" });
    return;
  }

  const replies = await db.select().from(postCommentsTable)
    .where(and(eq(postCommentsTable.parentId, commentId), eq(postCommentsTable.postId, postId)));
  const deleteCount = 1 + replies.length;

  if (replies.length > 0) {
    const replyIds = replies.map(r => r.id);
    await db.delete(postCommentLikesTable).where(inArray(postCommentLikesTable.commentId, replyIds));
    await db.delete(postCommentsTable).where(and(inArray(postCommentsTable.id, replyIds), eq(postCommentsTable.postId, postId)));
  }

  await db.delete(postCommentLikesTable).where(eq(postCommentLikesTable.commentId, commentId));
  await db.delete(postCommentsTable).where(and(eq(postCommentsTable.id, commentId), eq(postCommentsTable.postId, postId)));

  const posts = await db.select().from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  const current = posts[0]?.commentsCount ?? 0;
  await db.update(postsTable).set({ commentsCount: Math.max(0, current - deleteCount) }).where(eq(postsTable.id, postId));

  res.json({ success: true });
});

router.patch("/:postId/comments/:commentId/pin", requireAuth, async (req, res) => {
  const postId = Number(req.params.postId);
  const commentId = Number(req.params.commentId);
  const authUser = req.authUser!;
  const { isPinned } = req.body;

  if (!authUser.isAdmin) {
    res.status(403).json({ error: "Only admins can pin comments" });
    return;
  }

  const updated = await db.update(postCommentsTable)
    .set({ isPinned: !!isPinned })
    .where(and(eq(postCommentsTable.id, commentId), eq(postCommentsTable.postId, postId)))
    .returning();

  if (!updated.length) {
    res.status(404).json({ error: "Comment not found" });
    return;
  }
  res.json(updated[0]);
});

router.post("/:postId/comments/:commentId/like", requireAuth, async (req, res) => {
  const commentId = Number(req.params.commentId);
  const postId = Number(req.params.postId);
  const userId = req.authUser!.id;

  const comment = await db.select().from(postCommentsTable)
    .where(and(eq(postCommentsTable.id, commentId), eq(postCommentsTable.postId, postId)))
    .limit(1);
  if (!comment.length) { res.status(404).json({ error: "Comment not found" }); return; }

  const existing = await db.select().from(postCommentLikesTable)
    .where(and(eq(postCommentLikesTable.commentId, commentId), eq(postCommentLikesTable.userId, userId)))
    .limit(1);

  if (existing.length > 0) {
    res.json({ liked: true, likesCount: comment[0].likesCount ?? 0 });
    return;
  }

  await db.insert(postCommentLikesTable).values({ commentId, userId });
  const newCount = (comment[0].likesCount ?? 0) + 1;
  await db.update(postCommentsTable).set({ likesCount: newCount })
    .where(and(eq(postCommentsTable.id, commentId), eq(postCommentsTable.postId, postId)));
  res.json({ liked: true, likesCount: newCount });
});

router.post("/:postId/comments/:commentId/unlike", requireAuth, async (req, res) => {
  const commentId = Number(req.params.commentId);
  const postId = Number(req.params.postId);
  const userId = req.authUser!.id;

  const comment = await db.select().from(postCommentsTable)
    .where(and(eq(postCommentsTable.id, commentId), eq(postCommentsTable.postId, postId)))
    .limit(1);
  if (!comment.length) { res.status(404).json({ error: "Comment not found" }); return; }

  const deleted = await db.delete(postCommentLikesTable)
    .where(and(eq(postCommentLikesTable.commentId, commentId), eq(postCommentLikesTable.userId, userId)))
    .returning();

  if (deleted.length > 0) {
    const newCount = Math.max(0, (comment[0].likesCount ?? 0) - 1);
    await db.update(postCommentsTable).set({ likesCount: newCount })
      .where(and(eq(postCommentsTable.id, commentId), eq(postCommentsTable.postId, postId)));
    res.json({ liked: false, likesCount: newCount });
  } else {
    res.json({ liked: false, likesCount: comment[0].likesCount ?? 0 });
  }
});

router.get("/:postId/comments/liked", async (req, res) => {
  const { userId } = req.query;
  if (!userId) { res.json([]); return; }
  const postId = Number(req.params.postId);
  const comments = await db.select().from(postCommentsTable).where(eq(postCommentsTable.postId, postId));
  const commentIds = comments.map(c => c.id);
  if (commentIds.length === 0) { res.json([]); return; }
  const liked = await db.select().from(postCommentLikesTable)
    .where(and(inArray(postCommentLikesTable.commentId, commentIds), eq(postCommentLikesTable.userId, Number(userId))));
  res.json(liked.map(l => l.commentId));
});

router.get("/:postId/comments/admin-likers", async (req, res) => {
  const postId = Number(req.params.postId);
  const comments = await db.select().from(postCommentsTable).where(eq(postCommentsTable.postId, postId));
  const commentIds = comments.map(c => c.id);
  if (commentIds.length === 0) { res.json({}); return; }

  const adminUsers = await db.select({ id: usersTable.id, username: usersTable.username, name: usersTable.name, profilePhoto: usersTable.profilePhoto })
    .from(usersTable)
    .where(inArray(usersTable.username, ADMIN_USERNAMES));
  const adminIds = adminUsers.map(u => u.id);
  if (adminIds.length === 0) { res.json({}); return; }
  const adminById: Record<number, { username: string; name: string; profilePhoto: string | null }> = {};
  for (const u of adminUsers) adminById[u.id] = { username: u.username, name: u.name, profilePhoto: u.profilePhoto };

  const adminLikes = await db.select().from(postCommentLikesTable)
    .where(and(inArray(postCommentLikesTable.commentId, commentIds), inArray(postCommentLikesTable.userId, adminIds)));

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
