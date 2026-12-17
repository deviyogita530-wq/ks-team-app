
function createWebhookTransport(_cfg: any) {
  return {
    sendMail: async (opts: any) => {
      const apiKey = process.env.BREVO_API_KEY;
      if (apiKey) {
        const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "accept": "application/json", "content-type": "application/json", "api-key": apiKey },
          body: JSON.stringify({
            sender: { name: "KS Team", email: process.env.SMTP_EMAIL || "sh4rmaam@gmail.com" },
            to: [{ email: opts.to }],
            subject: opts.subject,
            htmlContent: opts.html || opts.text || "",
          }),
          signal: AbortSignal.timeout(15000),
        });
        const txt = await resp.text();
        if (!resp.ok) throw new Error("Brevo failed: " + txt.slice(0, 120));
        return { messageId: "brevo-ok" };
      }
      throw new Error("BREVO_API_KEY not set on Render");
    },
  };
}

import nodemailer from "nodemailer";
import crypto from "crypto";
import { db, usersTable, conversationsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));


const callRooms = new Map<string, { offer?: any; answer?: any; callerIce: any[]; calleeIce: any[]; status?: string; updated: number }>();
type CallInvite = { id: string; roomId: string; callerId: string; callerName: string; callerAvatar: string; calleeId: string; type: "audio" | "video"; status: "ringing" | "accepted" | "declined"; createdAt: number };
const activeInvites = new Map<string, CallInvite>();

type NotifEvent = { id: string; title: string; body: string; image?: string; targetUserId?: string | null; senderId?: string | null; createdAt: number };
const recentNotifications: NotifEvent[] = [];


const userPushTokens = new Map<string, Set<string>>();

async function sendExpoPush(ev: { title: string; body: string; targetUserId?: string | null; senderId?: string | null; data?: any; categoryId?: string; image?: string }) {
  try {
    const tokens = new Set<string>();
    if (ev.targetUserId) {
      const set = userPushTokens.get(String(ev.targetUserId));
      if (set) set.forEach(t => tokens.add(t));
    } else {
      for (const [uid, set] of userPushTokens.entries()) {
        if (ev.senderId && uid === String(ev.senderId)) continue;
        set.forEach(t => tokens.add(t));
      }
    }
    if (tokens.size === 0) return;
    const messages = Array.from(tokens).map(to => ({
      to,
      sound: "default",
      priority: "high",
      channelId: "default",
      title: ev.title,
      body: ev.body,
      ...(ev.categoryId ? { categoryId: ev.categoryId } : {}),
      data: { ...(ev.data || {}), ...(ev.image ? { senderImage: ev.image } : {}) },
      ...(ev.image ? { richContent: { image: ev.image } } : {}),
    }));
    await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(messages),
    });
  } catch {}
}


app.get("/api/users/:id/avatar.jpg", async (req, res) => {
  try {
    const uid = Number(req.params.id);
    if (!uid) return res.status(404).end();
    const [u] = await db.select().from(usersTable).where(eq(usersTable.id, uid)).limit(1);
    const photo = String((u as any)?.profilePhoto || "");
    if (!photo) return res.status(404).end();
    if (photo.startsWith("data:image/")) {
      const m = photo.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (m) {
        res.setHeader("Content-Type", m[1]);
        res.setHeader("Cache-Control", "public, max-age=300");
        return res.send(Buffer.from(m[2], "base64"));
      }
    }
    if (photo.startsWith("http")) return res.redirect(302, photo);
    return res.redirect(302, `https://ks-team-app1.onrender.com/api/storage/objects${photo.replace("/objects", "")}`);
  } catch {
    res.status(404).end();
  }
});

app.post("/api/push/register", (req, res) => {
  const { userId, token } = req.body || {};
  if (!userId || !token || !String(token).startsWith("ExponentPushToken")) {
    return res.status(400).json({ error: "Valid userId and Expo token required" });
  }
  const uid = String(userId);
  if (!userPushTokens.has(uid)) userPushTokens.set(uid, new Set());
  userPushTokens.get(uid)!.add(String(token));
  res.json({ ok: true, count: userPushTokens.get(uid)!.size });
});

function pushNotif(ev: Omit<NotifEvent, "id" | "createdAt"> & { data?: any; categoryId?: string; image?: string }) {
  recentNotifications.push({ ...ev, id: String(Date.now()) + Math.random().toString(36).slice(2, 6), createdAt: Date.now() });
  sendExpoPush(ev);
  if (recentNotifications.length > 80) recentNotifications.shift();
}

