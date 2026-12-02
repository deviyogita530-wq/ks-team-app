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
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));


const callRooms = new Map<string, { offer?: any; answer?: any; callerIce: any[]; calleeIce: any[]; updated: number }>();

app.post("/api/call-room/:roomId", (req, res) => {
  const { roomId } = req.params;
  const { action, payload } = req.body || {};
  let room = callRooms.get(roomId);
  if (!room || action === "reset") {
    room = { callerIce: [], calleeIce: [], updated: Date.now() };
    callRooms.set(roomId, room);
  }
  room.updated = Date.now();
  if (action === "offer") room.offer = payload;
  if (action === "answer") room.answer = payload;
  if (action === "callerIce" && payload) room.callerIce.push(payload);
  if (action === "calleeIce" && payload) room.calleeIce.push(payload);
  res.json(room);
});

app.get("/api/call-room/:roomId", (req, res) => {
  res.json(callRooms.get(req.params.roomId) || { callerIce: [], calleeIce: [] });
});

app.get("/call-room", (req, res) => {
  const room = String(req.query.room || "room").replace(/[^a-zA-Z0-9_-]/g, "");
  const type = req.query.type === "video" ? "video" : "audio";
  const name = String(req.query.name || "KS Team Call").replace(/</g, "&lt;");
  const avatar = String(req.query.avatar || "").replace(/"/g, "");
  res.type("html").send(`<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><style>
  *{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,sans-serif}
  body{background:#020208;color:#fff;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:28px 16px}
  #remote{position:fixed;inset:0;width:100%;height:100%;object-fit:cover;background:#090915;z-index:0}
  #local{position:fixed;top:18px;right:16px;width:104px;height:146px;border-radius:14px;object-fit:cover;border:2px solid #7c3aed;z-index:2;display:${type==="video"?"block":"none"}}
  .top{z-index:2;text-align:center;margin-top:36px}
  .av{width:88px;height:88px;border-radius:44px;background:linear-gradient(135deg,#7c3aed,#06b6d4);display:${type==="audio"?"flex":"none"};align-items:center;justify-content:center;font-size:34px;font-weight:700;margin:0 auto 14px}
  .st{color:#9ca3af;margin-top:6px;font-size:14px}
  .bar{z-index:2;display:flex;gap:18px;margin-bottom:18px}
  button{width:56px;height:56px;border-radius:28px;border:none;font-size:20px;color:#fff;background:#1f2937}
  button.off{background:#dc2626}
  </style></head><body>
  <video id="remote" autoplay playsinline></video>
  <video id="local" autoplay playsinline muted></video>
  <div class="top"><div class="av" style="overflow:hidden">${avatar ? `<img src="${avatar}" style="width:100%;height:100%;object-fit:cover" />` : name.slice(0,2).toUpperCase()}</div><h2>${name}</h2><div id="st" class="st">Connecting ${type} call...</div></div>
  <div class="bar"><button id="mute">🎙️</button>${type==="video"?"<button id=\"cam\">📷</button>":""}</div>
  <script>
  const room="${room}", isVideo=${type==="video"};
  let pc, stream, muted=false, camOff=false, isCaller=false, added=new Set();
  const st=t=>document.getElementById("st").textContent=t;
  async function post(action,payload){return (await fetch("/api/call-room/"+room,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,payload})})).json();}
  async function start(){
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true,video:isVideo});
      document.getElementById("local").srcObject=stream;
      pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
      stream.getTracks().forEach(t=>pc.addTrack(t,stream));
      pc.ontrack=e=>{document.getElementById("remote").srcObject=e.streams[0];st("Connected");};
      pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")st("Connected");};
      const cur=await (await fetch("/api/call-room/"+room)).json();
      const fresh=cur.offer && cur.updated && (Date.now()-cur.updated<45000) && !cur.answer;
      isCaller=!fresh;
      pc.onicecandidate=e=>{if(e.candidate)post(isCaller?"callerIce":"calleeIce",e.candidate);};
      if(isCaller){
        await post("reset");
        const offer=await pc.createOffer();
        await pc.setLocalDescription(offer);
        await post("offer",offer);
        st("Ringing... waiting for other user");
      }else{
        await pc.setRemoteDescription(new RTCSessionDescription(cur.offer));
        const ans=await pc.createAnswer();
        await pc.setLocalDescription(ans);
        await post("answer",ans);
        st("Connecting...");
      }
      setInterval(async()=>{
        const d=await (await fetch("/api/call-room/"+room)).json();
        if(isCaller && d.answer && !pc.currentRemoteDescription){await pc.setRemoteDescription(new RTCSessionDescription(d.answer));}
        const list=isCaller?(d.calleeIce||[]):(d.callerIce||[]);
        for(const c of list){const k=JSON.stringify(c);if(!added.has(k)){added.add(k);try{await pc.addIceCandidate(new RTCIceCandidate(c));}catch{}}}
      },1500);
    }catch(e){st("Mic/Camera error: "+e.message);}
  }
  document.getElementById("mute").onclick=e=>{muted=!muted;stream?.getAudioTracks().forEach(t=>t.enabled=!muted);e.target.classList.toggle("off",muted);};
  const camBtn=document.getElementById("cam");
  if(camBtn)camBtn.onclick=e=>{camOff=!camOff;stream?.getVideoTracks().forEach(t=>t.enabled=!camOff);e.target.classList.toggle("off",camOff);};
  start();
  </script></body></html>`);
});


type NotifEvent = { id: string; title: string; body: string; targetUserId?: number | string | null; senderId?: number | string | null; createdAt: number };
const recentNotifications: NotifEvent[] = [];

function pushNotif(ev: Omit<NotifEvent, "id" | "createdAt">) {
  recentNotifications.push({ ...ev, id: String(Date.now()) + Math.random().toString(36).slice(2, 6), createdAt: Date.now() });
  if (recentNotifications.length > 60) recentNotifications.shift();
}

app.use("/api", (req, res, next) => {
  if (req.method !== "POST") return next();
  const origJson = res.json.bind(res);
  res.json = ((data: any) => {
    try {
      if (res.statusCode >= 200 && res.statusCode < 300 && data && typeof data === "object") {
        const p = req.path || "";
        const item = data.video || data.reel || data.post || data.application || data.product || data.message || data.call || data;
        const by = item?.authorName || item?.uploaderName || item?.adminName || item?.senderName || item?.user?.name || req.body?.authorName || "KS Team Admin";
        const senderId = item?.userId || item?.authorId || item?.senderId || item?.callerId || null;
        if (p.startsWith("/videos")) {
          pushNotif({ title: `${by} posted a video`, body: item?.title || "Open Videos to watch", senderId });
        } else if (p.startsWith("/reels")) {
          pushNotif({ title: `${by} shared a reel`, body: item?.title || item?.caption || "Open Reels to watch", senderId });
        } else if (p.startsWith("/posts")) {
          pushNotif({ title: `${by} shared a post`, body: item?.title || String(item?.content || "View in Posts").slice(0, 90), senderId });
        } else if (p.startsWith("/applications")) {
          const cat = item?.category || req.body?.category || "Store";
          const appName = item?.name || item?.title || "new app";
          pushNotif({ title: `${by} added ${appName}`, body: `Now in ${cat} · Tap to view`, senderId });
        } else if (p.startsWith("/products")) {
          const prodName = item?.name || item?.title || "new item";
          pushNotif({ title: `${by} listed ${prodName}`, body: "Available now in Store", senderId });
        } else if (p.startsWith("/messages")) {
          const isVoice = String(item?.imageUrl || "").includes("voice") || item?.mediaType === "audio";
          const msgText = item?.content ? String(item.content).slice(0, 90) : (isVoice ? "Voice note" : "Sent a photo");
          pushNotif({ title: `${by}`, body: msgText, targetUserId: item?.receiverId || req.body?.receiverId, senderId });
        } else if (p.startsWith("/calls") && !p.includes("candidates")) {
          pushNotif({ title: `${by}`, body: item?.type === "video" ? "Incoming video call" : "Incoming audio call", targetUserId: item?.calleeId || req.body?.calleeId, senderId });
        }
      }
    } catch {}
    return origJson(data);
  }) as any;
  next();
});

app.get("/api/notifications/feed", (req, res) => {
  const since = Number(req.query.since || 0);
  const uid = req.query.userId ? String(req.query.userId) : "";
  const items = recentNotifications.filter(n =>
    n.createdAt > since &&
    (!n.targetUserId || (uid && String(n.targetUserId) === uid)) &&
    (!uid || !n.senderId || String(n.senderId) !== uid)
  );
  res.json({ notifications: items, now: Date.now() });
});

app.use("/api", router);

export default app;
