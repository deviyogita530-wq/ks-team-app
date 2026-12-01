import { Router } from "express";
import { db } from "@workspace/db";
import { callsTable, usersTable } from "@workspace/db/schema";
import { eq, or, and, desc } from "drizzle-orm";
import { requireAuth } from "../lib/authMiddleware";

const router = Router();

router.post("/", requireAuth, async (req, res) => {
  const callerId = req.authUser!.id;
  const { calleeId, type, offer } = req.body;

  if (!calleeId || !type || !["audio", "video"].includes(type)) {
    res.status(400).json({ error: "calleeId and type (audio/video) required" });
    return;
  }

  const activeCall = await db
    .select()
    .from(callsTable)
    .where(
      and(
        or(eq(callsTable.callerId, callerId), eq(callsTable.calleeId, callerId)),
        or(eq(callsTable.status, "ringing"), eq(callsTable.status, "ongoing"))
      )
    )
    .limit(1);

  if (activeCall.length > 0) {
    res.status(409).json({ error: "Already in a call" });
    return;
  }

  const [call] = await db
    .insert(callsTable)
    .values({
      callerId,
      calleeId,
      type,
      status: "ringing",
      offer: offer || null,
    })
    .returning();

  res.json(call);
});

router.get("/incoming", requireAuth, async (req, res) => {
  const userId = req.authUser!.id;

  const [call] = await db
    .select({
      id: callsTable.id,
      callerId: callsTable.callerId,
      calleeId: callsTable.calleeId,
      type: callsTable.type,
      status: callsTable.status,
      offer: callsTable.offer,
      createdAt: callsTable.createdAt,
    })
    .from(callsTable)
    .where(
      and(
        eq(callsTable.calleeId, userId),
        eq(callsTable.status, "ringing")
      )
    )
    .orderBy(desc(callsTable.createdAt))
    .limit(1);

  if (!call) {
    res.json({ call: null });
    return;
  }

  const elapsed = Date.now() - new Date(call.createdAt).getTime();
  if (elapsed > 45000) {
    await db
      .update(callsTable)
      .set({ status: "missed", endedAt: new Date() })
      .where(eq(callsTable.id, call.id));
    res.json({ call: null });
    return;
  }

  const [caller] = await db
    .select({
      id: usersTable.id,
      username: usersTable.username,
      name: usersTable.name,
      role: usersTable.role,
      profilePhoto: usersTable.profilePhoto,
    })
    .from(usersTable)
    .where(eq(usersTable.id, call.callerId))
    .limit(1);

  res.json({ call: { ...call, caller } });
});

router.get("/:id", requireAuth, async (req, res) => {
  const callId = Number(req.params.id);
  const userId = req.authUser!.id;

  const [call] = await db
    .select()
    .from(callsTable)
    .where(eq(callsTable.id, callId))
    .limit(1);

  if (!call) {
    res.status(404).json({ error: "Call not found" });
    return;
  }
  if (call.callerId !== userId && call.calleeId !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  res.json(call);
});

router.post("/:id/answer", requireAuth, async (req, res) => {
  const callId = Number(req.params.id);
  const userId = req.authUser!.id;
  const { answer } = req.body;

  const [call] = await db
    .select()
    .from(callsTable)
    .where(eq(callsTable.id, callId))
    .limit(1);

  if (!call || call.calleeId !== userId) {
    res.status(403).json({ error: "Not the callee" });
    return;
  }
  if (call.status !== "ringing") {
    res.status(400).json({ error: "Call is not ringing" });
    return;
  }

  await db
    .update(callsTable)
    .set({ status: "ongoing", answer: answer || null })
    .where(eq(callsTable.id, callId));

  res.json({ ok: true });
});

router.post("/:id/reject", requireAuth, async (req, res) => {
  const callId = Number(req.params.id);
  const userId = req.authUser!.id;

  const [call] = await db
    .select()
    .from(callsTable)
    .where(eq(callsTable.id, callId))
    .limit(1);

  if (!call) {
    res.status(404).json({ error: "Call not found" });
    return;
  }
  if (call.callerId !== userId && call.calleeId !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  await db
    .update(callsTable)
    .set({ status: "rejected", endedAt: new Date() })
    .where(eq(callsTable.id, callId));

  res.json({ ok: true });
});

router.post("/:id/end", requireAuth, async (req, res) => {
  const callId = Number(req.params.id);
  const userId = req.authUser!.id;

  const [call] = await db
    .select()
    .from(callsTable)
    .where(eq(callsTable.id, callId))
    .limit(1);

  if (!call) {
    res.status(404).json({ error: "Call not found" });
    return;
  }
  if (call.callerId !== userId && call.calleeId !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  await db
    .update(callsTable)
    .set({ status: "ended", endedAt: new Date() })
    .where(eq(callsTable.id, callId));

  res.json({ ok: true });
});

router.post("/:id/candidates", requireAuth, async (req, res) => {
  const callId = Number(req.params.id);
  const userId = req.authUser!.id;
  const { candidates } = req.body;

  const [call] = await db
    .select()
    .from(callsTable)
    .where(eq(callsTable.id, callId))
    .limit(1);

  if (!call) {
    res.status(404).json({ error: "Call not found" });
    return;
  }
  if (call.callerId !== userId && call.calleeId !== userId) {
    res.status(403).json({ error: "Not a participant" });
    return;
  }

  const isCaller = call.callerId === userId;
  const field = isCaller ? "callerCandidates" : "calleeCandidates";
  const existing = isCaller ? call.callerCandidates : call.calleeCandidates;
  const prev = existing ? JSON.parse(existing) : [];
  const merged = [...prev, ...candidates];

  await db
    .update(callsTable)
    .set({ [field]: JSON.stringify(merged) })
    .where(eq(callsTable.id, callId));

  res.json({ ok: true });
});

export default router;