app.post("/api/call-invite", (req, res) => {
  const { roomId, callerId, callerName, callerAvatar, calleeId, type } = req.body || {};
  if (!roomId || !calleeId) return res.status(400).json({ error: "roomId and calleeId required" });
  const inv: CallInvite = {
    id: String(Date.now()),
    roomId: String(roomId),
    callerId: String(callerId || ""),
    callerName: String(callerName || "KS Team User"),
    callerAvatar: String(callerAvatar || ""),
    calleeId: String(calleeId),
    type: type === "video" ? "video" : "audio",
    status: "ringing",
    createdAt: Date.now(),
  };
  activeInvites.set(String(calleeId), inv);
  pushNotif({
    title: inv.callerName,
    body: inv.type === "video" ? "Incoming video call" : "Incoming audio call",
    targetUserId: inv.calleeId,
    senderId: inv.callerId,
    categoryId: "incoming_call",
    image: inv.callerId ? `https://ks-team-app1.onrender.com/api/users/${inv.callerId}/avatar.jpg?t=${Date.now()}` : undefined,
    data: { kind: "incoming_call", roomId: inv.roomId, callType: inv.type, callerName: inv.callerName, callerAvatar: inv.callerAvatar, calleeId: inv.calleeId },
  });
  res.json({ ok: true, invite: inv });
});

app.post("/api/call-invite/respond", (req, res) => {
  const { calleeId, roomId, status } = req.body || {};
  const inv = activeInvites.get(String(calleeId || ""));
  if (inv && (!roomId || inv.roomId === roomId)) {
    inv.status = status === "accepted" ? "accepted" : "declined";
    if (inv.status === "declined") {
      const r = callRooms.get(inv.roomId);
      if (r) r.status = "declined";
      activeInvites.delete(String(calleeId));
    }
  }
  res.json({ ok: true });
});

app.post("/api/call-room/:roomId", (req, res) => {
  const { roomId } = req.params;
  const { action, payload } = req.body || {};
  let room = callRooms.get(roomId);
  if (!room || action === "reset") {
    room = { callerIce: [], calleeIce: [], status: "ringing", updated: Date.now() };
    callRooms.set(roomId, room);
  }
  room.updated = Date.now();
  if (action === "offer") room.offer = payload;
  if (action === "answer") { room.answer = payload; room.status = "connected"; }
  if (action === "callerIce" && payload) room.callerIce.push(payload);
  if (action === "calleeIce" && payload) room.calleeIce.push(payload);
  if (action === "decline") room.status = "declined";
  res.json(room);
});

app.get("/api/call-room/:roomId", (req, res) => {
  res.json(callRooms.get(req.params.roomId) || { callerIce: [], calleeIce: [] });
});

