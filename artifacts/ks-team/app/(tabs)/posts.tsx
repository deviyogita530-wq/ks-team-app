import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Platform,
  Modal,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown, FadeIn } from "react-native-reanimated";
import { Image } from "expo-image";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/auth";
import { webSafeAlert, webSafeConfirm } from "@/utils/alert";
import { showNotification, requestNotificationPermission } from "@/utils/notifications";

import { API_BASE } from "@/utils/apiBase";
import { resolveStorageUrl, resolveStorageUrlSync } from "@/utils/resolveStorageUrl";
import { ProfileImage } from "@/components/ProfileImage";
import ShimmerLoader from "@/components/ShimmerLoader";

const ADMINS = [
  { username: "himanshu", name: "Himanshu Sharma" },
  { username: "ashish", name: "Ashish Kumawat" },
  { username: "aarush", name: "Aarush Kumawat" },
];

interface Collaborator {
  username: string;
  name: string;
  profilePhoto?: string | null;
}


interface Post {
  id: number;
  caption: string;
  imagePath: string | null;
  audioPath: string | null;
  audioStart: string | null;
  audioDuration: string | null;
  audioName: string | null;
  uploadedBy: string;
  uploadedByName: string;
  collaboratorUsername: string | null;
  collaboratorName: string | null;
  collaboratorsArr: Collaborator[];
  uploaderProfilePhoto: string | null;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
}

interface Comment {
  id: number;
  postId: number;
  userId: number;
  username: string;
  name: string;
  profilePhoto: string | null;
  text: string;
  parentId: number | null;
  isPinned: boolean;
  likesCount: number;
  role: string;
  createdAt: string;
}

const ADMIN_USERNAMES = ["himanshu", "ashish", "aarush"];

const ADMIN_GRADIENTS: Record<string, [string, string]> = {
  himanshu: [Colors.dark.neonCyan, Colors.dark.neonPurple],
  ashish: [Colors.dark.neonPurple, Colors.dark.neonPink],
  aarush: [Colors.dark.neonPink, "#FF6B00"],
};

function getAdminGradient(username: string): [string, string] {
  return ADMIN_GRADIENTS[username.toLowerCase()] ?? [Colors.dark.neonCyan, Colors.dark.neonPurple];
}

