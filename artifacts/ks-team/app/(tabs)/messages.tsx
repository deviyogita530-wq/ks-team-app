import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  TextInput,
  ActivityIndicator,
  Platform,
  Modal,
  KeyboardAvoidingView,
  Image,
  Dimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown } from "react-native-reanimated";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/auth";
import { API_BASE } from "@/utils/apiBase";
import { ProfileImage } from "@/components/ProfileImage";
import { webSafeAlert } from "@/utils/alert";

const ADMIN_USERNAMES = ["himanshu", "ashish", "aarush"];
const ADMIN_GRADIENTS: Record<string, [string, string]> = {
  himanshu: [Colors.dark.neonCyan, Colors.dark.neonPurple],
  ashish: [Colors.dark.neonPurple, Colors.dark.neonPink],
  aarush: [Colors.dark.neonPink, "#FF6B00"],
};

const TAB_BAR_HEIGHT = 64;
const SCREEN_WIDTH = Dimensions.get("window").width;
const MAX_IMAGE_WIDTH = Math.min(SCREEN_WIDTH * 0.65, 280);

interface OtherUser {
  id: number;
  username: string;
  name: string;
  role: string;
  profilePhoto: string | null;
}

interface ConversationItem {
  id: number;
  otherUser: OtherUser;
  lastMessageText: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
}

interface MessageItem {
  id: number;
  conversationId: number;
  senderId: number;
  text: string;
  imageUrl: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

function getInitials(name: string) {
  return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (weeks < 4) return `${weeks}w`;
  return new Date(dateStr).toLocaleDateString();
}

function seenTimeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return "Seen just now";
  const mins = Math.floor(secs / 60);
  if (mins === 1) return "Seen 1 minute ago";
  if (mins < 60) return `Seen ${mins} minutes ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs === 1) return "Seen 1 hour ago";
  if (hrs < 24) return `Seen ${hrs} hours ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "Seen yesterday";
  if (days < 7) return `Seen ${days} days ago`;
  return `Seen ${new Date(dateStr).toLocaleDateString()}`;
}

function formatMessageTime(dateStr: string) {
  const d = new Date(dateStr);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (isToday) return time;
  if (isYesterday) return `Yesterday ${time}`;
  return `${d.toLocaleDateString()} ${time}`;
}

function formatRecordingTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function UserAvatar({ user, size, showOnline }: { user: OtherUser; size: number; showOnline?: boolean }) {
  const isAdmin = ADMIN_USERNAMES.includes(user.username.toLowerCase());
  const gradient = isAdmin
    ? ADMIN_GRADIENTS[user.username.toLowerCase()] || [Colors.dark.neonCyan, Colors.dark.neonPurple]
    : [Colors.dark.neonCyan, Colors.dark.neonGreen];

  if (user.profilePhoto) {
    return (
      <View style={{ position: "relative" }}>
        <ProfileImage uri={user.profilePhoto} size={size} />
        {isAdmin && (
          <View style={[avatarStyles.adminDot, { backgroundColor: gradient[0] }]}>
            <Ionicons name="shield-checkmark" size={8} color="#fff" />
          </View>
        )}
        {showOnline && isAdmin && <View style={avatarStyles.onlineDot} />}
      </View>
    );
  }

  return (
    <View style={{ position: "relative" }}>
      <LinearGradient colors={gradient} style={[avatarStyles.placeholder, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[avatarStyles.initials, { fontSize: size * 0.35 }]}>{getInitials(user.name)}</Text>
      </LinearGradient>
      {isAdmin && (
        <View style={[avatarStyles.adminDot, { backgroundColor: gradient[0] }]}>
          <Ionicons name="shield-checkmark" size={8} color="#fff" />
        </View>
      )}
      {showOnline && isAdmin && <View style={avatarStyles.onlineDot} />}
    </View>
  );
}

const avatarStyles = StyleSheet.create({
  placeholder: { alignItems: "center", justifyContent: "center" },
  initials: { color: "#fff", fontFamily: "Inter_700Bold" },
  adminDot: {
    position: "absolute", bottom: -1, right: -1, width: 16, height: 16, borderRadius: 8,
    alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: Colors.dark.background,
  },
  onlineDot: {
    position: "absolute", bottom: 1, right: 1, width: 12, height: 12, borderRadius: 6,
    backgroundColor: "#44D62C", borderWidth: 2, borderColor: Colors.dark.background,
  },
});

function NewConversationModal({ visible, onClose, onSelect, token }: {
  visible: boolean; onClose: () => void; onSelect: (user: OtherUser) => void; token: string;
}) {
  const [users, setUsers] = useState<OtherUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    fetch(`${API_BASE}/api/messages/users-list`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json()).then(data => { setUsers(data); setLoading(false); }).catch(() => setLoading(false));
  }, [visible]);

  const filtered = users.filter(u =>
    u.name.toLowerCase().includes(search.toLowerCase()) || u.username.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={modalStyles.overlay}>
        <View style={modalStyles.container}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} />
          <View style={modalStyles.handle} />
          <View style={modalStyles.header}>
            <View style={{ width: 28 }} />
            <Text style={modalStyles.title}>New Message</Text>
            <Pressable onPress={onClose} hitSlop={12}><Feather name="x" size={22} color={Colors.dark.textSecondary} /></Pressable>
          </View>
          <View style={modalStyles.searchRow}>
            <Text style={modalStyles.toLabel}>To:</Text>
            <TextInput style={modalStyles.searchInput} value={search} onChangeText={setSearch} placeholder="Search..." placeholderTextColor={Colors.dark.textMuted} autoFocus />
          </View>
          {loading ? <ActivityIndicator color={Colors.dark.neonCyan} style={{ marginTop: 40 }} /> : (
            <FlatList data={filtered} keyExtractor={u => String(u.id)} renderItem={({ item }) => (
              <Pressable style={modalStyles.userRow} onPress={() => onSelect(item)}>
                <UserAvatar user={item} size={48} />
                <View style={modalStyles.userInfo}>
                  <Text style={modalStyles.userName}>{item.name}</Text>
                  <Text style={modalStyles.userHandle}>@{item.username}</Text>
                </View>
              </Pressable>
            )} ListEmptyComponent={<Text style={modalStyles.emptyText}>No users found</Text>} contentContainerStyle={{ paddingBottom: 40 }} />
          )}
        </View>
      </View>
    </Modal>
  );
}

const modalStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  container: { height: "85%", borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden", padding: 16 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.15)", alignSelf: "center", marginBottom: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  title: { fontSize: 18, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  searchRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 4, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: Colors.dark.border, marginBottom: 8 },
  toLabel: { color: Colors.dark.text, fontFamily: "Inter_600SemiBold", fontSize: 16, marginRight: 12 },
  searchInput: { flex: 1, color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 16 },
  userRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 4, gap: 14 },
  userInfo: { flex: 1 },
  userName: { color: Colors.dark.text, fontFamily: "Inter_600SemiBold", fontSize: 15 },
  userHandle: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 2 },
  emptyText: { color: Colors.dark.textMuted, textAlign: "center", marginTop: 40, fontFamily: "Inter_400Regular" },
});

function MessageActionMenu({ visible, onClose, onUnsend, onDelete, isMine }: {
  visible: boolean; onClose: () => void; onUnsend: () => void; onDelete: () => void; isMine: boolean;
}) {
  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={menuStyles.overlay} onPress={onClose}>
        <View style={menuStyles.menu}>
          {isMine && (
            <Pressable style={menuStyles.menuItem} onPress={onUnsend}>
              <Ionicons name="arrow-undo-outline" size={18} color={Colors.dark.neonCyan} />
              <Text style={[menuStyles.menuText, { color: Colors.dark.text }]}>Unsend</Text>
            </Pressable>
          )}
          <Pressable style={menuStyles.menuItem} onPress={onDelete}>
            <Ionicons name="trash-outline" size={18} color={Colors.dark.error} />
            <Text style={[menuStyles.menuText, { color: Colors.dark.error }]}>Remove for me</Text>
          </Pressable>
        </View>
      </Pressable>
    </Modal>
  );
}

const menuStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", alignItems: "center" },
  menu: {
    backgroundColor: Colors.dark.surface, borderRadius: 14, paddingVertical: 6, paddingHorizontal: 6,
    minWidth: 180, borderWidth: 1, borderColor: Colors.dark.border, elevation: 8,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 12,
  },
  menuItem: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 16, gap: 12, borderRadius: 8 },
  menuText: { fontFamily: "Inter_600SemiBold", fontSize: 15 },
});

function CallingModal({ visible, callType, otherUser, isIncoming, callDuration, localStream, remoteStream, onAnswer, onReject, onEnd }: {
  visible: boolean; callType: "audio" | "video"; otherUser: OtherUser | null; isIncoming: boolean;
  callDuration: number; localStream: MediaStream | null; remoteStream: MediaStream | null;
  onAnswer: () => void; onReject: () => void; onEnd: () => void;
}) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteStream) {
      if (callType === "video" && remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play().catch(() => {});
      }
    }
  }, [remoteStream, callType]);

  if (!visible || !otherUser) return null;

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  const isConnected = callDuration > 0;
  const isVideoCall = callType === "video";
  const isWeb = Platform.OS === "web";

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onEnd}>
      <View style={callModalStyles.overlay}>
        <LinearGradient colors={["#050510", "#0D0D2E", "#050510"]} style={StyleSheet.absoluteFill} />

        {isWeb && (
          <audio ref={remoteAudioRef as any} autoPlay playsInline style={{ display: "none" } as any} />
        )}

        {isWeb && isVideoCall && remoteStream && (
          <View style={StyleSheet.absoluteFill}>
            <video ref={remoteVideoRef as any} autoPlay playsInline style={{ width: "100%", height: "100%", objectFit: "cover" } as any} />
          </View>
        )}

        {isWeb && isVideoCall && localStream && isConnected && (
          <View style={callModalStyles.localVideo}>
            <video ref={localVideoRef as any} autoPlay playsInline muted style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 12 } as any} />
          </View>
        )}

        {(!isVideoCall || !isConnected) && (
          <View style={callModalStyles.content}>
            <View style={callModalStyles.avatarWrap}>
              <View style={callModalStyles.pulseRing} />
              <UserAvatar user={otherUser} size={100} />
            </View>
            <Text style={callModalStyles.name}>{otherUser.name}</Text>
            <Text style={callModalStyles.status}>
              {isConnected ? formatDuration(callDuration) : isIncoming ? `Incoming ${callType} call...` : "Calling..."}
            </Text>
          </View>
        )}

        <View style={callModalStyles.actions}>
          {isIncoming && !isConnected ? (
            <>
              <Pressable style={[callModalStyles.actionBtn, { backgroundColor: Colors.dark.error }]} onPress={onReject}>
                <Ionicons name="call" size={28} color="#fff" style={{ transform: [{ rotate: "135deg" }] }} />
              </Pressable>
              <Pressable style={[callModalStyles.actionBtn, { backgroundColor: "#44D62C" }]} onPress={onAnswer}>
                <Ionicons name={isVideoCall ? "videocam" : "call"} size={28} color="#fff" />
              </Pressable>
            </>
          ) : (
            <Pressable style={[callModalStyles.actionBtn, { backgroundColor: Colors.dark.error }]} onPress={onEnd}>
              <Ionicons name="call" size={28} color="#fff" style={{ transform: [{ rotate: "135deg" }] }} />
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const callModalStyles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "center", alignItems: "center" },
  content: { alignItems: "center", marginBottom: 80 },
  avatarWrap: { position: "relative", marginBottom: 24, alignItems: "center", justifyContent: "center" },
  pulseRing: { position: "absolute", width: 140, height: 140, borderRadius: 70, borderWidth: 2, borderColor: "rgba(0,245,255,0.3)" },
  name: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 24 },
  status: { color: "rgba(255,255,255,0.7)", fontFamily: "Inter_400Regular", fontSize: 16, marginTop: 8 },
  actions: { position: "absolute", bottom: 80, flexDirection: "row", gap: 60, alignItems: "center" },
  actionBtn: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  localVideo: {
    position: "absolute", top: 40, right: 16, width: 120, height: 160, borderRadius: 12, overflow: "hidden",
    borderWidth: 2, borderColor: "rgba(0,245,255,0.3)", zIndex: 10,
  },
});