app.get("/call-room", (req, res) => {
  const room = String(req.query.room || "room").replace(/[^a-zA-Z0-9_-]/g, "");
  const type = req.query.type === "video" ? "video" : "audio";
  const role = req.query.role === "callee" ? "callee" : "caller";
  const name = String(req.query.name || "KS Team Call").replace(/</g, "&lt;");
  const avatar = String(req.query.avatar || "").replace(/"/g, "");
  res.type("html").send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>
  *{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,sans-serif}
  body{background:#141415;color:#ededed;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:24px 16px;overflow:hidden}
  #remote{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;background:#141415;z-index:0}
  #local{position:fixed;top:16px;right:16px;width:104px;height:148px;border-radius:14px;object-fit:cover;border:2px solid #e5a00d;z-index:2;background:#19191b;display:${type==="video"?"block":"none"};transition:transform 0.2s}
  .top{z-index:2;text-align:center;margin-top:32px;background:rgba(20,20,21,0.55);padding:14px 22px;border-radius:18px}
  .av{width:88px;height:88px;border-radius:44px;background:#232325;border:2px solid #e5a00d;display:${type==="audio"?"flex":"none"};align-items:center;justify-content:center;font-size:32px;font-weight:700;margin:0 auto 12px;overflow:hidden;color:#e5a00d}
  .av img{width:100%;height:100%;object-fit:cover}
  .st{color:#a1a1a6;margin-top:6px;font-size:14px}
  .bar{z-index:2;display:flex;gap:14px;margin-bottom:14px}
  button{height:54px;min-width:54px;padding:0 16px;border-radius:27px;border:1px solid rgba(237,237,237,0.14);font-size:16px;color:#ededed;background:#232325}
  button.off{background:#e5484d;border-color:#e5484d}
  </style></head><body>
  <video id="remote" autoplay playsinline></video>
  <video id="local" autoplay playsinline muted></video>
  <div class="top"><div class="av">${avatar ? `<img src="${avatar}" />` : name.slice(0,2).toUpperCase()}</div><h2>${name}</h2><div id="st" class="st">${role==="caller"?"Calling...":"Connecting..."}</div></div>
  <div class="bar">
    <button id="mute">Mute</button><button id="spk" style="background:#e5a00d;color:#141415;font-weight:600">Speaker</button>
    ${type==="video" ? "<button id=\"cam\">Cam</button><button id=\"flip\">Flip</button><button id=\"rot\">Rotate</button>" : ""}
  </div>
  <script>
  const room="${room}", isVideo=${type==="video"}, isCaller=${role==="caller"};
  let pc, stream, muted=false, camOff=false, facing="user", rotDeg=0, added=new Set();
  const st=t=>document.getElementById("st").textContent=t;
  const localEl=document.getElementById("local");
  const remoteEl=document.getElementById("remote");
  function applyRot(){ localEl.style.transform="rotate("+rotDeg+"deg)"; }
  async function post(action,payload){return (await fetch("/api/call-room/"+room,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,payload})})).json();}
  async function getMedia(face){
    return navigator.mediaDevices.getUserMedia({ audio: true, video: isVideo ? { facingMode: { ideal: face } } : false });
  }
  async function start(){
    try{
      stream=await getMedia(facing);
      localEl.srcObject=stream;
      pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]});
      stream.getTracks().forEach(t=>pc.addTrack(t,stream));
      pc.ontrack=e=>{remoteEl.srcObject=e.streams[0];st("Connected");};
      pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")st("Connected"); if(pc.connectionState==="failed")st("Connection failed");};
      pc.onicecandidate=e=>{if(e.candidate)post(isCaller?"callerIce":"calleeIce",e.candidate);};
      if(isCaller){
        await post("reset");
        const offer=await pc.createOffer();
        await pc.setLocalDescription(offer);
        await post("offer",offer);
        st("Ringing...");
      }else{
        let cur=await (await fetch("/api/call-room/"+room)).json();
        let tries=0;
        while(!cur.offer && tries<15){ await new Promise(r=>setTimeout(r,600)); cur=await (await fetch("/api/call-room/"+room)).json(); tries++; }
        if(!cur.offer){ st("Call ended"); return; }
        await pc.setRemoteDescription(new RTCSessionDescription(cur.offer));
        const ans=await pc.createAnswer();
        await pc.setLocalDescription(ans);
        await post("answer",ans);
        st("Connected");
      }
      setInterval(async()=>{
        const d=await (await fetch("/api/call-room/"+room)).json();
        if(d.status==="declined"){ st("Call declined"); return; }
        if(isCaller && d.answer && !pc.currentRemoteDescription){ await pc.setRemoteDescription(new RTCSessionDescription(d.answer)); st("Connected"); }
        const list=isCaller?(d.calleeIce||[]):(d.callerIce||[]);
        for(const c of list){const k=JSON.stringify(c);if(!added.has(k)){added.add(k);try{await pc.addIceCandidate(new RTCIceCandidate(c));}catch{}}}
      },1200);
    }catch(e){st("Camera/Mic error: "+e.message);}
  }
  let spkOn=true;
  document.getElementById("spk").onclick=e=>{
    spkOn=!spkOn;
    remoteEl.volume=spkOn?1.0:0.28;
    e.target.textContent=spkOn?"Speaker":"Ear";
    e.target.style.background=spkOn?"#e5a00d":"#232325";
    e.target.style.color=spkOn?"#141415":"#ededed";
  };
  document.getElementById("mute").onclick=e=>{muted=!muted;stream?.getAudioTracks().forEach(t=>t.enabled=!muted);e.target.classList.toggle("off",muted);e.target.textContent=muted?"Unmute":"Mute";};
  const camBtn=document.getElementById("cam");
  if(camBtn)camBtn.onclick=e=>{camOff=!camOff;stream?.getVideoTracks().forEach(t=>t.enabled=!camOff);e.target.classList.toggle("off",camOff);};
  const flipBtn=document.getElementById("flip");
  if(flipBtn)flipBtn.onclick=async()=>{
    try{
      facing=facing==="user"?"environment":"user";
      const ns=await getMedia(facing);
      const vt=ns.getVideoTracks()[0];
      const sender=pc?.getSenders().find(s=>s.track&&s.track.kind==="video");
      if(sender&&vt) await sender.replaceTrack(vt);
      stream?.getVideoTracks().forEach(t=>t.stop());
      stream=new MediaStream([...stream.getAudioTracks(),vt]);
      localEl.srcObject=stream;
    }catch(e){st("Switch failed");}
  };
  const rotBtn=document.getElementById("rot");
  if(rotBtn)rotBtn.onclick=()=>{ rotDeg=(rotDeg+90)%360; applyRot(); };
  start();
  </script></body></html>`);
});

app.use("/api", (req, res, next) => {
  if (req.method !== "POST") return next();
  const origJson = res.json.bind(res);
  res.json = ((data: any) => {
    try {
      if (res.statusCode >= 200 && res.statusCode < 300 && data && typeof data === "object") {
        const p = req.path || "";
        const item = data.video || data.reel || data.post || data.application || data.product || data.message || data;
        const by = item?.authorName || item?.uploaderName || item?.adminName || item?.senderName || item?.user?.name || req.body?.authorName || "KS Team";
        const senderId = item?.userId || item?.authorId || item?.senderId ? String(item?.userId || item?.authorId || item?.senderId) : null;
        if (p.includes("/videos")) {
          pushNotif({ title: `${by} posted a video`, body: item?.title || "Open Videos to watch", senderId });
        } else if (p.includes("/reels")) {
          pushNotif({ title: `${by} shared a reel`, body: item?.title || item?.caption || "Open Reels to watch", senderId });
        } else if (p.includes("/posts")) {
          pushNotif({ title: `${by} shared a post`, body: item?.title || String(item?.content || "View in Posts").slice(0, 90), senderId });
        } else if (p.includes("/applications")) {
          const cat = item?.category || req.body?.category || "Store";
          const appName = item?.name || item?.title || "new app";
          pushNotif({ title: `${by} added ${appName}`, body: `Now in ${cat} · Tap to view`, senderId });
        } else if (p.includes("/products")) {
          const prodName = item?.name || item?.title || "new item";
          pushNotif({ title: `${by} listed ${prodName}`, body: "Available now in Store", senderId });
        } else if (p.includes("/messages") && !p.includes("/read")) {
          const mediaUrl = String(item?.imageUrl || item?.mediaUrl || item?.fileUrl || req.body?.imageUrl || "");
          const rawText = item?.text || item?.content || item?.message || req.body?.text || req.body?.content || "";
          const isVoice = /\.(m4a|webm|mp3|ogg|wav)(\?|$)/i.test(mediaUrl) || mediaUrl.includes("voice_");
          const isVideo = /\.(mp4|mov|mkv)(\?|$)/i.test(mediaUrl);
          const isImage = /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(mediaUrl) || mediaUrl.startsWith("data:image");
          const msgText = rawText
            ? String(rawText).slice(0, 100)
            : isVoice ? "Voice message"
            : isVideo ? "Video"
            : isImage ? "Photo"
            : mediaUrl ? "Shared a file"
            : "New message";
          const convoMatch = p.match(/\/conversations\/(\d+)\/messages/);
          const convoId = convoMatch ? Number(convoMatch[1]) : Number(item?.conversationId || 0);
          const sId = String(item?.senderId || (req as any).authUser?.id || senderId || "");
          (async () => {
            try {
              let receiverId: string | null = item?.receiverId ? String(item.receiverId) : null;
              if (!receiverId && convoId) {
                const [convo] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convoId)).limit(1);
                if (convo) {
                  const ids = [(convo as any).user1Id, (convo as any).user2Id, (convo as any).participant1Id, (convo as any).participant2Id, (convo as any).userAId, (convo as any).userBId].filter(Boolean).map(String);
                  receiverId = ids.find(id => id !== sId) || null;
                }
              }
              if (!receiverId) return; // Never broadcast private chat messages!
              let senderName = by;
              let senderImage: string | undefined = undefined;
              if (sId && Number(sId)) {
                const [su] = await db.select().from(usersTable).where(eq(usersTable.id, Number(sId))).limit(1);
                if (su?.name) senderName = su.name;
                if ((su as any)?.profilePhoto) senderImage = `https://ks-team-app1.onrender.com/api/users/${sId}/avatar.jpg?t=${Date.now()}`;
              }
              pushNotif({ title: senderName, body: msgText, targetUserId: receiverId, senderId: sId, image: senderImage });
            } catch {}
          })();
        }
      }
    } catch {}
    return origJson(data);
  }) as any;
  next();
});