function formatCount(n: number): string {
  if (n >= 1000) return (n / 1000).toFixed(1) + "K";
  return String(n);
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function PostCommentsModal({ visible, post, onClose }: { visible: boolean; post: Post | null; onClose: () => void }) {
  const { user, token } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentText, setCommentText] = useState("");
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [likedCommentIds, setLikedCommentIds] = useState<Set<number>>(new Set());
  const [replyTo, setReplyTo] = useState<{ id: number; username: string } | null>(null);
  const [expandedReplies, setExpandedReplies] = useState<Set<number>>(new Set());
  const [adminLikers, setAdminLikers] = useState<Record<number, { username: string; name: string; profilePhoto: string | null }[]>>({});

  const isAdmin = user ? ADMIN_USERNAMES.includes(user.username.toLowerCase()) : false;

  useEffect(() => {
    if (visible && post) {
      fetchComments();
      fetchLikedComments();
      fetchAdminLikers();
      if (Platform.OS === "web") requestNotificationPermission();
    }
  }, [visible, post?.id]);

  const fetchComments = async () => {
    if (!post) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/posts/${post.id}/comments`);
      if (!res.ok) throw new Error("Failed to fetch");
      const data = await res.json();
      setComments(Array.isArray(data) ? data : []);
    } catch (e) {
      console.warn("Comment fetch error:", e);
    } finally {
      setLoading(false);
    }
  };

  const fetchLikedComments = async () => {
    if (!post || !user) return;
    try {
      const res = await fetch(`${API_BASE}/api/posts/${post.id}/comments/liked?userId=${user.id}`);
      if (res.ok) {
        const ids: number[] = await res.json();
        setLikedCommentIds(new Set(ids));
      }
    } catch {}
  };

  const fetchAdminLikers = async () => {
    if (!post) return;
    try {
      const res = await fetch(`${API_BASE}/api/posts/${post.id}/comments/admin-likers`);
      if (res.ok) setAdminLikers(await res.json());
    } catch {}
  };

  const toggleCommentLike = async (commentId: number) => {
    if (!user || !post) return;
    const wasLiked = likedCommentIds.has(commentId);
    const newLiked = new Set(likedCommentIds);
    if (wasLiked) newLiked.delete(commentId); else newLiked.add(commentId);
    setLikedCommentIds(newLiked);
    setComments(prev => prev.map(c =>
      c.id === commentId ? { ...c, likesCount: wasLiked ? Math.max(0, c.likesCount - 1) : c.likesCount + 1 } : c
    ));
    try {
      const endpoint = wasLiked ? "unlike" : "like";
      const res = await fetch(`${API_BASE}/api/posts/${post.id}/comments/${commentId}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      if (res.ok) {
        const data = await res.json();
        setComments(prev => prev.map(c => c.id === commentId ? { ...c, likesCount: data.likesCount } : c));
        fetchAdminLikers();
      } else {
        if (wasLiked) newLiked.add(commentId); else newLiked.delete(commentId);
        setLikedCommentIds(new Set(newLiked));
        setComments(prev => prev.map(c =>
          c.id === commentId ? { ...c, likesCount: wasLiked ? c.likesCount + 1 : Math.max(0, c.likesCount - 1) } : c
        ));
      }
    } catch {
      if (wasLiked) newLiked.add(commentId); else newLiked.delete(commentId);
      setLikedCommentIds(new Set(newLiked));
      setComments(prev => prev.map(c =>
        c.id === commentId ? { ...c, likesCount: wasLiked ? c.likesCount + 1 : Math.max(0, c.likesCount - 1) } : c
      ));
    }
  };

  const postComment = async () => {
    if (!user || !post || !commentText.trim()) return;
    setPosting(true);
    try {
      const res = await fetch(`${API_BASE}/api/posts/${post.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          username: user.username,
          name: user.name,
          profilePhoto: user.profilePhoto || null,
          text: commentText.trim(),
          parentId: replyTo?.id || null,
        }),
      });
      if (res.ok) {
        const newComment = await res.json();
        const enriched = { ...newComment, parentId: replyTo?.id || null, isPinned: false, role: isAdmin ? "admin" : "client" };
        setComments(prev => {
          const updated = [enriched, ...prev];
          return sortComments(updated);
        });
        if (replyTo) {
          setExpandedReplies(prev => new Set([...prev, replyTo.id]));
          const parentComment = comments.find(c => c.id === replyTo.id);
          if (parentComment && parentComment.userId !== user.id) {
            showNotification(`@${user.username} replied to a comment`, {
              body: `"${commentText.trim().substring(0, 80)}${commentText.trim().length > 80 ? "..." : ""}"`,
            });
          }
        }
        setCommentText("");
        setReplyTo(null);
      }
    } catch (e) {
      console.warn("Comment post error:", e);
    } finally {
      setPosting(false);
    }
  };

  const deleteComment = (commentId: number) => {
    if (!post || !user || !token) return;
    webSafeConfirm("Delete Comment", "Are you sure?", async () => {
      try {
        const res = await fetch(
          `${API_BASE}/api/posts/${post.id}/comments/${commentId}`,
          { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) {
          setComments(prev => prev.filter(c => c.id !== commentId && c.parentId !== commentId));
          if (replyTo?.id === commentId) setReplyTo(null);
        } else {
          const err: Record<string, string> = await res.json().catch(() => ({}));
          webSafeAlert("Error", err.error || "Failed to delete comment");
        }
      } catch {
        webSafeAlert("Error", "Failed to delete comment");
      }
    });
  };

  const togglePin = async (comment: Comment) => {
    if (!post || !user || !token) return;
    try {
      const res = await fetch(`${API_BASE}/api/posts/${post.id}/comments/${comment.id}/pin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isPinned: !comment.isPinned }),
      });
      if (res.ok) {
        setComments(prev => {
          const updated = prev.map(c => c.id === comment.id ? { ...c, isPinned: !c.isPinned } : c);
          return sortComments(updated);
        });
      }
    } catch {
      webSafeAlert("Error", "Failed to update pin");
    }
  };

  const sortComments = (list: Comment[]) => {
    return [...list].sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  };

  const topLevelComments = comments.filter(c => !c.parentId);
  const repliesMap: Record<number, Comment[]> = {};
  comments.forEach(c => {
    if (c.parentId) {
      if (!repliesMap[c.parentId]) repliesMap[c.parentId] = [];
      repliesMap[c.parentId].push(c);
    }
  });
  const commentCount = comments.length;

  const renderSingleComment = (c: Comment, isReply: boolean = false) => {
    const commentIsAdmin = c.role === "admin" || ADMIN_USERNAMES.includes(c.username.toLowerCase());
    const canDelete = isAdmin || (user && c.userId === user.id);
    const canPin = isAdmin && !isReply;
    const commentAdminLikers = adminLikers[c.id] || [];

    return (
      <View key={c.id} style={[commentStyles.commentItem, c.isPinned && commentStyles.commentItemPinned, isReply && commentStyles.replyItem]}>
        {c.profilePhoto ? (
          <ProfileImage uri={c.profilePhoto} size={isReply ? 26 : 32} />
        ) : (
          <LinearGradient colors={getAdminGradient(c.username)} style={[commentStyles.commentAvatar, isReply && { width: 26, height: 26, borderRadius: 13 }]}>
            <Text style={[commentStyles.commentAvatarText, isReply && { fontSize: 10 }]}>{c.name[0].toUpperCase()}</Text>
          </LinearGradient>
        )}
        <View style={{ flex: 1 }}>
          <View style={commentStyles.commentMeta}>
            <Text style={commentStyles.commentName}>{c.username}</Text>
            {commentIsAdmin && (
              <LinearGradient
                colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                style={commentStyles.authorBadge}
              >
                <Text style={commentStyles.authorBadgeText}>Author</Text>
              </LinearGradient>
            )}
            {c.isPinned && (
              <View style={commentStyles.pinnedLabel}>
                <MaterialCommunityIcons name="pin" size={10} color={Colors.dark.neonCyan} />
                <Text style={commentStyles.pinnedLabelText}>Pinned</Text>
              </View>
            )}
            <Text style={commentStyles.commentTime}>{timeAgo(c.createdAt)}</Text>
          </View>
          <Text style={commentStyles.commentText}>{c.text}</Text>
          {user && !isReply && (
            <Pressable onPress={() => { setReplyTo({ id: c.id, username: c.username }); }} style={commentStyles.replyBtn}>
              <Text style={commentStyles.replyBtnText}>Reply</Text>
            </Pressable>
          )}
        </View>
        <View style={commentStyles.commentActions}>
          <View style={{ alignItems: "center" }}>
            <Pressable onPress={() => toggleCommentLike(c.id)} hitSlop={8} style={commentStyles.commentLikeBtn}>
              <Ionicons
                name={likedCommentIds.has(c.id) ? "heart" : "heart-outline"}
                size={isReply ? 14 : 16}
                color={likedCommentIds.has(c.id) ? "#FF3040" : Colors.dark.textMuted}
              />
              {(c.likesCount || 0) > 0 && (
                <Text style={[commentStyles.commentLikeCount, likedCommentIds.has(c.id) && { color: "#FF3040" }]}>
                  {c.likesCount}
                </Text>
              )}
            </Pressable>
            {commentAdminLikers.length > 0 && (
              <View style={{ flexDirection: "row", marginTop: 4 }}>
                {commentAdminLikers.slice(0, 3).map((a, i) => (
                  <View key={a.username} style={{ marginLeft: i > 0 ? -6 : 0 }}>
                    {a.profilePhoto ? (
                      <ProfileImage uri={a.profilePhoto} size={16} style={{ borderWidth: 1, borderColor: Colors.dark.background }} />
                    ) : (
                      <LinearGradient colors={getAdminGradient(a.username)} style={{ width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.dark.background }}>
                        <Text style={{ fontSize: 7, color: "#fff", fontFamily: "Inter_700Bold" }}>{a.name[0]}</Text>
                      </LinearGradient>
                    )}
                  </View>
                ))}
              </View>
            )}
          </View>
          {canPin && (
            <Pressable onPress={() => togglePin(c)} hitSlop={8}>
              <MaterialCommunityIcons
                name={c.isPinned ? "pin-off" : "pin"}
                size={16}
                color={c.isPinned ? Colors.dark.neonCyan : Colors.dark.textMuted}
              />
            </Pressable>
          )}
          {canDelete && (
            <Pressable onPress={() => deleteComment(c.id)} hitSlop={8}>
              <Feather name="trash-2" size={14} color={Colors.dark.error || "#FF4444"} />
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  const renderComment = (c: Comment) => {
    const replies = repliesMap[c.id] || [];
    const isExpanded = expandedReplies.has(c.id);

    return (
      <View key={c.id}>
        {renderSingleComment(c, false)}
        {replies.length > 0 && (
          <View style={commentStyles.repliesContainer}>
            {!isExpanded ? (
              <Pressable
                style={commentStyles.viewRepliesBtn}
                onPress={() => setExpandedReplies(prev => new Set([...prev, c.id]))}
              >
                <View style={commentStyles.replyLine} />
                <Text style={commentStyles.viewRepliesText}>View {replies.length} {replies.length === 1 ? "reply" : "replies"}</Text>
              </Pressable>
            ) : (
              <>
                {replies.map(r => renderSingleComment(r, true))}
                <Pressable
                  style={commentStyles.viewRepliesBtn}
                  onPress={() => setExpandedReplies(prev => { const n = new Set(prev); n.delete(c.id); return n; })}
                >
                  <View style={commentStyles.replyLine} />
                  <Text style={commentStyles.viewRepliesText}>Hide replies</Text>
                </Pressable>
              </>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={commentStyles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={commentStyles.commentsSheet}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} borderRadius={24} />
          <View style={commentStyles.commentsHandle} />
          <View style={commentStyles.commentsHeader}>
            <Text style={commentStyles.commentsTitle}>Comments{commentCount > 0 ? ` (${commentCount})` : ""}</Text>
            <Pressable onPress={onClose}><Feather name="x" size={20} color={Colors.dark.textSecondary} /></Pressable>
          </View>
          {loading ? (
            <ActivityIndicator color={Colors.dark.neonCyan} style={{ marginTop: 32 }} />
          ) : comments.length === 0 ? (
            <View style={commentStyles.emptyComments}>
              <Feather name="message-circle" size={36} color={Colors.dark.textMuted} />
              <Text style={commentStyles.emptyCommentsText}>No comments yet. Be the first!</Text>
            </View>
          ) : (
            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              {topLevelComments.map(renderComment)}
            </ScrollView>
          )}
          {user ? (
            <View>
              {replyTo && (
                <View style={commentStyles.replyBanner}>
                  <Text style={commentStyles.replyBannerText}>Replying to <Text style={{ color: Colors.dark.neonCyan }}>@{replyTo.username}</Text></Text>
                  <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                    <Feather name="x" size={16} color={Colors.dark.textSecondary} />
                  </Pressable>
                </View>
              )}
              <View style={commentStyles.commentInput}>
                {user.profilePhoto ? (
                  <ProfileImage uri={user.profilePhoto} size={36} />
                ) : (
                  <LinearGradient colors={getAdminGradient(user.username)} style={[commentStyles.commentAvatar, { width: 36, height: 36, borderRadius: 18 }]}>
                    <Text style={commentStyles.commentAvatarText}>{user.name[0].toUpperCase()}</Text>
                  </LinearGradient>
                )}
                <TextInput
                  style={commentStyles.commentInputField}
                  placeholder={replyTo ? `Reply to @${replyTo.username}...` : "Add a comment..."}
                  placeholderTextColor={Colors.dark.textMuted}
                  value={commentText}
                  onChangeText={setCommentText}
                  multiline
                />
                <Pressable
                  style={[commentStyles.sendBtn, (!commentText.trim() || posting) && { opacity: 0.4 }]}
                  onPress={postComment}
                  disabled={!commentText.trim() || posting}
                >
                  {posting ? <ActivityIndicator size="small" color="#000" /> : <Feather name="send" size={18} color="#000" />}
                </Pressable>
              </View>
            </View>
          ) : (
            <Text style={commentStyles.loginToComment}>Login to comment</Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function AudioTrimmer({ audioUri, audioName, onTrimChange }: {
  audioUri: string;
  audioName: string;
  onTrimChange: (start: number, duration: number) => void;
}) {
  const DURATION_OPTIONS = [15, 30, 45];
  const [selectedDuration, setSelectedDuration] = useState(30);
  const [startTime, setStartTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioLoaded, setAudioLoaded] = useState(false);
  const waveBarsRef = useRef(Array.from({ length: 50 }, () => 8 + Math.random() * 28));

  useEffect(() => {
    setAudioLoaded(false);
    setAudioDuration(0);
    setStartTime(0);
    setSelectedDuration(30);

    if (Platform.OS !== "web") {
      setAudioLoaded(true);
      onTrimChange(0, 30);
      return;
    }
    let loaded = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    try {
      const audio = new Audio(audioUri);
      audioRef.current = audio;
      const markLoaded = (dur?: number) => {
        if (loaded) return;
        loaded = true;
        if (dur && isFinite(dur) && dur > 0) setAudioDuration(dur);
        setAudioLoaded(true);
        onTrimChange(0, 30);
      };
      audio.addEventListener("loadedmetadata", () => markLoaded(audio.duration));
      audio.addEventListener("error", () => markLoaded());
      fallbackTimer = setTimeout(() => markLoaded(), 3000);
      return () => {
        loaded = true;
        audio.pause();
        if (fallbackTimer) clearTimeout(fallbackTimer);
        if (playTimerRef.current) clearInterval(playTimerRef.current);
      };
    } catch {
      if (!loaded) { loaded = true; setAudioLoaded(true); onTrimChange(0, 30); }
    }
  }, [audioUri]);

  const selectDuration = (dur: number) => {
    setSelectedDuration(dur);
    if (audioDuration > 0 && startTime + dur > audioDuration) {
      const newStart = Math.max(0, audioDuration - dur);
      setStartTime(newStart);
      onTrimChange(newStart, dur);
    } else {
      onTrimChange(startTime, dur);
    }
    stopPlayback();
  };

  const maxStart = audioDuration > 0 ? Math.max(0, audioDuration - selectedDuration) : 600;

  const sliderRef = useRef<View>(null);
  const isDragging = useRef(false);

  const updateStartFromPosition = (pageX: number) => {
    if (!sliderRef.current) return;
    (sliderRef.current as any).measure?.((x: number, y: number, width: number, height: number, px: number) => {
      const ratio = Math.max(0, Math.min(1, (pageX - px) / width));
      const newStart = Math.round(ratio * maxStart);
      setStartTime(newStart);
      onTrimChange(newStart, selectedDuration);
    });
  };

  const handleSliderPress = (e: any) => {
    const pageX = e.nativeEvent?.pageX ?? e.pageX;
    if (pageX != null) updateStartFromPosition(pageX);
    stopPlayback();
  };

  const maxStartRef = useRef(maxStart);
  maxStartRef.current = maxStart;

  const updateStartFromPositionStable = useCallback((pageX: number) => {
    if (!sliderRef.current) return;
    (sliderRef.current as any).measure?.((x: number, y: number, width: number, height: number, px: number) => {
      const ratio = Math.max(0, Math.min(1, (pageX - px) / width));
      const newStart = Math.round(ratio * maxStartRef.current);
      setStartTime(newStart);
      onTrimChange(newStart, selectedDuration);
    });
  }, [selectedDuration, onTrimChange]);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging.current) return;
      updateStartFromPositionStable(e.pageX);
    };
    const handleMouseUp = () => { isDragging.current = false; };
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [updateStartFromPositionStable]);

  const stopPlayback = () => {
    if (audioRef.current) audioRef.current.pause();
    if (playTimerRef.current) clearInterval(playTimerRef.current);
    setIsPlaying(false);
    setPlayProgress(0);
  };

  const togglePlay = () => {
    if (!audioRef.current || Platform.OS !== "web") return;
    if (isPlaying) {
      stopPlayback();
    } else {
      audioRef.current.currentTime = startTime;
      audioRef.current.play().catch(() => {});
      setIsPlaying(true);
      setPlayProgress(0);
      playTimerRef.current = setInterval(() => {
        if (!audioRef.current) return;
        const elapsed = audioRef.current.currentTime - startTime;
        if (elapsed >= selectedDuration) {
          stopPlayback();
        } else {
          setPlayProgress(elapsed / selectedDuration);
        }
      }, 100);
    }
  };

  const formatTime = (s: number) => {
    if (!isFinite(s) || isNaN(s)) return "0:00";
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  if (!audioLoaded) {
    return (
      <View style={trimmerStyles.container}>
        <ActivityIndicator color={Colors.dark.neonCyan} size="small" />
        <Text style={trimmerStyles.loadingText}>Loading audio...</Text>
      </View>
    );
  }

  const totalBars = waveBarsRef.current.length;
  const startPct = audioDuration > 0 ? startTime / audioDuration : 0;
  const durationPct = audioDuration > 0 ? selectedDuration / audioDuration : 1;

  return (
    <View style={trimmerStyles.container}>
      <View style={trimmerStyles.header}>
        <View style={trimmerStyles.songInfo}>
          <Ionicons name="musical-note" size={14} color={Colors.dark.neonPink} />
          <Text style={trimmerStyles.songName} numberOfLines={1}>{audioName}</Text>
        </View>
        {Platform.OS === "web" && (
          <Pressable onPress={togglePlay} style={trimmerStyles.playBtn}>
            <Feather name={isPlaying ? "pause" : "play"} size={16} color="#fff" />
          </Pressable>
        )}
      </View>

      <View style={trimmerStyles.waveformContainer}>
        <View style={trimmerStyles.waveformBg}>
          {waveBarsRef.current.map((h, i) => {
            const barPct = i / totalBars;
            const inSelection = barPct >= startPct && barPct <= startPct + durationPct;
            const inProgress = isPlaying && barPct >= startPct && barPct <= startPct + playProgress * durationPct;
            return (
              <View
                key={i}
                style={[
                  trimmerStyles.waveBar,
                  {
                    height: h,
                    backgroundColor: inProgress
                      ? Colors.dark.neonPink
                      : inSelection
                        ? Colors.dark.neonPurple
                        : Colors.dark.textMuted + "25",
                  },
                ]}
              />
            );
          })}
        </View>
        {audioDuration > 0 && (
          <View style={[trimmerStyles.trimRegion, { left: `${startPct * 100}%`, width: `${durationPct * 100}%` } as any]} />
        )}
      </View>

      <Text style={trimmerStyles.sectionLabel}>Clip Duration</Text>
      <View style={trimmerStyles.durationRow}>
        {DURATION_OPTIONS.map(dur => {
          const isActive = selectedDuration === dur;
          return (
            <Pressable key={dur} onPress={() => selectDuration(dur)} style={[trimmerStyles.durationBtn, isActive && trimmerStyles.durationBtnActive]}>
              {isActive ? (
                <LinearGradient
                  colors={[Colors.dark.neonPurple, Colors.dark.neonPink]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={trimmerStyles.durationBtnGrad}
                >
                  <Feather name="check" size={14} color="#fff" />
                  <Text style={trimmerStyles.durationBtnTextActive}>{dur}s</Text>
                </LinearGradient>
              ) : (
                <View style={trimmerStyles.durationBtnInner}>
                  <Text style={trimmerStyles.durationBtnText}>{dur}s</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      <View style={trimmerStyles.startLabelRow}>
        <Text style={trimmerStyles.sectionLabel}>Start From</Text>
        <Text style={trimmerStyles.startTimeText}>{formatTime(startTime)}</Text>
      </View>
      <View
        ref={sliderRef}
        style={trimmerStyles.sliderTrack}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => { isDragging.current = true; handleSliderPress(e); }}
        onResponderMove={(e) => { const px = e.nativeEvent.pageX; if (px != null) updateStartFromPosition(px); }}
        onResponderRelease={() => { isDragging.current = false; }}
      >
        <View style={[trimmerStyles.sliderFill, { width: maxStart > 0 ? `${(startTime / maxStart) * 100}%` : "0%" } as any]}>
          <LinearGradient
            colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <View style={[trimmerStyles.sliderThumb, { left: maxStart > 0 ? `${(startTime / maxStart) * 100}%` : "0%" } as any]} />
      </View>
      <View style={trimmerStyles.sliderLabels}>
        <Text style={trimmerStyles.sliderLabelText}>0:00</Text>
        <Text style={trimmerStyles.sliderLabelText}>{formatTime(maxStart)}</Text>
      </View>

      <Text style={trimmerStyles.hint}>
        Clip: {formatTime(startTime)} – {formatTime(startTime + selectedDuration)} ({selectedDuration}s)
      </Text>
    </View>
  );
}

const MIN_CROP_SIZE = 50;

function CropModal({ visible, imageUri, onConfirm, onCancel }: {
  visible: boolean;
  imageUri: string;
  onConfirm: (cx: number, cy: number, cSize: number) => void;
  onCancel: () => void;
}) {
  const [imgDims, setImgDims] = useState({ w: 0, h: 0 });
  const [containerW, setContainerW] = useState(300);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [cropSide, setCropSide] = useState(0);
  const dragRef = useRef({ x: 0, y: 0, ox: 0, oy: 0, oSide: 0, mode: "" as string });

  useEffect(() => {
    if (!visible || !imageUri || Platform.OS !== "web") return;
    const img = new window.Image();
    img.onload = () => {
      setImgDims({ w: img.width, h: img.height });
      const s = Math.min(img.width, img.height);
      setCropSide(s);
      setCropOffset({ x: (img.width - s) / 2, y: (img.height - s) / 2 });
    };
    img.src = imageUri;
  }, [visible, imageUri]);

  if (Platform.OS !== "web") return null;

  const scale = imgDims.w > 0 ? containerW / imgDims.w : 1;
  const displayH = imgDims.h * scale;
  const dSide = cropSide * scale;
  const dX = cropOffset.x * scale;
  const dY = cropOffset.y * scale;

  const clampCropMove = (x: number, y: number, side: number) => ({
    x: Math.max(0, Math.min(x, imgDims.w - side)),
    y: Math.max(0, Math.min(y, imgDims.h - side)),
  });

  const startDrag = (e: any, mode: string) => {
    e.stopPropagation?.();
    dragRef.current = {
      x: e.nativeEvent.pageX,
      y: e.nativeEvent.pageY,
      ox: cropOffset.x,
      oy: cropOffset.y,
      oSide: cropSide,
      mode,
    };
  };

  const moveDrag = (e: any) => {
    const d = dragRef.current;
    const dx = (e.nativeEvent.pageX - d.x) / scale;
    const dy = (e.nativeEvent.pageY - d.y) / scale;
    const maxSide = Math.min(imgDims.w, imgDims.h);

    if (d.mode === "move") {
      const clamped = clampCropMove(d.ox + dx, d.oy + dy, cropSide);
      setCropOffset(clamped);
    } else if (d.mode === "tl") {
      const delta = Math.max(dx, dy);
      const newSide = Math.max(MIN_CROP_SIZE, Math.min(d.oSide - delta, maxSide));
      const actualDelta = d.oSide - newSide;
      const nx = Math.max(0, d.ox + actualDelta);
      const ny = Math.max(0, d.oy + actualDelta);
      const clampedSide = Math.min(newSide, imgDims.w - nx, imgDims.h - ny);
      setCropSide(Math.max(MIN_CROP_SIZE, clampedSide));
      setCropOffset({ x: nx, y: ny });
    } else if (d.mode === "tr") {
      const delta = Math.max(-dx, dy);
      const newSide = Math.max(MIN_CROP_SIZE, Math.min(d.oSide - delta, maxSide));
      const actualDelta = d.oSide - newSide;
      const ny = Math.max(0, d.oy + actualDelta);
      const clampedSide = Math.min(newSide, imgDims.w - d.ox, imgDims.h - ny);
      setCropSide(Math.max(MIN_CROP_SIZE, clampedSide));
      setCropOffset({ x: d.ox, y: ny });
    } else if (d.mode === "bl") {
      const delta = Math.max(dx, -dy);
      const newSide = Math.max(MIN_CROP_SIZE, Math.min(d.oSide - delta, maxSide));
      const actualDelta = d.oSide - newSide;
      const nx = Math.max(0, d.ox + actualDelta);
      const clampedSide = Math.min(newSide, imgDims.w - nx, imgDims.h - d.oy);
      setCropSide(Math.max(MIN_CROP_SIZE, clampedSide));
      setCropOffset({ x: nx, y: d.oy });
    } else if (d.mode === "br") {
      const delta = Math.max(dx, dy);
      const newSide = Math.max(MIN_CROP_SIZE, Math.min(d.oSide + delta, maxSide));
      const clampedSide = Math.min(newSide, imgDims.w - d.ox, imgDims.h - d.oy);
      setCropSide(Math.max(MIN_CROP_SIZE, clampedSide));
    }
  };

  const cornerResponder = (mode: string) => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderGrant: (e: any) => startDrag(e, mode),
    onResponderMove: moveDrag,
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={cropStyles.overlay}>
        <View style={cropStyles.container}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} borderRadius={20} />
          <View style={cropStyles.header}>
            <Text style={cropStyles.title}>Crop Photo</Text>
            <Pressable onPress={onCancel}><Feather name="x" size={20} color={Colors.dark.textSecondary} /></Pressable>
          </View>
          <Text style={cropStyles.hint}>Drag to move · Drag corners to resize</Text>

          <View style={cropStyles.imageContainer} onLayout={(e) => setContainerW(e.nativeEvent.layout.width)}>
            <View style={{ width: containerW, height: displayH, position: "relative" }}>
              <Image source={{ uri: imageUri }} style={{ width: containerW, height: displayH }} contentFit="contain" />
              <View style={[cropStyles.dimOverlay, { top: 0, left: 0, right: 0, height: dY }]} />
              <View style={[cropStyles.dimOverlay, { top: dY + dSide, left: 0, right: 0, bottom: 0 }]} />
              <View style={[cropStyles.dimOverlay, { top: dY, left: 0, width: dX, height: dSide }]} />
              <View style={[cropStyles.dimOverlay, { top: dY, right: 0, width: Math.max(0, containerW - dX - dSide), height: dSide }]} />

              <View
                style={[cropStyles.cropBox, { left: dX, top: dY, width: dSide, height: dSide }]}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(e) => startDrag(e, "move")}
                onResponderMove={moveDrag}
              >
                <View style={cropStyles.gridH1} />
                <View style={cropStyles.gridH2} />
                <View style={cropStyles.gridV1} />
                <View style={cropStyles.gridV2} />
              </View>

              <View style={[cropStyles.corner, { left: dX - 12, top: dY - 12 }]} {...cornerResponder("tl")}>
                <View style={cropStyles.cornerTL} />
              </View>
              <View style={[cropStyles.corner, { left: dX + dSide - 12, top: dY - 12 }]} {...cornerResponder("tr")}>
                <View style={cropStyles.cornerTR} />
              </View>
              <View style={[cropStyles.corner, { left: dX - 12, top: dY + dSide - 12 }]} {...cornerResponder("bl")}>
                <View style={cropStyles.cornerBL} />
              </View>
              <View style={[cropStyles.corner, { left: dX + dSide - 12, top: dY + dSide - 12 }]} {...cornerResponder("br")}>
                <View style={cropStyles.cornerBR} />
              </View>
            </View>
          </View>

          <View style={cropStyles.buttons}>
            <Pressable style={cropStyles.cancelBtn} onPress={onCancel}>
              <Text style={cropStyles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[cropStyles.confirmBtn, cropSide <= 0 && { opacity: 0.4 }]}
              onPress={() => { if (cropSide > 0) onConfirm(cropOffset.x, cropOffset.y, cropSide); }}
              disabled={cropSide <= 0}
            >
              <LinearGradient colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]} style={StyleSheet.absoluteFill} borderRadius={12} />
              <Feather name="check" size={16} color="#fff" />
              <Text style={cropStyles.confirmText}>Crop</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const cropStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", justifyContent: "center", alignItems: "center", padding: 20 },
  container: { width: "100%", maxWidth: 420, borderRadius: 20, overflow: "hidden", padding: 16 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  title: { fontSize: 18, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  hint: { fontSize: 12, color: Colors.dark.textMuted, marginBottom: 12 },
  imageContainer: { width: "100%", alignItems: "center", overflow: "hidden", borderRadius: 12 },
  dimOverlay: { position: "absolute", backgroundColor: "rgba(0,0,0,0.55)" },
  cropBox: { position: "absolute", borderWidth: 2, borderColor: Colors.dark.neonCyan, zIndex: 10 },
  corner: { position: "absolute", width: 24, height: 24, zIndex: 20 },
  cornerTL: { position: "absolute", top: 10, left: 10, width: 16, height: 16, borderTopWidth: 3, borderLeftWidth: 3, borderColor: "#fff" },
  cornerTR: { position: "absolute", top: 10, right: 10, width: 16, height: 16, borderTopWidth: 3, borderRightWidth: 3, borderColor: "#fff" },
  cornerBL: { position: "absolute", bottom: 10, left: 10, width: 16, height: 16, borderBottomWidth: 3, borderLeftWidth: 3, borderColor: "#fff" },
  cornerBR: { position: "absolute", bottom: 10, right: 10, width: 16, height: 16, borderBottomWidth: 3, borderRightWidth: 3, borderColor: "#fff" },
  gridH1: { position: "absolute", left: 0, right: 0, top: "33.33%", height: 1, backgroundColor: "rgba(255,255,255,0.25)" },
  gridH2: { position: "absolute", left: 0, right: 0, top: "66.66%", height: 1, backgroundColor: "rgba(255,255,255,0.25)" },
  gridV1: { position: "absolute", top: 0, bottom: 0, left: "33.33%", width: 1, backgroundColor: "rgba(255,255,255,0.25)" },
  gridV2: { position: "absolute", top: 0, bottom: 0, left: "66.66%", width: 1, backgroundColor: "rgba(255,255,255,0.25)" },
  buttons: { flexDirection: "row", gap: 12, marginTop: 16, justifyContent: "flex-end" },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 12, borderWidth: 1, borderColor: Colors.dark.border },
  cancelText: { color: Colors.dark.textSecondary, fontFamily: "Inter_600SemiBold", fontSize: 14 },
  confirmBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 20, borderRadius: 12, overflow: "hidden" },
  confirmText: { color: "#fff", fontFamily: "Inter_700Bold", fontSize: 14 },
});

function UploadPostModal({ visible, onClose, onUploaded, currentUsername }: {
  visible: boolean;
  onClose: () => void;
  onUploaded: () => void;
  currentUsername: string;
}) {
  const { user, token } = useAuth();
  const [caption, setCaption] = useState("");
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [uploading, setUploading] = useState(false);
  const [imageFile, setImageFile] = useState<{ uri: string; name: string } | null>(null);
  const [audioFile, setAudioFile] = useState<{ uri: string; name: string } | null>(null);
  const [audioTrimStart, setAudioTrimStart] = useState(0);
  const [audioTrimDuration, setAudioTrimDuration] = useState(30);
  const [uploadProgress, setUploadProgress] = useState("");

  const otherAdmins = ADMINS.filter(a => a.username !== currentUsername.toLowerCase());

  const toggleCollaborator = (admin: Collaborator) => {
    setCollaborators(prev => {
      const exists = prev.find(c => c.username === admin.username);
      if (exists) return prev.filter(c => c.username !== admin.username);
      if (prev.length >= 5) { webSafeAlert("Limit", "Maximum 5 collaborators"); return prev; }
      return [...prev, admin];
    });
  };

  const [cropSource, setCropSource] = useState<{ uri: string; name: string } | null>(null);

  const cropWithCoords = (uri: string, cx: number, cy: number, cSize: number): Promise<string> => {
    return new Promise((resolve) => {
      if (Platform.OS !== "web") { resolve(uri); return; }
      const img = new window.Image();
      if (uri.startsWith("http")) img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = cSize;
          canvas.height = cSize;
          const ctx = canvas.getContext("2d");
          if (!ctx) { resolve(uri); return; }
          ctx.drawImage(img, cx, cy, cSize, cSize, 0, 0, cSize, cSize);
          resolve(canvas.toDataURL("image/jpeg", 0.9));
        } catch { resolve(uri); }
      };
      img.onerror = () => resolve(uri);
      img.src = uri;
    });
  };

  const handleCropConfirm = async (cx: number, cy: number, cSize: number) => {
    if (!cropSource) return;
    const croppedUri = await cropWithCoords(cropSource.uri, cx, cy, cSize);
    setImageFile({ uri: croppedUri, name: cropSource.name });
    setCropSource(null);
  };

  const pickImage = async () => {
    if (Platform.OS === "web") {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.9,
      });
      if (!result.canceled && result.assets?.length) {
        const uri = result.assets[0].uri;
        const name = result.assets[0].fileName || "post.jpg";
        setCropSource({ uri, name });
      }
    } else {
      const result = await DocumentPicker.getDocumentAsync({ type: "image/*", copyToCacheDirectory: true });
      if (!result.canceled && result.assets?.length) {
        setImageFile({ uri: result.assets[0].uri, name: result.assets[0].name || "post.jpg" });
      }
    }
  };

  const pickAudio = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true });
    if (!result.canceled && result.assets?.length) {
      setAudioFile({ uri: result.assets[0].uri, name: result.assets[0].name || "song.mp3" });
      setAudioTrimStart(0);
      setAudioTrimDuration(30);
    }
  };

  const handleUpload = async () => {
    if (!caption.trim() && !imageFile) {
      webSafeAlert("Error", "Please add a caption or image");
      return;
    }
    if (!user) return;
    setUploading(true);
    let imagePath: string | null = null;
    let audioPath: string | null = null;
    try {
      if (imageFile) {
        setUploadProgress("Uploading image...");
        const isCropped = imageFile.uri.startsWith("data:");
        const ext = isCropped ? "jpg" : (imageFile.name.split(".").pop() || "jpg");
        const contentType = isCropped ? "image/jpeg" : `image/${ext === "png" ? "png" : "jpeg"}`;
        const presignRes = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: `post-${Date.now()}.${ext}`, contentType }),
        });
        if (!presignRes.ok) throw new Error("Failed to get upload URL");
        const { uploadURL, objectPath } = await presignRes.json();
        const response = await fetch(imageFile.uri);
        const blob = await response.blob();
        const putRes = await fetch(uploadURL, {
          method: "PUT",
          headers: { "Content-Type": blob.type || "image/jpeg" },
          body: blob,
        });
        if (!putRes.ok) throw new Error("Image upload failed");
        imagePath = objectPath;
      }

      if (audioFile) {
        setUploadProgress("Uploading song...");
        const ext = audioFile.name.split(".").pop() || "mp3";
        const presignRes = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: `song-${Date.now()}.${ext}`, contentType: `audio/${ext === "mp3" ? "mpeg" : ext}` }),
        });
        if (!presignRes.ok) throw new Error("Failed to get upload URL");
        const { uploadURL, objectPath } = await presignRes.json();
        const response = await fetch(audioFile.uri);
        const blob = await response.blob();
        const putRes = await fetch(uploadURL, {
          method: "PUT",
          headers: { "Content-Type": blob.type || "audio/mpeg" },
          body: blob,
        });
        if (!putRes.ok) throw new Error("Audio upload failed");
        audioPath = objectPath;
      }

      setUploadProgress("Saving post...");
      const res = await fetch(`${API_BASE}/api/posts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          caption: caption.trim(),
          imagePath,
          audioPath,
          audioStart: audioFile ? audioTrimStart : null,
          audioDuration: audioFile ? audioTrimDuration : null,
          audioName: audioFile?.name || null,
          collaborators: collaborators.length > 0 ? collaborators : undefined,
          collaboratorUsername: collaborators[0]?.username ?? null,
          collaboratorName: collaborators[0]?.name ?? null,
        }),
      });
      if (res.ok) {
        setCaption("");
        setCollaborators([]);
        setImageFile(null);
        setAudioFile(null);
        setUploadProgress("");
        onClose();
        onUploaded();
        webSafeAlert("Success", "Post created successfully!");
      } else {
        const errData = await res.json().catch(() => ({}));
        webSafeAlert("Error", errData?.message || errData?.error || "Failed to save post");
      }
    } catch (err: any) {
      webSafeAlert("Error", err?.message || "Network error");
    } finally {
      setUploading(false);
      setUploadProgress("");
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={commentStyles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={uploadStyles.sheet}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} borderRadius={24} />
          <View style={commentStyles.commentsHandle} />
          <View style={commentStyles.commentsHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <LinearGradient colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]} style={uploadStyles.iconBg}>
                <Ionicons name="add" size={20} color="#fff" />
              </LinearGradient>
              <Text style={commentStyles.commentsTitle}>Create Post</Text>
            </View>
            <Pressable onPress={onClose}><Feather name="x" size={20} color={Colors.dark.textSecondary} /></Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 550 }}>
            <Text style={uploadStyles.label}>Caption</Text>
            <TextInput
              style={uploadStyles.captionInput}
              placeholder="Write something..."
              placeholderTextColor={Colors.dark.textMuted}
              value={caption}
              onChangeText={setCaption}
              multiline
              maxLength={500}
            />

            <Text style={[uploadStyles.label, { marginTop: 14 }]}>Photo</Text>
            <Pressable style={uploadStyles.pickerBtn} onPress={pickImage}>
              <Feather name={imageFile ? "check-circle" : "image"} size={16} color={imageFile ? Colors.dark.neonGreen : Colors.dark.neonCyan} />
              <Text style={[uploadStyles.pickerText, imageFile && { color: Colors.dark.neonGreen }]}>
                {imageFile ? imageFile.name : "Choose an image"}
              </Text>
            </Pressable>
            {imageFile && Platform.OS === "web" && (
              <Image source={{ uri: imageFile.uri }} style={uploadStyles.imagePreview} contentFit="cover" />
            )}

            <Text style={[uploadStyles.label, { marginTop: 14 }]}>Song (optional, 15/30/45 sec clip)</Text>
            <Pressable style={uploadStyles.pickerBtn} onPress={pickAudio}>
              <Ionicons name={audioFile ? "musical-note" : "musical-notes-outline"} size={16} color={audioFile ? Colors.dark.neonPink : Colors.dark.neonPurple} />
              <Text style={[uploadStyles.pickerText, audioFile && { color: Colors.dark.neonPink }]}>
                {audioFile ? audioFile.name : "Attach a song"}
              </Text>
            </Pressable>

            {audioFile && Platform.OS === "web" && (
              <AudioTrimmer
                audioUri={audioFile.uri}
                audioName={audioFile.name}
                onTrimChange={(s, d) => { setAudioTrimStart(s); setAudioTrimDuration(d); }}
              />
            )}

            <Text style={[uploadStyles.label, { marginTop: 14 }]}>Collaborate with (max 5)</Text>
            <View style={uploadStyles.collabRow}>
              {otherAdmins.map(a => {
                const isSelected = collaborators.some(c => c.username === a.username);
                return (
                  <Pressable
                    key={a.username}
                    style={[uploadStyles.collabBtn, isSelected && uploadStyles.collabBtnActive]}
                    onPress={() => toggleCollaborator(a)}
                  >
                    <LinearGradient
                      colors={getAdminGradient(a.username)}
                      style={uploadStyles.collabAvatar}
                    >
                      <Text style={{ fontSize: 10, fontFamily: "Inter_700Bold", color: "#fff" }}>
                        {a.name[0].toUpperCase()}
                      </Text>
                    </LinearGradient>
                    <Text style={[uploadStyles.collabBtnText, isSelected && { color: Colors.dark.neonCyan }]}>
                      {a.name.split(" ")[0]}
                    </Text>
                    {isSelected && <Feather name="check" size={14} color={Colors.dark.neonCyan} />}
                  </Pressable>
                );
              })}
            </View>

            {uploadProgress ? (
              <Text style={uploadStyles.progressText}>{uploadProgress}</Text>
            ) : null}

            <Pressable style={[uploadStyles.uploadBtn, uploading && { opacity: 0.6 }]} onPress={handleUpload} disabled={uploading}>
              <LinearGradient
                colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={uploadStyles.uploadBtnGrad}
              >
                {uploading ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <ActivityIndicator color="#fff" size="small" />
                    <Text style={uploadStyles.uploadBtnText}>{uploadProgress || "Uploading..."}</Text>
                  </View>
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                    <Text style={uploadStyles.uploadBtnText}>Create Post</Text>
                  </>
                )}
              </LinearGradient>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      <CropModal
        visible={!!cropSource}
        imageUri={cropSource?.uri || ""}
        onConfirm={handleCropConfirm}
        onCancel={() => setCropSource(null)}
      />
    </Modal>
  );
}

function PostCard({ post, onCommentPress, onDelete, isAdmin, activeAudioPostId, onAudioPlay }: {
  post: Post;
  onCommentPress: (post: Post) => void;
  onDelete: (post: Post) => void;
  isAdmin: boolean;
  activeAudioPostId: number | null;
  onAudioPlay: (postId: number | null) => void;
}) {
  const { user } = useAuth();
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(post.likesCount);
  const [likeLoading, setLikeLoading] = useState(false);
  const [resolvedImage, setResolvedImage] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [audioProgress, setAudioProgress] = useState(0);

  const gradient = getAdminGradient(post.uploadedBy);
  const collabs = post.collaboratorsArr ?? [];
  const audioUrl = post.audioPath ? `${API_BASE}/api/storage${post.audioPath}` : null;
  const audioStart = post.audioStart ? parseFloat(post.audioStart) : 0;
  const audioDur = post.audioDuration ? parseFloat(post.audioDuration) : 30;

  const collabDisplayName = (() => {
    const firstName = post.uploadedByName?.split(" ")[0] || post.uploadedBy;
    if (collabs.length === 0) return firstName;
    if (collabs.length === 1) return `${firstName} & ${collabs[0].name.split(" ")[0]}`;
    return `${firstName} +${collabs.length}`;
  })();

  useEffect(() => {
    if (!post.imagePath) return;
    let cancelled = false;
    setResolvedImage(resolveStorageUrlSync(post.imagePath));
    resolveStorageUrl(post.imagePath).then(url => {
      if (!cancelled && url) setResolvedImage(url);
    });
    return () => { cancelled = true; };
  }, [post.imagePath]);

  useEffect(() => {
    if (user) checkLikeStatus();
  }, [user?.id]);

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
      if (audioIntervalRef.current) clearInterval(audioIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    if (activeAudioPostId !== post.id && audioPlaying && audioRef.current) {
      audioRef.current.pause();
      if (audioIntervalRef.current) clearInterval(audioIntervalRef.current);
      setAudioPlaying(false);
      setAudioProgress(0);
    }
  }, [activeAudioPostId]);

  const resolveAudioUrl = async (path: string): Promise<string> => {
    const pathMatch = path.match(/\/api\/storage(\/objects\/.+)$/);
    if (!pathMatch) return path;
    try {
      const res = await fetch(`${API_BASE}/api/storage/resolve-url?path=${encodeURIComponent(pathMatch[1])}`);
      const d = await res.json();
      return d.url || path;
    } catch { return path; }
  };

  const togglePostAudio = async () => {
    if (Platform.OS !== "web" || !audioUrl) return;
    if (audioPlaying && audioRef.current) {
      audioRef.current.pause();
      if (audioIntervalRef.current) clearInterval(audioIntervalRef.current);
      setAudioPlaying(false);
      onAudioPlay(null);
      return;
    }
    onAudioPlay(post.id);
    if (!audioRef.current) {
      const resolved = await resolveAudioUrl(audioUrl);
      audioRef.current = new Audio(resolved);
    }
    audioRef.current.currentTime = audioStart;
    audioRef.current.play().catch(() => {});
    setAudioPlaying(true);
    setAudioProgress(0);
    audioIntervalRef.current = setInterval(() => {
      if (!audioRef.current) return;
      const elapsed = audioRef.current.currentTime - audioStart;
      if (elapsed >= audioDur) {
        audioRef.current.pause();
        setAudioPlaying(false);
        setAudioProgress(0);
        onAudioPlay(null);
        if (audioIntervalRef.current) clearInterval(audioIntervalRef.current);
      } else {
        setAudioProgress(elapsed / audioDur);
      }
    }, 100);
  };

  const checkLikeStatus = async () => {
    if (!user) return;
    try {
      const res = await fetch(`${API_BASE}/api/posts/${post.id}/like-status?userId=${user.id}`);
      const data = await res.json();
      setLiked(data.liked);
    } catch {}
  };

  const handleLike = async () => {
    if (!user) { webSafeAlert("Login Required", "Please login to like posts"); return; }
    if (likeLoading) return;
    setLikeLoading(true);
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikesCount(prev => wasLiked ? prev - 1 : prev + 1);
    try {
      await fetch(`${API_BASE}/api/posts/${post.id}/like`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id }),
      });
    } catch {
      setLiked(wasLiked);
      setLikesCount(prev => wasLiked ? prev + 1 : prev - 1);
    } finally {
      setLikeLoading(false);
    }
  };

  return (
    <Animated.View entering={FadeInDown.springify()} style={postStyles.card}>
      <View style={postStyles.cardHeader}>
        <View style={postStyles.userRow}>
          {post.uploaderProfilePhoto ? (
            <ProfileImage uri={post.uploaderProfilePhoto} size={40} />
          ) : (
            <LinearGradient colors={gradient} style={postStyles.avatar}>
              <Text style={postStyles.avatarText}>{post.uploadedByName?.[0]?.toUpperCase() || "?"}</Text>
            </LinearGradient>
          )}
          {collabs.slice(0, 2).map((c, i) => {
            const cGrad = getAdminGradient(c.username);
            return c.profilePhoto ? (
              <ProfileImage key={c.username} uri={c.profilePhoto} size={40} style={{ marginLeft: i === 0 ? -10 : -8, borderWidth: 2, borderColor: Colors.dark.background }} />
            ) : (
              <LinearGradient key={c.username} colors={cGrad} style={[postStyles.avatar, { marginLeft: i === 0 ? -10 : -8, borderWidth: 2, borderColor: Colors.dark.background }]}>
                <Text style={postStyles.avatarText}>{c.name[0].toUpperCase()}</Text>
              </LinearGradient>
            );
          })}
          {collabs.length > 2 && (
            <View style={[postStyles.avatar, { marginLeft: -8, borderWidth: 2, borderColor: Colors.dark.background, backgroundColor: Colors.dark.surfaceElevated }]}>
              <Text style={[postStyles.avatarText, { fontSize: 11, color: Colors.dark.textMuted }]}>+{collabs.length - 2}</Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={postStyles.userName} numberOfLines={1}>{collabDisplayName}</Text>
              <Feather name="check-circle" size={13} color={Colors.dark.neonCyan} />
            </View>
            <Text style={postStyles.userHandle} numberOfLines={1}>@{post.uploadedBy} · {timeAgo(post.createdAt)}</Text>
          </View>
        </View>
        {isAdmin && (
          <Pressable onPress={() => onDelete(post)} hitSlop={8}>
            <Feather name="trash-2" size={16} color={Colors.dark.error || "#FF4444"} />
          </Pressable>
        )}
      </View>

      {post.caption ? <Text style={postStyles.caption}>{post.caption}</Text> : null}

      {resolvedImage && !imageFailed && (
        <Pressable onPress={audioUrl ? togglePostAudio : undefined} activeOpacity={0.95}>
          <View style={postStyles.imageContainer}>
            <ShimmerLoader width="100%" height="100%" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
            <Image
              source={{ uri: resolvedImage }}
              style={postStyles.image}
              contentFit="cover"
              transition={200}
              onError={() => setImageFailed(true)}
              recyclingKey={resolvedImage}
            />
            {audioUrl && (
              <View style={postStyles.audioOverlay}>
                <View style={postStyles.audioOverlayBadge}>
                  <Ionicons name={audioPlaying ? "volume-high" : "volume-mute"} size={16} color="#fff" />
                </View>
              </View>
            )}
          </View>
        </Pressable>
      )}
      {resolvedImage && imageFailed && (
        <View style={[postStyles.imageContainer, { alignItems: "center", justifyContent: "center", backgroundColor: "#1a1a2e" }]}>
          <MaterialCommunityIcons name="image-broken-variant" size={36} color={Colors.dark.textMuted} />
          <Text style={{ color: Colors.dark.textMuted, fontSize: 12, marginTop: 6 }}>Image unavailable</Text>
        </View>
      )}

      {audioUrl && audioPlaying && (
        <View style={audioPlayerStyles.progressBar}>
          <LinearGradient
            colors={[Colors.dark.neonPurple, Colors.dark.neonPink]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[audioPlayerStyles.progressFill, { width: `${audioProgress * 100}%` } as any]}
          />
        </View>
      )}

      <View style={postStyles.actionsRow}>
        <Pressable style={postStyles.actionBtn} onPress={handleLike}>
          <Ionicons name={liked ? "heart" : "heart-outline"} size={22} color={liked ? Colors.dark.neonPink : Colors.dark.text} />
          <Text style={[postStyles.actionText, liked && { color: Colors.dark.neonPink }]}>{formatCount(likesCount)}</Text>
        </Pressable>

        <Pressable style={postStyles.actionBtn} onPress={() => onCommentPress(post)}>
          <Ionicons name="chatbubble-outline" size={20} color={Colors.dark.text} />
          <Text style={postStyles.actionText}>{formatCount(post.commentsCount)}</Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

export default function PostsScreen() {
  const insets = useSafeAreaInsets();
  const { user, token } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [activeAudioPostId, setActiveAudioPostId] = useState<number | null>(null);

  const isAdmin = user?.role === "admin";
  const topPad = Platform.OS === "web" ? 16 : insets.top + 16;
  const bottomPad = Platform.OS === "web" ? 20 + 64 : insets.bottom + 100;

  const fetchPosts = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/posts`);
      const data = await res.json();
      setPosts(Array.isArray(data) ? data : []);
    } catch {
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchPosts(); }, []);

  const onRefresh = () => { setRefreshing(true); fetchPosts(); };

  const handleDelete = (post: Post) => {
    webSafeConfirm("Delete Post", "Are you sure you want to delete this post?", async () => {
      try {
        await fetch(`${API_BASE}/api/posts/${post.id}`, { method: "DELETE", headers: token ? { Authorization: `Bearer ${token}` } : {} });
        setPosts(prev => prev.filter(p => p.id !== post.id));
      } catch {
        webSafeAlert("Error", "Failed to delete post");
      }
    });
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: topPad }]}>
        <View>
          <Text style={styles.headerTitle}>Posts</Text>
          <Text style={styles.headerSubtitle}>From KS Team</Text>
        </View>
        {isAdmin && (
          <Pressable onPress={() => setShowUpload(true)} style={styles.addBtn}>
            <LinearGradient colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]} style={styles.addBtnGrad}>
              <Ionicons name="add" size={20} color="#fff" />
            </LinearGradient>
          </Pressable>
        )}
      </View>

      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color={Colors.dark.neonCyan} />
        </View>
      ) : posts.length === 0 ? (
        <View style={styles.emptyContainer}>
          <LinearGradient colors={[Colors.dark.neonCyan + "15", Colors.dark.neonPurple + "10"]} style={styles.emptyIcon}>
            <Feather name="image" size={36} color={Colors.dark.neonCyan} />
          </LinearGradient>
          <Text style={styles.emptyTitle}>No Posts Yet</Text>
          <Text style={styles.emptySubtitle}>
            {isAdmin ? "Create the first post!" : "Check back soon for new posts."}
          </Text>
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={item => String(item.id)}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.dark.neonCyan} />}
          contentContainerStyle={{ paddingBottom: bottomPad, paddingHorizontal: 16 }}
          renderItem={({ item }) => (
            <PostCard
              post={item}
              onCommentPress={p => { setSelectedPost(p); setShowComments(true); }}
              onDelete={handleDelete}
              isAdmin={isAdmin}
              activeAudioPostId={activeAudioPostId}
              onAudioPlay={setActiveAudioPostId}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
        />
      )}

      <UploadPostModal
        visible={showUpload}
        onClose={() => setShowUpload(false)}
        onUploaded={fetchPosts}
        currentUsername={user?.username ?? ""}
      />

      <PostCommentsModal
        visible={showComments}
        post={selectedPost}
        onClose={() => { setShowComments(false); fetchPosts(); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerTitle: { fontSize: 28, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  headerSubtitle: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 2 },
  addBtn: { borderRadius: 14, overflow: "hidden" },
  addBtnGrad: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  emptyContainer: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 40, gap: 16 },
  emptyIcon: { width: 80, height: 80, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  emptySubtitle: { fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", textAlign: "center" },
});

const postStyles = StyleSheet.create({
  card: {
    backgroundColor: Colors.dark.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
  },
  userRow: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
  userName: { fontSize: 14, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  userHandle: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  caption: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  imageContainer: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: "#0a0a15",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  audioOverlay: {
    position: "absolute",
    top: 12,
    right: 12,
  },
  audioOverlayBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.border,
  },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
});

const audioPlayerStyles = StyleSheet.create({
  container: { marginHorizontal: 16, marginBottom: 10, borderRadius: 12, overflow: "hidden" },
  bg: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  name: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium", color: Colors.dark.text },
  progressBar: { height: 2, backgroundColor: Colors.dark.border },
  progressFill: { height: 2, borderRadius: 1 },
});

const trimmerStyles = StyleSheet.create({
  container: {
    marginTop: 10,
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.dark.neonPurple + "30",
  },
  loadingText: { fontSize: 12, color: Colors.dark.textMuted, marginTop: 8, textAlign: "center" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  songInfo: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
  songName: { fontSize: 13, fontFamily: "Inter_500Medium", color: Colors.dark.text, flex: 1 },
  playBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.dark.neonPurple,
    alignItems: "center",
    justifyContent: "center",
  },
  waveformContainer: { position: "relative", marginBottom: 14 },
  waveformBg: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 44,
    gap: 2,
  },
  waveBar: { flex: 1, borderRadius: 2, minHeight: 4 },
  trimRegion: {
    position: "absolute",
    top: 0,
    bottom: 0,
    borderWidth: 1.5,
    borderColor: Colors.dark.neonCyan + "80",
    borderRadius: 4,
    backgroundColor: Colors.dark.neonCyan + "08",
  },
  sectionLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: Colors.dark.textMuted, marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.5 },
  durationRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  durationBtn: { flex: 1, borderRadius: 12, overflow: "hidden" },
  durationBtnActive: {},
  durationBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
  },
  durationBtnInner: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    backgroundColor: Colors.dark.surface,
  },
  durationBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: Colors.dark.textMuted },
  durationBtnTextActive: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#fff" },
  startLabelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  startTimeText: { fontSize: 14, fontFamily: "Inter_700Bold", color: Colors.dark.neonCyan },
  sliderTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.dark.border,
    marginBottom: 6,
    position: "relative",
    overflow: "visible",
    justifyContent: "center",
    cursor: "pointer",
    paddingVertical: 10,
  } as any,
  sliderFill: {
    position: "absolute",
    left: 0,
    top: 10,
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  sliderThumb: {
    position: "absolute",
    top: 2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.dark.neonCyan,
    marginLeft: -11,
    shadowColor: Colors.dark.neonCyan,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 4,
    borderWidth: 2,
    borderColor: "#fff",
  },
  sliderLabels: { flexDirection: "row", justifyContent: "space-between", marginBottom: 10 },
  sliderLabelText: { fontSize: 10, fontFamily: "Inter_400Regular", color: Colors.dark.textMuted },
  hint: { fontSize: 11, fontFamily: "Inter_400Regular", color: Colors.dark.neonCyan, textAlign: "center", marginTop: 4 },
});