function isVideoUrl(url: string | null) {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes("video/") || lower.endsWith(".mp4") || lower.endsWith(".mov") || lower.endsWith(".webm") || lower.endsWith(".avi");
}

function isAudioUrl(url: string | null) {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes("audio/") || lower.endsWith(".mp3") || lower.endsWith(".wav") || lower.endsWith(".ogg") || lower.endsWith(".m4a") || lower.endsWith(".webm");
}

function ChatView({ conversation, onBack, token, userId }: {
  conversation: ConversationItem; onBack: () => void; token: string; userId: number;
}) {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [actionMenu, setActionMenu] = useState<{ visible: boolean; messageId: number | null; isMine: boolean }>({
    visible: false, messageId: null, isMine: false,
  });
  const [callState, setCallState] = useState<{
    active: boolean; callId: number | null; type: "audio" | "video"; isIncoming: boolean; duration: number;
  }>({ active: false, callId: null, type: "audio", isIncoming: false, duration: 0 });
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [resolvedImages, setResolvedImages] = useState<Record<string, string>>({});
  const [imageSizes, setImageSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const flatListRef = useRef<FlatList>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callDurationRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const addedCandidatesRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";

  const resolveMediaUrl = useCallback(async (objectPath: string) => {
    if (!objectPath || !objectPath.startsWith("/objects/")) return;
    if (resolvedImages[objectPath]) return;
    try {
      const r = await fetch(`${API_BASE}/api/storage/resolve-url?path=${encodeURIComponent(objectPath)}`);
      if (r.ok) {
        const data = await r.json();
        setResolvedImages(prev => ({ ...prev, [objectPath]: data.url }));
        if (data.url && !isVideoUrl(objectPath) && !isAudioUrl(objectPath)) {
          Image.getSize(data.url, (w: number, h: number) => {
            const scale = MAX_IMAGE_WIDTH / w;
            setImageSizes(prev => ({ ...prev, [objectPath]: { w: MAX_IMAGE_WIDTH, h: Math.min(h * scale, 400) } }));
          }, () => {});
        }
      }
    } catch {}
  }, [resolvedImages]);

  useEffect(() => {
    messages.forEach(m => {
      if (m.imageUrl && m.imageUrl.startsWith("/objects/") && !resolvedImages[m.imageUrl]) {
        resolveMediaUrl(m.imageUrl);
      }
    });
  }, [messages]);

  const fetchMessages = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/messages/conversations/${conversation.id}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setMessages(await res.json());
    } catch {}
  }, [conversation.id, token]);

  const markRead = useCallback(async () => {
    try {
      await fetch(`${API_BASE}/api/messages/conversations/${conversation.id}/read`, {
        method: "POST", headers: { Authorization: `Bearer ${token}` },
      });
    } catch {}
  }, [conversation.id, token]);

  useEffect(() => {
    setLoading(true);
    fetchMessages().then(() => { setLoading(false); markRead(); });
    pollRef.current = setInterval(() => { fetchMessages(); markRead(); }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [fetchMessages, markRead]);

  useEffect(() => {
    if (messages.length > 0 && !loading) {
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: false }), 100);
    }
  }, [messages.length, loading]);

  const handleSend = async () => {
    if (!inputText.trim() || sending) return;
    const text = inputText.trim();
    setInputText("");
    setSending(true);
    const optimistic: MessageItem = {
      id: Date.now(), conversationId: conversation.id, senderId: userId,
      text, imageUrl: null, isRead: false, readAt: null, createdAt: new Date().toISOString(),
    };
    setMessages(prev => [...prev, optimistic]);
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 50);
    try {
      const res = await fetch(`${API_BASE}/api/messages/conversations/${conversation.id}/messages`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text }),
      });
      if (res.ok) {
        const msg = await res.json();
        setMessages(prev => prev.map(m => m.id === optimistic.id ? msg : m));
      }
    } catch {}
    setSending(false);
  };

  const uploadAndSendMedia = async (file: File | Blob, fileName: string, contentType: string) => {
    setUploadingMedia(true);
    try {
      const urlRes = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: fileName, contentType, size: file.size }),
      });
      if (!urlRes.ok) throw new Error("Upload URL failed");
      const { uploadURL, objectPath } = await urlRes.json();
      await fetch(uploadURL, { method: "PUT", body: file, headers: { "Content-Type": contentType } });

      const optimistic: MessageItem = {
        id: Date.now(), conversationId: conversation.id, senderId: userId,
        text: "", imageUrl: objectPath, isRead: false, readAt: null, createdAt: new Date().toISOString(),
      };
      setMessages(prev => [...prev, optimistic]);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 50);

      const res = await fetch(`${API_BASE}/api/messages/conversations/${conversation.id}/messages`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text: "", imageUrl: objectPath }),
      });
      if (res.ok) {
        const msg = await res.json();
        setMessages(prev => prev.map(m => m.id === optimistic.id ? msg : m));
      }
    } catch {
      webSafeAlert("Error", "Failed to send media");
    }
    setUploadingMedia(false);
  };

  const handlePickMedia = () => {
    if (isWeb) {
      if (!fileInputRef.current) {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*,video/*";
        input.style.display = "none";
        input.onchange = (e: any) => {
          const file = e.target?.files?.[0];
          if (file) uploadAndSendMedia(file, file.name, file.type);
          input.value = "";
        };
        document.body.appendChild(input);
        fileInputRef.current = input;
      }
      fileInputRef.current.click();
    }
  };

  const startRecording = async () => {
    if (!isWeb) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      recordingChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordingChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(recordingChunksRef.current, { type: "audio/webm" });
        if (blob.size > 0) {
          await uploadAndSendMedia(blob, `voice_${Date.now()}.webm`, "audio/webm");
        }
        recordingChunksRef.current = [];
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingTime(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch {
      webSafeAlert("Error", "Could not access microphone. Please allow permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingTime(0);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.ondataavailable = null;
      mediaRecorderRef.current.onstop = null;
      if (mediaRecorderRef.current.state === "recording") {
        mediaRecorderRef.current.stop();
      }
      const stream = mediaRecorderRef.current.stream;
      stream.getTracks().forEach(t => t.stop());
    }
    mediaRecorderRef.current = null;
    recordingChunksRef.current = [];
    setIsRecording(false);
    setRecordingTime(0);
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  };

  const handleMessageTap = (item: MessageItem) => {
    const isMine = item.senderId === userId;
    if (isVideoUrl(item.imageUrl) && !item.text) return;
    if (isAudioUrl(item.imageUrl) && !item.text) return;
    setActionMenu({ visible: true, messageId: item.id, isMine });
  };

  const handleUnsend = async () => {
    if (!actionMenu.messageId) return;
    const msgId = actionMenu.messageId;
    setActionMenu({ visible: false, messageId: null, isMine: false });
    setMessages(prev => prev.filter(m => m.id !== msgId));
    try {
      await fetch(`${API_BASE}/api/messages/conversations/${conversation.id}/messages/${msgId}`, {
        method: "DELETE", headers: { Authorization: `Bearer ${token}` },
      });
    } catch {}
    fetchMessages();
  };

  const handleDeleteLocal = () => {
    if (!actionMenu.messageId) return;
    const msgId = actionMenu.messageId;
    setActionMenu({ visible: false, messageId: null, isMine: false });
    setMessages(prev => prev.filter(m => m.id !== msgId));
  };

  const ICE_SERVERS = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
  ];

  const createPeerConnection = () => {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        setRemoteStream(event.streams[0]);
      }
    };
    peerConnectionRef.current = pc;
    addedCandidatesRef.current = new Set();
    return pc;
  };

  const startCall = async (type: "audio" | "video") => {
    if (!isWeb) {
      webSafeAlert("Info", "Calls are available on web only");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === "video",
      });
      setLocalStream(stream);

      const pc = createPeerConnection();
      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      const iceCandidates: RTCIceCandidate[] = [];
      let iceSendTimeout: ReturnType<typeof setTimeout> | null = null;

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          iceCandidates.push(event.candidate);
          if (iceSendTimeout) clearTimeout(iceSendTimeout);
          iceSendTimeout = setTimeout(async () => {
            if (iceCandidates.length > 0 && callState.callId || true) {
              try {
                const cId = callState.callId || (pc as any).__callId;
                if (cId) {
                  await fetch(`${API_BASE}/api/calls/${cId}/candidates`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ candidates: iceCandidates.map(c => c.toJSON()) }),
                  });
                  iceCandidates.length = 0;
                }
              } catch {}
            }
          }, 1000);
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const res = await fetch(`${API_BASE}/api/calls`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ calleeId: conversation.otherUser.id, type, offer: JSON.stringify(offer) }),
      });
      if (!res.ok) {
        const err = await res.json();
        webSafeAlert("Call Failed", err.error || "Could not start call");
        stream.getTracks().forEach(t => t.stop());
        setLocalStream(null);
        pc.close();
        peerConnectionRef.current = null;
        return;
      }
      const call = await res.json();
      (pc as any).__callId = call.id;
      setCallState({ active: true, callId: call.id, type, isIncoming: false, duration: 0 });

      setTimeout(async () => {
        if (iceCandidates.length > 0) {
          try {
            await fetch(`${API_BASE}/api/calls/${call.id}/candidates`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ candidates: iceCandidates.map(c => c.toJSON()) }),
            });
            iceCandidates.length = 0;
          } catch {}
        }
      }, 2000);

      callPollRef.current = setInterval(async () => {
        try {
          const r = await fetch(`${API_BASE}/api/calls/${call.id}`, { headers: { Authorization: `Bearer ${token}` } });
          if (r.ok) {
            const data = await r.json();
            if (data.status === "ongoing" && data.answer) {
              if (pc.remoteDescription === null) {
                try {
                  await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(data.answer)));
                } catch {}
              }
              if (data.calleeCandidates) {
                const remoteCandidates = JSON.parse(data.calleeCandidates);
                for (const c of remoteCandidates) {
                  const key = c.candidate || JSON.stringify(c);
                  if (!addedCandidatesRef.current.has(key)) {
                    addedCandidatesRef.current.add(key);
                    try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
                  }
                }
              }
              if (!callDurationRef.current) {
                callDurationRef.current = setInterval(() => {
                  setCallState(prev => ({ ...prev, duration: prev.duration + 1 }));
                }, 1000);
              }
            }
            if (data.status === "ended" || data.status === "rejected" || data.status === "missed") {
              endCallCleanup();
            }
          }
        } catch {}
      }, 2000);
    } catch (err: any) {
      webSafeAlert("Error", "Could not access microphone/camera. Please allow permissions.");
    }
  };

  const endCall = async () => {
    if (callState.callId) {
      try {
        await fetch(`${API_BASE}/api/calls/${callState.callId}/end`, {
          method: "POST", headers: { Authorization: `Bearer ${token}` },
        });
      } catch {}
    }
    endCallCleanup();
  };

  const endCallCleanup = () => {
    if (callPollRef.current) clearInterval(callPollRef.current);
    if (callDurationRef.current) clearInterval(callDurationRef.current);
    callPollRef.current = null;
    callDurationRef.current = null;
    if (localStream) { localStream.getTracks().forEach(t => t.stop()); setLocalStream(null); }
    setRemoteStream(null);
    if (peerConnectionRef.current) { peerConnectionRef.current.close(); peerConnectionRef.current = null; }
    addedCandidatesRef.current = new Set();
    setCallState({ active: false, callId: null, type: "audio", isIncoming: false, duration: 0 });
  };

  useEffect(() => {
    return () => {
      if (callPollRef.current) clearInterval(callPollRef.current);
      if (callDurationRef.current) clearInterval(callDurationRef.current);
      if (peerConnectionRef.current) peerConnectionRef.current.close();
      if (localStream) localStream.getTracks().forEach(t => t.stop());
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const other = conversation.otherUser;

  const lastReadIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId === userId && messages[i].isRead) return i;
    }
    return -1;
  })();

  const getMediaUrl = (item: MessageItem) => {
    if (!item.imageUrl) return null;
    if (resolvedImages[item.imageUrl]) return resolvedImages[item.imageUrl];
    return `${API_BASE}/api/storage/objects${item.imageUrl.replace("/objects", "")}`;
  };

  const renderMessage = ({ item, index }: { item: MessageItem; index: number }) => {
    const isMine = item.senderId === userId;
    const showSeenLabel = isMine && item.isRead && index === lastReadIndex;
    const mediaUrl = getMediaUrl(item);
    const imgSize = item.imageUrl && imageSizes[item.imageUrl] ? imageSizes[item.imageUrl] : { w: MAX_IMAGE_WIDTH, h: 200 };
    const isVideo = isVideoUrl(item.imageUrl);
    const isAudio = isAudioUrl(item.imageUrl);

    return (
      <Pressable
        onPress={() => handleMessageTap(item)}
        style={[chatStyles.messageRow, isMine ? chatStyles.myRow : chatStyles.theirRow]}
      >
        {!isMine && <UserAvatar user={other} size={24} />}
        <View>
          <View style={[chatStyles.bubble, isMine ? chatStyles.myBubble : chatStyles.theirBubble, (item.imageUrl && !item.text) && chatStyles.mediaBubble]}>
            {item.imageUrl && mediaUrl && (
              isAudio && isWeb ? (
                <View style={chatStyles.voiceMessageWrap}>
                  <Ionicons name="mic" size={18} color={isMine ? "#fff" : Colors.dark.neonCyan} />
                  <audio src={mediaUrl} controls style={{ height: 36, flex: 1, maxWidth: MAX_IMAGE_WIDTH - 40 } as any} />
                </View>
              ) : isVideo && isWeb ? (
                <View style={{ width: MAX_IMAGE_WIDTH, maxHeight: 300, borderRadius: 12, overflow: "hidden", marginBottom: item.text ? 4 : 0 }}>
                  <video
                    src={mediaUrl}
                    controls
                    preload="metadata"
                    style={{ width: "100%", maxHeight: 300, objectFit: "contain", borderRadius: 12, backgroundColor: "#000" } as any}
                    onError={(e: any) => { e.target.style.display = "none"; }}
                  />
                </View>
              ) : !isVideo && !isAudio ? (
                <Image
                  source={{ uri: mediaUrl }}
                  style={{ width: imgSize.w, height: imgSize.h, borderRadius: 12, marginBottom: item.text ? 4 : 0 }}
                  resizeMode="cover"
                  onLoad={(e: any) => {
                    if (e?.nativeEvent?.source && item.imageUrl) {
                      const { width, height } = e.nativeEvent.source;
                      if (width && height) {
                        const scale = MAX_IMAGE_WIDTH / width;
                        setImageSizes(prev => ({ ...prev, [item.imageUrl!]: { w: MAX_IMAGE_WIDTH, h: Math.min(height * scale, 400) } }));
                      }
                    }
                  }}
                />
              ) : null
            )}
            {item.text ? (
              <Text style={[chatStyles.bubbleText, isMine && { color: "#fff" }]}>{item.text}</Text>
            ) : null}
            <Text style={[chatStyles.timeText, isMine && { color: "rgba(255,255,255,0.5)" }]}>
              {formatMessageTime(item.createdAt)}
            </Text>
          </View>
          {showSeenLabel && (
            <Text style={chatStyles.seenText}>{item.readAt ? seenTimeAgo(item.readAt) : "Seen"}</Text>
          )}
        </View>
      </Pressable>
    );
  };

  const bottomPad = isWeb ? TAB_BAR_HEIGHT + 12 : Math.max(insets.bottom, 12);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={isWeb ? undefined : "padding"} keyboardVerticalOffset={isWeb ? 0 : 90}>
      <View style={chatStyles.header}>
        <Pressable onPress={onBack} hitSlop={12} style={chatStyles.backBtn}>
          <Ionicons name="chevron-back" size={24} color={Colors.dark.text} />
        </Pressable>
        <UserAvatar user={other} size={32} />
        <View style={chatStyles.headerInfo}>
          <Text style={chatStyles.headerName} numberOfLines={1}>{other.name}</Text>
          <Text style={chatStyles.headerHandle}>@{other.username}</Text>
        </View>
        <View style={chatStyles.headerActions}>
          <Pressable style={chatStyles.headerActionBtn} onPress={() => startCall("audio")}>
            <Ionicons name="call-outline" size={22} color={Colors.dark.neonCyan} />
          </Pressable>
          <Pressable style={chatStyles.headerActionBtn} onPress={() => startCall("video")}>
            <Ionicons name="videocam-outline" size={24} color={Colors.dark.neonCyan} />
          </Pressable>
        </View>
      </View>

      {loading ? (
        <View style={chatStyles.loadingWrap}><ActivityIndicator color={Colors.dark.neonCyan} /></View>
      ) : (
        <FlatList
          ref={flatListRef} data={messages} keyExtractor={m => String(m.id)} renderItem={renderMessage}
          contentContainerStyle={[chatStyles.messageList, { paddingBottom: 12 }]}
          ListEmptyComponent={
            <View style={chatStyles.emptyWrap}>
              <View style={chatStyles.emptyAvatarWrap}><UserAvatar user={other} size={80} /></View>
              <Text style={chatStyles.emptyName}>{other.name}</Text>
              <Text style={chatStyles.emptyHandle}>@{other.username}</Text>
              <Text style={chatStyles.emptySubtext}>Send a message to start the conversation</Text>
            </View>
          }
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
        />
      )}

      <View style={[chatStyles.inputBar, { paddingBottom: bottomPad }]}>
        {isRecording ? (
          <View style={chatStyles.recordingBar}>
            <Pressable onPress={cancelRecording} style={chatStyles.recordCancelBtn}>
              <Ionicons name="trash-outline" size={22} color={Colors.dark.error} />
            </Pressable>
            <View style={chatStyles.recordingIndicator}>
              <View style={chatStyles.recordingDot} />
              <Text style={chatStyles.recordingTimeText}>{formatRecordingTime(recordingTime)}</Text>
            </View>
            <Pressable onPress={stopRecording} style={chatStyles.recordSendBtn}>
              <LinearGradient colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
              <Ionicons name="send" size={16} color="#fff" />
            </Pressable>
          </View>
        ) : (
          <View style={chatStyles.inputWrapper}>
            <Pressable style={chatStyles.mediaBtn} onPress={handlePickMedia} disabled={uploadingMedia}>
              {uploadingMedia ? <ActivityIndicator size="small" color={Colors.dark.neonCyan} /> : <Ionicons name="camera" size={24} color={Colors.dark.neonCyan} />}
            </Pressable>
            <TextInput
              style={chatStyles.input} value={inputText} onChangeText={setInputText}
              placeholder="Message..." placeholderTextColor={Colors.dark.textMuted}
              multiline maxLength={2000} onSubmitEditing={isWeb ? handleSend : undefined} blurOnSubmit={isWeb}
            />
            {inputText.trim() ? (
              <Pressable
                style={[chatStyles.sendBtn, sending && { opacity: 0.3 }]}
                onPress={handleSend} disabled={sending}
              >
                <LinearGradient colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
                <Ionicons name="send" size={16} color="#fff" />
              </Pressable>
            ) : (
              <Pressable style={chatStyles.micBtn} onPress={startRecording}>
                <Ionicons name="mic" size={24} color={Colors.dark.neonCyan} />
              </Pressable>
            )}
          </View>
        )}
      </View>

      <MessageActionMenu
        visible={actionMenu.visible}
        onClose={() => setActionMenu({ visible: false, messageId: null, isMine: false })}
        onUnsend={handleUnsend} onDelete={handleDeleteLocal} isMine={actionMenu.isMine}
      />

      <CallingModal
        visible={callState.active} callType={callState.type} otherUser={other}
        isIncoming={callState.isIncoming} callDuration={callState.duration}
        localStream={localStream} remoteStream={remoteStream}
        onAnswer={() => {}} onReject={() => endCall()} onEnd={endCall}
      />
    </KeyboardAvoidingView>
  );
}

const chatStyles = StyleSheet.create({
  header: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.dark.border, gap: 12,
    backgroundColor: Colors.dark.surface,
  },
  backBtn: { marginRight: 0 },
  headerInfo: { flex: 1 },
  headerName: { color: Colors.dark.text, fontFamily: "Inter_600SemiBold", fontSize: 16 },
  headerHandle: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 12 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 12 },
  headerActionBtn: { padding: 6 },
  loadingWrap: { flex: 1, justifyContent: "center", alignItems: "center" },
  messageList: { paddingHorizontal: 16, paddingTop: 16 },
  messageRow: { flexDirection: "row", marginBottom: 6, gap: 6, maxWidth: "80%" },
  myRow: { alignSelf: "flex-end" },
  theirRow: { alignSelf: "flex-start", alignItems: "flex-end" },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 8, maxWidth: "100%", overflow: "hidden" },
  myBubble: { backgroundColor: Colors.dark.neonPurple + "CC", borderBottomRightRadius: 4 },
  theirBubble: { backgroundColor: Colors.dark.surface, borderWidth: 1, borderColor: Colors.dark.border, borderBottomLeftRadius: 4 },
  mediaBubble: { paddingHorizontal: 4, paddingVertical: 4 },
  bubbleText: { color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 15, lineHeight: 20 },
  timeText: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 10, textAlign: "right", marginTop: 2 },
  seenText: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 11, textAlign: "right", marginTop: 2, marginRight: 4 },
  emptyWrap: { flex: 1, justifyContent: "center", alignItems: "center", paddingTop: 60 },
  emptyAvatarWrap: { marginBottom: 16 },
  emptyName: { color: Colors.dark.text, fontFamily: "Inter_700Bold", fontSize: 20 },
  emptyHandle: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 14, marginTop: 2 },
  emptySubtext: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 14, marginTop: 16 },
  inputBar: {
    paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.dark.border, backgroundColor: Colors.dark.surface,
  },
  inputWrapper: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  mediaBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  micBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  input: {
    flex: 1, backgroundColor: Colors.dark.surfaceElevated, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10,
    color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 15, maxHeight: 100,
    borderWidth: 1, borderColor: Colors.dark.border,
  },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  recordingBar: {
    flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4,
  },
  recordCancelBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  recordingIndicator: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  recordingDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.dark.error },
  recordingTimeText: { color: Colors.dark.text, fontFamily: "Inter_600SemiBold", fontSize: 16 },
  recordSendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  voiceMessageWrap: { flexDirection: "row", alignItems: "center", gap: 8, minWidth: 160 },
});

export default function MessagesScreen() {
  const insets = useSafeAreaInsets();
  const { user, token } = useAuth();
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeConvo, setActiveConvo] = useState<ConversationItem | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const [incomingCall, setIncomingCall] = useState<any>(null);
  const [incomingCallState, setIncomingCallState] = useState<{
    active: boolean; callId: number | null; type: "audio" | "video"; duration: number;
    localStream: MediaStream | null; remoteStream: MediaStream | null; caller: OtherUser | null;
  }>({ active: false, callId: null, type: "audio", duration: 0, localStream: null, remoteStream: null, caller: null });
  const incomingPcRef = useRef<RTCPeerConnection | null>(null);
  const incomingDurationRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const incomingPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const incomingCandidatesAddedRef = useRef<Set<string>>(new Set());
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callCheckRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isWeb = Platform.OS === "web";

  const fetchConversations = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/messages/conversations`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setConversations(await res.json());
    } catch {}
  }, [token]);

  const checkIncomingCalls = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/calls/incoming`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data = await res.json();
        if (data.call && !incomingCall) setIncomingCall(data.call);
      }
    } catch {}
  }, [token, incomingCall]);

  useEffect(() => {
    if (!user || !token) return;
    setLoading(true);
    fetchConversations().then(() => setLoading(false));
    pollRef.current = setInterval(fetchConversations, 10000);
    callCheckRef.current = setInterval(checkIncomingCalls, 3000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (callCheckRef.current) clearInterval(callCheckRef.current);
    };
  }, [user, token, fetchConversations, checkIncomingCalls]);

  const handleAnswerIncoming = async () => {
    if (!incomingCall || !token || !isWeb) return;
    const call = incomingCall;
    setIncomingCall(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true, video: call.type === "video",
      });

      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
          { urls: "stun:stun2.l.google.com:19302" },
        ],
      });
      incomingPcRef.current = pc;
      incomingCandidatesAddedRef.current = new Set();

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          setIncomingCallState(prev => ({ ...prev, remoteStream: event.streams[0] }));
        }
      };

      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      if (call.offer) {
        await pc.setRemoteDescription(new RTCSessionDescription(JSON.parse(call.offer)));
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      const iceCandidates: RTCIceCandidate[] = [];
      pc.onicecandidate = (event) => {
        if (event.candidate) iceCandidates.push(event.candidate);
      };

      await fetch(`${API_BASE}/api/calls/${call.id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ answer: JSON.stringify(answer) }),
      });

      setIncomingCallState({
        active: true, callId: call.id, type: call.type, duration: 0,
        localStream: stream, remoteStream: null, caller: call.caller,
      });

      incomingDurationRef.current = setInterval(() => {
        setIncomingCallState(prev => ({ ...prev, duration: prev.duration + 1 }));
      }, 1000);

      setTimeout(async () => {
        if (iceCandidates.length > 0) {
          try {
            await fetch(`${API_BASE}/api/calls/${call.id}/candidates`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ candidates: iceCandidates.map(c => c.toJSON()) }),
            });
          } catch {}
        }
      }, 2000);

      if (call.callerCandidates) {
        const remoteCandidates = JSON.parse(call.callerCandidates);
        for (const c of remoteCandidates) {
          const key = c.candidate || JSON.stringify(c);
          if (!incomingCandidatesAddedRef.current.has(key)) {
            incomingCandidatesAddedRef.current.add(key);
            try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
          }
        }
      }

      incomingPollRef.current = setInterval(async () => {
        try {
          const r = await fetch(`${API_BASE}/api/calls/${call.id}`, { headers: { Authorization: `Bearer ${token}` } });
          if (r.ok) {
            const data = await r.json();
            if (data.callerCandidates && pc.remoteDescription) {
              const candidates = JSON.parse(data.callerCandidates);
              for (const c of candidates) {
                const key = c.candidate || JSON.stringify(c);
                if (!incomingCandidatesAddedRef.current.has(key)) {
                  incomingCandidatesAddedRef.current.add(key);
                  try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch {}
                }
              }
            }
            if (data.status === "ended" || data.status === "rejected" || data.status === "missed") {
              endIncomingCallCleanup();
            }
          }
        } catch {}
      }, 3000);
    } catch {
      webSafeAlert("Error", "Could not access microphone/camera");
    }
  };

  const endIncomingCall = async () => {
    if (incomingCallState.callId) {
      try {
        await fetch(`${API_BASE}/api/calls/${incomingCallState.callId}/end`, {
          method: "POST", headers: { Authorization: `Bearer ${token}` },
        });
      } catch {}
    }
    endIncomingCallCleanup();
  };

  const endIncomingCallCleanup = () => {
    if (incomingPollRef.current) clearInterval(incomingPollRef.current);
    if (incomingDurationRef.current) clearInterval(incomingDurationRef.current);
    incomingPollRef.current = null;
    incomingDurationRef.current = null;
    if (incomingCallState.localStream) incomingCallState.localStream.getTracks().forEach(t => t.stop());
    if (incomingPcRef.current) { incomingPcRef.current.close(); incomingPcRef.current = null; }
    incomingCandidatesAddedRef.current = new Set();
    setIncomingCallState({ active: false, callId: null, type: "audio", duration: 0, localStream: null, remoteStream: null, caller: null });
  };

  const handleRejectIncoming = async () => {
    if (!incomingCall || !token) return;
    try {
      await fetch(`${API_BASE}/api/calls/${incomingCall.id}/reject`, {
        method: "POST", headers: { Authorization: `Bearer ${token}` },
      });
    } catch {}
    setIncomingCall(null);
  };

  const handleSelectUser = async (otherUser: OtherUser) => {
    if (!token) return;
    setShowNewModal(false);
    try {
      const res = await fetch(`${API_BASE}/api/messages/conversations`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ otherUserId: otherUser.id }),
      });
      if (res.ok) {
        const convo = await res.json();
        setActiveConvo({ id: convo.id, otherUser, lastMessageText: convo.lastMessageText, lastMessageAt: convo.lastMessageAt, unreadCount: 0 });
        fetchConversations();
      }
    } catch {}
  };

  const handleBack = () => { setActiveConvo(null); fetchConversations(); };

  if (!user || !token) {
    return (
      <View style={[styles.container, { paddingTop: isWeb ? 16 : insets.top + 20 }]}>
        <LinearGradient colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]} style={StyleSheet.absoluteFill} />
        <View style={styles.loginPrompt}>
          <Ionicons name="chatbubbles-outline" size={48} color={Colors.dark.textMuted} />
          <Text style={styles.loginTitle}>Messages</Text>
          <Text style={styles.loginSubtext}>Log in to send and receive messages</Text>
        </View>
      </View>
    );
  }

  if (activeConvo) {
    return (
      <View style={[styles.container, { paddingTop: isWeb ? 0 : insets.top }]}>
        <LinearGradient colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]} style={StyleSheet.absoluteFill} />
        <ChatView conversation={activeConvo} onBack={handleBack} token={token} userId={user.id} />
        {incomingCall && (
          <CallingModal visible={!!incomingCall} callType={incomingCall.type} otherUser={incomingCall.caller}
            isIncoming={true} callDuration={0} localStream={null} remoteStream={null}
            onAnswer={handleAnswerIncoming} onReject={handleRejectIncoming} onEnd={handleRejectIncoming} />
        )}
        {incomingCallState.active && (
          <CallingModal visible={true} callType={incomingCallState.type} otherUser={incomingCallState.caller}
            isIncoming={false} callDuration={incomingCallState.duration}
            localStream={incomingCallState.localStream} remoteStream={incomingCallState.remoteStream}
            onAnswer={() => {}} onReject={endIncomingCall} onEnd={endIncomingCall} />
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]} style={StyleSheet.absoluteFill} />
      <View style={[styles.headerRow, { paddingTop: isWeb ? 16 : insets.top + 12 }]}>
        <View style={styles.headerLeft}>
          <Text style={styles.screenTitle}>{user.username}</Text>
          <Ionicons name="chevron-down" size={16} color={Colors.dark.text} style={{ marginLeft: 4, marginTop: 2 }} />
        </View>
        <View style={styles.headerRight}>
          <Pressable style={styles.headerIcon} onPress={() => setShowNewModal(true)}>
            <Feather name="edit" size={22} color={Colors.dark.text} />
          </Pressable>
        </View>
      </View>
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Feather name="search" size={16} color={Colors.dark.textMuted} />
          <Text style={styles.searchPlaceholder}>Search</Text>
        </View>
      </View>
      {loading ? (
        <ActivityIndicator color={Colors.dark.neonCyan} style={{ marginTop: 60 }} />
      ) : conversations.length === 0 ? (
        <Animated.View entering={FadeInDown.delay(150).springify()} style={styles.emptyState}>
          <View style={styles.emptyIconWrap}>
            <Feather name="send" size={40} color={Colors.dark.textMuted} />
          </View>
          <Text style={styles.emptyTitle}>Your messages</Text>
          <Text style={styles.emptySubtext}>
            {user.role === "admin" ? "Start a conversation with any user" : "Send a message to an admin"}
          </Text>
          <Pressable style={styles.startBtn} onPress={() => setShowNewModal(true)}>
            <Text style={styles.startBtnText}>Send message</Text>
          </Pressable>
        </Animated.View>
      ) : (
        <FlatList
          data={conversations} keyExtractor={c => String(c.id)}
          contentContainerStyle={[styles.list, { paddingBottom: isWeb ? TAB_BAR_HEIGHT + 16 : insets.bottom + 90 }]}
          renderItem={({ item, index }) => (
            <Animated.View entering={FadeInDown.delay(50 + index * 30).springify()}>
              <Pressable style={[styles.convoRow, item.unreadCount > 0 && styles.convoRowUnread]} onPress={() => setActiveConvo(item)}>
                <UserAvatar user={item.otherUser} size={56} showOnline />
                <View style={styles.convoInfo}>
                  <Text style={[styles.convoName, item.unreadCount > 0 && styles.convoNameBold]} numberOfLines={1}>
                    {item.otherUser.name}
                  </Text>
                  <Text style={[styles.convoPreview, item.unreadCount > 0 && styles.convoPreviewBold]} numberOfLines={1}>
                    {item.lastMessageText || "Tap to start chatting"}
                    {item.lastMessageAt ? ` · ${timeAgo(item.lastMessageAt)}` : ""}
                  </Text>
                </View>
                {item.unreadCount > 0 ? (
                  <View style={styles.unreadDot}>
                    <Text style={styles.unreadText}>{item.unreadCount > 9 ? "9+" : item.unreadCount}</Text>
                  </View>
                ) : (
                  <Ionicons name="camera-outline" size={22} color={Colors.dark.textMuted} />
                )}
              </Pressable>
            </Animated.View>
          )}
        />
      )}
      <NewConversationModal visible={showNewModal} onClose={() => setShowNewModal(false)} onSelect={handleSelectUser} token={token} />
      {incomingCall && (
        <CallingModal visible={!!incomingCall} callType={incomingCall.type} otherUser={incomingCall.caller}
          isIncoming={true} callDuration={0} localStream={null} remoteStream={null}
          onAnswer={handleAnswerIncoming} onReject={handleRejectIncoming} onEnd={handleRejectIncoming} />
      )}
      {incomingCallState.active && (
        <CallingModal visible={true} callType={incomingCallState.type} otherUser={incomingCallState.caller}
          isIncoming={false} callDuration={incomingCallState.duration}
          localStream={incomingCallState.localStream} remoteStream={incomingCallState.remoteStream}
          onAnswer={() => {}} onReject={endIncomingCall} onEnd={endIncomingCall} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingBottom: 8 },
  headerLeft: { flexDirection: "row", alignItems: "center" },
  screenTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 16 },
  headerIcon: { padding: 4 },
  searchContainer: { paddingHorizontal: 16, paddingBottom: 8 },
  searchBar: { flexDirection: "row", alignItems: "center", backgroundColor: Colors.dark.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  searchPlaceholder: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 15 },
  list: { paddingTop: 4 },
  convoRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 16, gap: 14 },
  convoRowUnread: {},
  convoInfo: { flex: 1 },
  convoName: { color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 15 },
  convoNameBold: { fontFamily: "Inter_700Bold" },
  convoPreview: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 13, marginTop: 2 },
  convoPreviewBold: { color: Colors.dark.text, fontFamily: "Inter_500Medium" },
  unreadDot: { backgroundColor: Colors.dark.neonCyan, borderRadius: 10, minWidth: 20, height: 20, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  unreadText: { color: "#fff", fontSize: 11, fontFamily: "Inter_700Bold" },
  emptyState: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 40 },
  emptyIconWrap: { width: 80, height: 80, borderRadius: 40, borderWidth: 2, borderColor: Colors.dark.textMuted, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  emptyTitle: { color: Colors.dark.text, fontFamily: "Inter_600SemiBold", fontSize: 22, marginTop: 8 },
  emptySubtext: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 14, marginTop: 8, textAlign: "center" },
  startBtn: { marginTop: 20, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, backgroundColor: Colors.dark.neonCyan },
  startBtnText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 14 },
  loginPrompt: { flex: 1, justifyContent: "center", alignItems: "center" },
  loginTitle: { color: Colors.dark.text, fontFamily: "Inter_700Bold", fontSize: 24, marginTop: 12 },
  loginSubtext: { color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 14, marginTop: 4 },
});