app.post("/api/notifications/broadcast", (req, res) => {
  const { title, body, senderId } = req.body || {};
  if (!title || !body) return res.status(400).json({ error: "Title and message required" });
  pushNotif({ title: String(title).trim(), body: String(body).trim(), senderId: senderId ? String(senderId) : null });
  res.json({ ok: true });
});

app.get("/api/notifications/feed", (req, res) => {
  const since = Number(req.query.since || 0);
  const uid = req.query.userId ? String(req.query.userId) : "";
  const now = Date.now();
  let incomingCall: CallInvite | null = null;
  if (uid) {
    const inv = activeInvites.get(uid);
    if (inv && inv.status === "ringing" && now - inv.createdAt < 45000) {
      incomingCall = inv;
    }
  }
  if (since === 0) {
    return res.json({ notifications: [], incomingCall, now });
  }
  const items = recentNotifications.filter(n =>
    n.createdAt > since &&
    (!n.targetUserId || (uid && String(n.targetUserId) === uid)) &&
    (!uid || !n.senderId || String(n.senderId) !== uid)
  );
  res.json({ notifications: items, incomingCall, now });
});


app.get("/api/auth/admin-profiles", async (_req, res) => {
  try {
    const all = await db.select().from(usersTable);
    const filtered = all.filter((u: any) => {
      const un = String(u.username || "").toLowerCase();
      return u.role === "admin" || un === "himanshu" || un === "ashish" || un === "aarush";
    });
    res.json(filtered.map((u: any) => ({ username: u.username, name: u.name, profilePhoto: u.profilePhoto })));
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "Failed" });
  }
});


const resetOtps = new Map<string, { otp: string; userId: number; expiresAt: number }>();

app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Please enter your registered Gmail" });
    const all = await db.select().from(usersTable);
    const user = all.find((u: any) => String(u.email || "").trim().toLowerCase() === email);
    if (!user) return res.status(404).json({ error: "No account found with this Gmail" });
    if (!process.env.SMTP_EMAIL || !process.env.SMTP_PASS) {
      return res.status(500).json({ error: "Email service not configured on server" });
    }
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    resetOtps.set(email, { otp, userId: user.id, expiresAt: Date.now() + 10 * 60 * 1000 });
    const transporter = createWebhookTransport({
      service: "gmail",
      auth: { user: process.env.SMTP_EMAIL, pass: process.env.SMTP_PASS },
    });
    await transporter.sendMail({
      from: `"KS Team" <${process.env.SMTP_EMAIL}>`,
      to: email,
      subject: "KS Team - Password Reset Code",
      text: `Your KS Team password reset OTP is ${otp}. It expires in 10 minutes.`,
      html: `<div style="background:#141415;color:#ededed;padding:28px;font-family:system-ui,sans-serif;border-radius:14px;max-width:420px;margin:auto">
        <div style="font-size:18px;font-weight:700;color:#e5a00d;margin-bottom:8px">KS Team</div>
        <div style="font-size:15px;color:#a1a1a6;margin-bottom:18px">Use this 6-digit code to reset your password:</div>
        <div style="background:#232325;border:1px solid #333;border-radius:10px;padding:16px;text-align:center;font-size:30px;font-weight:700;letter-spacing:8px;color:#ededed">${otp}</div>
        <div style="font-size:12px;color:#85858b;margin-top:16px">This code expires in 10 minutes. If you did not request this, ignore this email.</div>
      </div>`,
    });
    res.json({ ok: true, message: "OTP sent to your Gmail" });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "Failed to send OTP" });
  }
});