const commentStyles = StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  commentsSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden", maxHeight: "80%", minHeight: 300, paddingBottom: 24 },
  commentsHandle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: Colors.dark.textMuted + "60",
    alignSelf: "center",
    marginTop: 12, marginBottom: 16,
  },
  commentsHeader: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingHorizontal: 20, marginBottom: 16,
  },
  commentsTitle: { fontSize: 18, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  emptyComments: { alignItems: "center", gap: 12, paddingVertical: 40 },
  emptyCommentsText: { fontSize: 14, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  commentItem: { flexDirection: "row", gap: 12, paddingHorizontal: 20, paddingVertical: 10 },
  commentItemPinned: {
    backgroundColor: Colors.dark.neonCyan + "08",
    borderLeftWidth: 2,
    borderLeftColor: Colors.dark.neonCyan,
  },
  commentAvatar: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: "center", justifyContent: "center",
    flexShrink: 0,
  },
  commentAvatarImg: {
    width: 32, height: 32, borderRadius: 16,
    flexShrink: 0,
  },
  commentInputAvatar: {
    width: 36, height: 36, borderRadius: 18,
    flexShrink: 0,
  },
  commentAvatarText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff" },
  commentMeta: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  commentName: { fontSize: 13, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  commentTime: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  commentText: { fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", lineHeight: 20, marginTop: 2 },
  commentActions: { flexDirection: "column", gap: 10, alignItems: "center", justifyContent: "center", paddingLeft: 4 },
  commentLikeBtn: { alignItems: "center", gap: 2 },
  commentLikeCount: { fontSize: 10, fontFamily: "Inter_500Medium", color: Colors.dark.textMuted },
  authorBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  authorBadgeText: { fontSize: 9, fontFamily: "Inter_700Bold", color: "#fff", letterSpacing: 0.5 },
  pinnedLabel: { flexDirection: "row", alignItems: "center", gap: 2 },
  pinnedLabelText: { fontSize: 9, fontFamily: "Inter_600SemiBold", color: Colors.dark.neonCyan },
  replyBtn: { marginTop: 4 },
  replyBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: Colors.dark.textMuted },
  replyItem: { paddingLeft: 0, paddingVertical: 6 },
  repliesContainer: { marginLeft: 52, borderLeftWidth: 1, borderLeftColor: Colors.dark.border, paddingLeft: 12 },
  viewRepliesBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 4 },
  viewRepliesText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: Colors.dark.neonCyan },
  replyLine: { width: 20, height: 1, backgroundColor: Colors.dark.textMuted },
  replyBanner: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 8,
    backgroundColor: Colors.dark.neonCyan + "10",
    borderTopWidth: 1, borderTopColor: Colors.dark.neonCyan + "30",
  },
  replyBannerText: { fontSize: 13, fontFamily: "Inter_500Medium", color: Colors.dark.textSecondary },
  commentInput: {
    flexDirection: "row", alignItems: "flex-end", gap: 10,
    paddingHorizontal: 20, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: Colors.dark.border,
  },
  commentInputField: {
    flex: 1,
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 16, borderWidth: 1, borderColor: Colors.dark.border,
    paddingHorizontal: 14, paddingVertical: 10,
    color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 14,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40, height: 40, borderRadius: 12,
    overflow: "hidden", alignItems: "center", justifyContent: "center",
    backgroundColor: Colors.dark.neonCyan,
  },
  loginToComment: {
    textAlign: "center", fontSize: 14, color: Colors.dark.textMuted,
    fontFamily: "Inter_400Regular", paddingVertical: 16,
  },
});