app.post("/api/auth/reset-password", async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const otp = String(req.body?.otp || "").trim();
    const newPassword = String(req.body?.newPassword || "");
    if (!email || !otp || newPassword.length < 4) {
      return res.status(400).json({ error: "Email, 6-digit OTP, and new password are required" });
    }
    const entry = resetOtps.get(email);
    if (!entry || entry.otp !== otp) return res.status(400).json({ error: "Invalid OTP" });
    if (Date.now() > entry.expiresAt) {
      resetOtps.delete(email);
      return res.status(400).json({ error: "OTP expired. Please request a new one" });
    }
    const hashed = crypto.createHash("sha256").update(newPassword + "ksteam_salt_2024").digest("hex");
    await db.update(usersTable).set({ password: hashed }).where(eq(usersTable.id, entry.userId));
    resetOtps.delete(email);
    res.json({ ok: true, message: "Password updated successfully" });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "Failed to reset password" });
  }
});


const messageReactions = new Map<string, Record<string, string>>();

app.post("/api/messages/:id/react", (req, res) => {
  const msgId = String(req.params.id);
  const { userId, emoji } = req.body || {};
  if (!userId || !emoji) return res.status(400).json({ error: "userId and emoji required" });
  const cur = messageReactions.get(msgId) || {};
  if (cur[String(userId)] === emoji) delete cur[String(userId)];
  else cur[String(userId)] = String(emoji);
  messageReactions.set(msgId, cur);
  res.json({ ok: true, reactions: cur });
});

app.get("/api/messages/reactions", (_req, res) => {
  const out: Record<string, Record<string, string>> = {};
  for (const [k, v] of messageReactions.entries()) {
    if (Object.keys(v).length > 0) out[k] = v;
  }
  res.json({ reactions: out });
});

app.use("/api", router);


const msgReactions: Record<string, Record<string, string>> = {};
const typingState: Record<string, number> = {};

app.get("/api/messages/reactions", (_req, res) => res.json({ reactions: msgReactions }));
app.post("/api/messages/:id/react", (req, res) => {
  const id = String(req.params.id);
  const { userId, emoji } = req.body || {};
  if (!userId || !emoji) return res.status(400).json({ error: "Missing fields" });
  if (!msgReactions[id]) msgReactions[id] = {};
  if (msgReactions[id][String(userId)] === emoji) delete msgReactions[id][String(userId)];
  else msgReactions[id][String(userId)] = emoji;
  res.json({ reactions: msgReactions[id] });
});

app.post("/api/messages/conversations/:id/typing", (req, res) => {
  const key = `${req.params.id}:${req.body?.userId}`;
  typingState[key] = Date.now();
  res.json({ ok: true });
});

app.get("/api/messages/conversations/:id/typing", (req, res) => {
  const key = `${req.params.id}:${req.query?.otherId}`;
  const last = typingState[key] || 0;
  res.json({ typing: Date.now() - last < 4000 });
});

app.delete("/api/messages/conversations/:id", async (req, res) => {
  try {
    const convId = Number(req.params.id);
    const { db, messagesTable } = await import("@workspace/db");
    const { eq } = await import("drizzle-orm");
    await db.delete(messagesTable).where(eq(messagesTable.conversationId, convId));
    res.json({ ok: true });
  } catch (e: any) {
    res.status(500).json({ error: e?.message || "Delete failed" });
  }
});


async function ensureOrderTables() {
  const { db } = await import("@workspace/db");
  const { sql } = await import("drizzle-orm");
  await db.execute(sql`CREATE TABLE IF NOT EXISTS ks_product_files (product_id INTEGER PRIMARY KEY, file_url TEXT NOT NULL, file_name TEXT)`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS ks_coupons (code TEXT PRIMARY KEY, discount_percent INTEGER NOT NULL, created_at TIMESTAMP DEFAULT NOW())`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS ks_orders (id SERIAL PRIMARY KEY, user_id INTEGER, username TEXT, items_json TEXT, total_amount NUMERIC, status TEXT DEFAULT 'pending', utr_number TEXT, created_at TIMESTAMP DEFAULT NOW())`);
  try { await db.execute(sql`ALTER TABLE ks_orders ADD COLUMN IF NOT EXISTS utr_number TEXT`); } catch {}
}

app.get("/api/products/files", async (_req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const r: any = await db.execute(sql`SELECT product_id, file_url, file_name FROM ks_product_files`);
    const map: Record<string, { fileUrl: string; fileName: string }> = {};
    for (const row of (r.rows || r || [])) {
      map[String(row.product_id)] = { fileUrl: row.file_url, fileName: row.file_name || "product-file" };
    }
    res.json({ files: map });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});

app.post("/api/products/:id/file", async (req, res) => {
  try {
    await ensureOrderTables();
    const pid = Number(req.params.id);
    const { fileUrl, fileName } = req.body || {};
    if (!pid || !fileUrl) return res.status(400).json({ error: "Missing fields" });
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    await db.execute(sql`INSERT INTO ks_product_files (product_id, file_url, file_name) VALUES (${pid}, ${fileUrl}, ${fileName || "file"}) ON CONFLICT (product_id) DO UPDATE SET file_url = EXCLUDED.file_url, file_name = EXCLUDED.file_name`);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});


app.get("/api/health", (_req, res) => {
  res.json({ ok: true, ts: Date.now() });
});

app.get("/api/coupons", async (_req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const r: any = await db.execute(sql`SELECT code, discount_percent, created_at FROM ks_coupons ORDER BY created_at DESC`);
    res.json({ coupons: r.rows || r || [] });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});

app.post("/api/coupons", async (req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const rawCode = String(req.body?.code || "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const pct = Math.round(Number(req.body?.discountPercent ?? req.body?.discount_percent ?? 0));
    if (!rawCode || pct < 1 || pct > 100) {
      res.status(400).json({ error: "Enter valid code & discount (1-100%)" });
      return;
    }
    await db.execute(sql`INSERT INTO ks_coupons (code, discount_percent) VALUES (${rawCode}, ${pct}) ON CONFLICT (code) DO UPDATE SET discount_percent = EXCLUDED.discount_percent`);
    res.json({ ok: true, code: rawCode, discount_percent: pct });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed to create coupon" }); }
});

app.delete("/api/coupons/:code", async (req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const code = String(req.params.code || "").trim().toUpperCase();
    await db.execute(sql`DELETE FROM ks_coupons WHERE UPPER(code) = ${code}`);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});

app.post("/api/coupons/validate", async (req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const code = String(req.body?.code || "").trim().toUpperCase();
    if (!code) { res.status(400).json({ valid: false, error: "Empty code" }); return; }
    const r: any = await db.execute(sql`SELECT code, discount_percent FROM ks_coupons WHERE UPPER(code) = ${code} LIMIT 1`);
    const row = (r.rows || r || [])[0];
    if (!row) { res.status(404).json({ valid: false, error: "Invalid coupon code" }); return; }
    res.json({ valid: true, code: row.code, discountPercent: Number(row.discount_percent) });
  } catch (e: any) { res.status(500).json({ valid: false, error: e?.message || "Failed" }); }
});

app.get("/api/orders", async (req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const uid = req.query.userId ? Number(req.query.userId) : null;
    const r: any = uid
      ? await db.execute(sql`SELECT * FROM ks_orders WHERE user_id = ${uid} ORDER BY id DESC`)
      : await db.execute(sql`SELECT * FROM ks_orders ORDER BY id DESC LIMIT 100`);
    res.json({ orders: r.rows || r || [] });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});

app.post("/api/orders", async (req, res) => {
  try {
    await ensureOrderTables();
    const { userId, username, items, totalAmount } = req.body || {};
    if (!userId || !items) return res.status(400).json({ error: "Missing order fields" });
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const itemsJson = typeof items === "string" ? items : JSON.stringify(items);
    const r: any = await db.execute(sql`INSERT INTO ks_orders (user_id, username, items_json, total_amount, status) VALUES (${Number(userId)}, ${String(username || "user")}, ${itemsJson}, ${Number(totalAmount || 0)}, ${Number(totalAmount || 0) <= 0 ? 'approved' : 'pending'}) RETURNING *`);
    res.json({ ok: true, order: (r.rows || r)?.[0] });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Order failed" }); }
});

app.post("/api/orders/:id/approve", async (req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    await db.execute(sql`UPDATE ks_orders SET status = 'approved' WHERE id = ${Number(req.params.id)}`);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Approve failed" }); }
});

app.post("/api/orders/:id/reject", async (req, res) => {
  try {
    await ensureOrderTables();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    await db.execute(sql`UPDATE ks_orders SET status = 'rejected' WHERE id = ${Number(req.params.id)}`);
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Reject failed" }); }
});


app.delete("/api/orders/by-product", async (req, res) => {
  try {
    await ensureOrderTables();
    const uid = Number(req.query.userId || req.body?.userId);
    const pid = Number(req.query.productId || req.body?.productId);
    if (!uid || !pid) return res.status(400).json({ error: "Missing params" });
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const r: any = await db.execute(sql`SELECT id, items_json FROM ks_orders WHERE user_id = ${uid} AND status = 'pending'`);
    for (const row of (r.rows || r || [])) {
      try {
        const items = JSON.parse(row.items_json || "[]");
        if (items.some((it: any) => Number(it.productId) === pid)) {
          await db.execute(sql`DELETE FROM ks_orders WHERE id = ${row.id}`);
        }
      } catch {}
    }
    res.json({ ok: true });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});


(async () => {
  try {
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    await db.execute(sql`DELETE FROM users WHERE LOWER(username) = 'aarush'`);
  } catch {}
})();



// === REAL YOUPI-PG VERIFICATION & DIRECT PRODUCT FILES (RENDER-SAFE) ===
async function ensureYoupiAndFiles() {
  await ensureOrderTables();
  const { db } = await import("@workspace/db");
  const { sql } = await import("drizzle-orm");
  await db.execute(sql`CREATE TABLE IF NOT EXISTS ks_youpi_payments (
    id SERIAL PRIMARY KEY,
    amount NUMERIC NOT NULL,
    utr TEXT,
    raw_text TEXT,
    matched_order_id INTEGER,
    created_at TIMESTAMP DEFAULT NOW()
  )`);
  try { await db.execute(sql`ALTER TABLE ks_product_files ADD COLUMN IF NOT EXISTS file_data TEXT`); } catch {}
  try { await db.execute(sql`ALTER TABLE ks_product_files ADD COLUMN IF NOT EXISTS mime_type TEXT`); } catch {}
}

// Non-colliding product files list
app.get("/api/product-files", async (_req, res) => {
  try {
    await ensureYoupiAndFiles();
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const r: any = await db.execute(sql`SELECT product_id, file_url, file_name, (file_data IS NOT NULL) AS has_data FROM ks_product_files`);
    const map: Record<string, { fileUrl: string; fileName: string }> = {};
    for (const row of (r.rows || r || [])) {
      const url = row.has_data
        ? `https://ks-team-app1.onrender.com/api/product-files/download/${row.product_id}`
        : row.file_url;
      map[String(row.product_id)] = { fileUrl: url, fileName: row.file_name || "product-file" };
    }
    res.json({ files: map });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});

// Direct upload/save product file (base64 data or URL) into PostgreSQL
app.post("/api/product-files/:id", async (req, res) => {
  try {
    await ensureYoupiAndFiles();
    const pid = Number(req.params.id);
    const { fileName, mimeType, fileData, fileUrl } = req.body || {};
    if (!pid || (!fileData && !fileUrl)) return res.status(400).json({ error: "Missing file data" });
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const finalUrl = fileUrl || `https://ks-team-app1.onrender.com/api/product-files/download/${pid}`;
    await db.execute(sql`
      INSERT INTO ks_product_files (product_id, file_url, file_name, file_data, mime_type)
      VALUES (${pid}, ${finalUrl}, ${fileName || "product-file"}, ${fileData || null}, ${mimeType || "application/octet-stream"})
      ON CONFLICT (product_id) DO UPDATE SET
        file_url = EXCLUDED.file_url,
        file_name = EXCLUDED.file_name,
        file_data = EXCLUDED.file_data,
        mime_type = EXCLUDED.mime_type
    `);
    res.json({ ok: true, fileUrl: finalUrl, fileName: fileName || "product-file" });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});

// Direct download endpoint for product files
app.get("/api/product-files/download/:id", async (req, res) => {
  try {
    await ensureYoupiAndFiles();
    const pid = Number(req.params.id);
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");
    const r: any = await db.execute(sql`SELECT file_url, file_name, file_data, mime_type FROM ks_product_files WHERE product_id = ${pid}`);
    const row = (r.rows || r || [])[0];
    if (!row) return res.status(404).send("File not found");
    if (row.file_data) {
      const b64 = String(row.file_data).includes(",") ? String(row.file_data).split(",").pop()! : String(row.file_data);
      const buf = Buffer.from(b64, "base64");
      res.setHeader("Content-Type", row.mime_type || "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename="${String(row.file_name || "file").replace(/"/g, "")}"`);
      return res.send(buf);
    }
    if (row.file_url) return res.redirect(row.file_url);
    res.status(404).send("File not found");
  } catch (e: any) { res.status(500).send(e?.message || "Download failed"); }
});

// Submit UTR: NEVER fake-approves! Only approves if real YouPI-PG webhook already received this UTR & amount
app.post("/api/orders/:id/submit-utr", async (req, res) => {
  try {
    await ensureYoupiAndFiles();
    const orderId = Number(req.params.id);
    const utr = String(req.body?.utr || "").trim();
    if (!/^\d{12}$/.test(utr)) return res.status(400).json({ error: "Please enter a valid 12-digit UPI UTR / Ref number." });
    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");

    // Check duplicate UTR on another approved order
    const dup: any = await db.execute(sql`SELECT id FROM ks_orders WHERE utr_number = ${utr} AND status = 'approved' AND id != ${orderId} LIMIT 1`);
    if ((dup.rows || dup || []).length > 0) {
      return res.status(400).json({ error: "This UTR number has already been used for another order." });
    }

    const ordRes: any = await db.execute(sql`SELECT * FROM ks_orders WHERE id = ${orderId} LIMIT 1`);
    const ord = (ordRes.rows || ordRes || [])[0];
    if (!ord) return res.status(404).json({ error: "Order not found" });

    // Check if real YouPI-PG webhook already recorded this UTR with matching amount
    const payRes: any = await db.execute(sql`
      SELECT * FROM ks_youpi_payments
      WHERE utr = ${utr} AND matched_order_id IS NULL AND amount >= ${Number(ord.total_amount || 0)}
      ORDER BY id DESC LIMIT 1
    `);
    const realPay = (payRes.rows || payRes || [])[0];

    if (realPay) {
      await db.execute(sql`UPDATE ks_orders SET utr_number = ${utr}, status = 'approved' WHERE id = ${orderId}`);
      await db.execute(sql`UPDATE ks_youpi_payments SET matched_order_id = ${orderId} WHERE id = ${realPay.id}`);
      return res.json({ id: orderId, status: "approved", utr, verified: true });
    }

    // No real payment matched yet -> save UTR & keep PENDING (never fake-approve!)
    await db.execute(sql`UPDATE ks_orders SET utr_number = ${utr} WHERE id = ${orderId}`);
    res.json({ id: orderId, status: ord.status || "pending", utr, verified: false, message: "UTR submitted! Waiting for real-time UPI confirmation." });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Failed" }); }
});

// Real YouPI-PG / Android Notification & SMS Observer Webhook
app.post("/api/youpi/webhook", async (req, res) => {
  try {
    await ensureYoupiAndFiles();
    const secret = process.env.YOUPI_WEBHOOK_SECRET || "ks_youpi_live_2026";
    const incomingSecret = String(req.headers["x-youpi-secret"] || req.body?.secret || req.query?.secret || "");
    if (incomingSecret && incomingSecret !== secret) {
      return res.status(401).json({ error: "Invalid webhook secret" });
    }

    const rawText = String(req.body?.text || req.body?.message || req.body?.body || req.body?.title || "");
    let amt = Number(req.body?.amount || 0);
    let utr = String(req.body?.utr || req.body?.ref || "").trim();

    if (!amt && rawText) {
      const m = rawText.match(/(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.\d{1,2})?)/i);
      if (m) amt = Number(m[1].replace(/,/g, ""));
    }
    if (!utr && rawText) {
      const u = rawText.match(/\b(\d{12})\b/);
      if (u) utr = u[1];
    }
    if (!amt || amt <= 0) return res.status(400).json({ error: "No valid payment amount found" });

    const { db } = await import("@workspace/db");
    const { sql } = await import("drizzle-orm");

    // 1. Try matching pending order by exact UTR first, else oldest pending order with exact amount (YouPI-PG FIFO)
    let matched: any = null;
    if (utr) {
      const r1: any = await db.execute(sql`
        SELECT * FROM ks_orders WHERE status = 'pending' AND utr_number = ${utr} AND total_amount <= ${amt} ORDER BY id ASC LIMIT 1
      `);
      matched = (r1.rows || r1 || [])[0];
    }
    if (!matched) {
      const r2: any = await db.execute(sql`
        SELECT * FROM ks_orders WHERE status = 'pending' AND ABS(total_amount - ${amt}) < 0.01 ORDER BY id ASC LIMIT 1
      `);
      matched = (r2.rows || r2 || [])[0];
    }

    const ins: any = await db.execute(sql`
      INSERT INTO ks_youpi_payments (amount, utr, raw_text, matched_order_id)
      VALUES (${amt}, ${utr || null}, ${rawText || null}, ${matched ? matched.id : null})
      RETURNING id
    `);

    if (matched) {
      await db.execute(sql`UPDATE ks_orders SET status = 'approved', utr_number = COALESCE(utr_number, ${utr || null}) WHERE id = ${matched.id}`);
      return res.json({ ok: true, matchedOrderId: matched.id, amount: amt, utr });
    }
    res.json({ ok: true, matchedOrderId: null, recordedPaymentId: (ins.rows || ins || [])[0]?.id, amount: amt, utr });
  } catch (e: any) { res.status(500).json({ error: e?.message || "Webhook failed" }); }
});


app.get("/privacy-policy", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Privacy Policy - KS Team</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 18px;line-height:1.6;color:#111827}h1,h2{color:#111827}p{color:#374151}</style></head><body><h1>Privacy Policy — KS Team</h1><p><strong>Effective Date:</strong> December 2026</p><p>KS Team ("we", "our", "us") operates the KS Team mobile application. This policy explains how we collect, use, and protect your information.</p><h2>1. Information We Collect</h2><p>We collect account information you provide (name, username, email address, profile photo), order records, UPI transaction reference (UTR) numbers for payment verification, and messages you send in Team Chat.</p><h2>2. How We Use Information</h2><p>We use your data solely to provide digital product downloads, verify UPI orders, send account OTPs/notifications, and provide customer support.</p><h2>3. Data Sharing & Security</h2><p>We do not sell your personal information to third parties. Data is stored securely on encrypted servers.</p><h2>4. Account Deletion & Contact</h2><p>To request account or data deletion, email us at <strong>sh4rmaam@gmail.com</strong> or message WhatsApp <strong>+91 6367689041</strong>.</p></body></html>`);
});

export default app;