const uploadStyles = StyleSheet.create({
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden", paddingHorizontal: 20, paddingBottom: 36 },
  iconBg: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: Colors.dark.textSecondary, marginBottom: 8 },
  captionInput: {
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12, borderWidth: 1, borderColor: Colors.dark.border,
    paddingHorizontal: 14, paddingVertical: 12,
    color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 14,
    height: 80, textAlignVertical: "top",
  },
  pickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.dark.neonCyan + "40",
    borderStyle: "dashed",
  },
  pickerText: { fontSize: 13, fontFamily: "Inter_400Regular", color: Colors.dark.neonCyan, flex: 1 },
  imagePreview: {
    width: "100%",
    height: 180,
    borderRadius: 12,
    marginTop: 10,
  },
  collabRow: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginBottom: 4 },
  collabBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingVertical: 8, paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: Colors.dark.surfaceElevated,
    borderWidth: 1, borderColor: Colors.dark.border,
  },
  collabBtnActive: { borderColor: Colors.dark.neonCyan, backgroundColor: Colors.dark.neonCyan + "10" },
  collabBtnText: { fontSize: 13, color: Colors.dark.textMuted, fontFamily: "Inter_500Medium" },
  collabAvatar: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  progressText: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", marginTop: 6, textAlign: "center" },
  uploadBtn: { borderRadius: 14, overflow: "hidden", marginTop: 16 },
  uploadBtnGrad: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14 },
  uploadBtnText: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#fff" },
});
