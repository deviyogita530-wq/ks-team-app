import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  FlatList,
  Pressable,
  Platform,
  Modal,
  TextInput,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  ActivityIndicator,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown } from "react-native-reanimated";
import * as WebBrowser from "expo-web-browser";
import { VideoView, useVideoPlayer } from "expo-video";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Image } from "expo-image";
import { usePathname } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/auth";
import { webSafeAlert, webSafeConfirm } from "@/utils/alert";
import { showNotification, requestNotificationPermission } from "@/utils/notifications";

const SCREEN_WIDTH = Dimensions.get("window").width;

import { API_BASE } from "@/utils/apiBase";
import { resolveStorageUrl, resolveStorageUrlSync } from "@/utils/resolveStorageUrl";
import { ProfileImage } from "@/components/ProfileImage";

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


interface Reel {
  id: number;
  instagramUrl: string;
  caption: string;
  uploadedBy: string;
  uploadedByName: string;
  collaboratorUsername: string | null;
  collaboratorName: string | null;
  collaboratorsArr: Collaborator[];
  uploaderProfilePhoto: string | null;
  videoPath: string | null;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
}

interface Comment {
  id: number;
  reelId: number;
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

function CommentsModal({ visible, reel, onClose }: { visible: boolean; reel: Reel | null; onClose: () => void }) {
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
    if (visible && reel) {
      fetchComments();
      fetchLikedComments();
      fetchAdminLikers();
      if (Platform.OS === "web") requestNotificationPermission();
    }
  }, [visible, reel?.id]);

  const fetchComments = async () => {
    if (!reel) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/reels/${reel.id}/comments`);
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
    if (!reel || !user) return;
    try {
      const res = await fetch(`${API_BASE}/api/reels/${reel.id}/comments/liked?userId=${user.id}`);
      if (res.ok) {
        const ids: number[] = await res.json();
        setLikedCommentIds(new Set(ids));
      }
    } catch {}
  };

  const fetchAdminLikers = async () => {
    if (!reel) return;
    try {
      const res = await fetch(`${API_BASE}/api/reels/${reel.id}/comments/admin-likers`);
      if (res.ok) setAdminLikers(await res.json());
    } catch {}
  };

  const toggleCommentLike = async (commentId: number) => {
    if (!user || !reel) return;
    const wasLiked = likedCommentIds.has(commentId);
    const newLiked = new Set(likedCommentIds);
    if (wasLiked) newLiked.delete(commentId); else newLiked.add(commentId);
    setLikedCommentIds(newLiked);
    setComments(prev => prev.map(c =>
      c.id === commentId ? { ...c, likesCount: wasLiked ? Math.max(0, c.likesCount - 1) : c.likesCount + 1 } : c
    ));
    try {
      const endpoint = wasLiked ? "unlike" : "like";
      const res = await fetch(`${API_BASE}/api/reels/${reel.id}/comments/${commentId}/${endpoint}`, {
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
    if (!user || !reel || !commentText.trim()) return;
    setPosting(true);
    try {
      const res = await fetch(`${API_BASE}/api/reels/${reel.id}/comments`, {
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
    if (!reel || !user || !token) return;
    webSafeConfirm("Delete Comment", "Are you sure?", async () => {
      try {
        const res = await fetch(
          `${API_BASE}/api/reels/${reel.id}/comments/${commentId}`,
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
    if (!reel || !user || !token) return;
    try {
      const res = await fetch(`${API_BASE}/api/reels/${reel.id}/comments/${comment.id}/pin`, {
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
      <View key={c.id} style={[styles.commentItem, c.isPinned && styles.commentItemPinned, isReply && styles.replyItem]}>
        {c.profilePhoto ? (
          <ProfileImage uri={c.profilePhoto} size={isReply ? 26 : 32} />
        ) : (
          <LinearGradient colors={getAdminGradient(c.username)} style={[styles.commentAvatar, isReply && { width: 26, height: 26, borderRadius: 13 }]}>
            <Text style={[styles.commentAvatarText, isReply && { fontSize: 10 }]}>{c.name[0].toUpperCase()}</Text>
          </LinearGradient>
        )}
        <View style={{ flex: 1 }}>
          <View style={styles.commentMeta}>
            <Text style={styles.commentName}>{c.username}</Text>
            {commentIsAdmin && (
              <LinearGradient
                colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                style={styles.authorBadge}
              >
                <Text style={styles.authorBadgeText}>Author</Text>
              </LinearGradient>
            )}
            {c.isPinned && (
              <View style={styles.pinnedLabel}>
                <MaterialCommunityIcons name="pin" size={10} color={Colors.dark.neonCyan} />
                <Text style={styles.pinnedLabelText}>Pinned</Text>
              </View>
            )}
            <Text style={styles.commentTime}>{timeAgo(c.createdAt)}</Text>
          </View>
          <Text style={styles.commentText}>{c.text}</Text>
          {user && !isReply && (
            <Pressable onPress={() => { setReplyTo({ id: c.id, username: c.username }); }} style={styles.replyBtn}>
              <Text style={styles.replyBtnText}>Reply</Text>
            </Pressable>
          )}
        </View>
        <View style={styles.commentActions}>
          <View style={{ alignItems: "center" }}>
            <Pressable onPress={() => toggleCommentLike(c.id)} hitSlop={8} style={styles.commentLikeBtn}>
              <Ionicons
                name={likedCommentIds.has(c.id) ? "heart" : "heart-outline"}
                size={isReply ? 14 : 16}
                color={likedCommentIds.has(c.id) ? "#FF3040" : Colors.dark.textMuted}
              />
              {(c.likesCount || 0) > 0 && (
                <Text style={[styles.commentLikeCount, likedCommentIds.has(c.id) && { color: "#FF3040" }]}>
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
          <View style={styles.repliesContainer}>
            {!isExpanded ? (
              <Pressable
                style={styles.viewRepliesBtn}
                onPress={() => setExpandedReplies(prev => new Set([...prev, c.id]))}
              >
                <View style={styles.replyLine} />
                <Text style={styles.viewRepliesText}>View {replies.length} {replies.length === 1 ? "reply" : "replies"}</Text>
              </Pressable>
            ) : (
              <>
                {replies.map(r => renderSingleComment(r, true))}
                <Pressable
                  style={styles.viewRepliesBtn}
                  onPress={() => setExpandedReplies(prev => { const n = new Set(prev); n.delete(c.id); return n; })}
                >
                  <View style={styles.replyLine} />
                  <Text style={styles.viewRepliesText}>Hide replies</Text>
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
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.commentsSheet}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} borderRadius={24} />
          <View style={styles.commentsHandle} />
          <View style={styles.commentsHeader}>
            <Text style={styles.commentsTitle}>Comments{commentCount > 0 ? ` (${commentCount})` : ""}</Text>
            <Pressable onPress={onClose}><Feather name="x" size={20} color={Colors.dark.textSecondary} /></Pressable>
          </View>
          {loading ? (
            <ActivityIndicator color={Colors.dark.neonCyan} style={{ marginTop: 32 }} />
          ) : comments.length === 0 ? (
            <View style={styles.emptyComments}>
              <Feather name="message-circle" size={36} color={Colors.dark.textMuted} />
              <Text style={styles.emptyCommentsText}>No comments yet. Be the first!</Text>
            </View>
          ) : (
            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
              {topLevelComments.map(renderComment)}
            </ScrollView>
          )}
          {user ? (
            <View>
              {replyTo && (
                <View style={styles.replyBanner}>
                  <Text style={styles.replyBannerText}>Replying to <Text style={{ color: Colors.dark.neonCyan }}>@{replyTo.username}</Text></Text>
                  <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
                    <Feather name="x" size={16} color={Colors.dark.textSecondary} />
                  </Pressable>
                </View>
              )}
              <View style={styles.commentInput}>
                {user.profilePhoto ? (
                  <ProfileImage uri={user.profilePhoto} size={36} />
                ) : (
                  <View style={[styles.commentAvatar, { width: 36, height: 36, borderRadius: 18 }]}>
                    <Text style={styles.commentAvatarText}>{user.name[0].toUpperCase()}</Text>
                  </View>
                )}
                <TextInput
                  style={styles.commentInputField}
                  placeholder={replyTo ? `Reply to @${replyTo.username}...` : "Add a comment..."}
                  placeholderTextColor={Colors.dark.textMuted}
                  value={commentText}
                  onChangeText={setCommentText}
                  multiline
                />
                <Pressable
                  style={[styles.sendBtn, (!commentText.trim() || posting) && { opacity: 0.4 }]}
                  onPress={postComment}
                  disabled={!commentText.trim() || posting}
                >
                  {posting ? <ActivityIndicator size="small" color="#000" /> : <Feather name="send" size={18} color="#000" />}
                </Pressable>
              </View>
            </View>
          ) : (
            <Text style={styles.loginToComment}>Login to comment</Text>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function UploadReelModal({ visible, onClose, onUploaded, currentUsername }: {
  visible: boolean;
  onClose: () => void;
  onUploaded: () => void;
  currentUsername: string;
}) {
  const { user } = useAuth();
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [uploading, setUploading] = useState(false);
  const [videoFile, setVideoFile] = useState<{ uri: string; name: string } | null>(null);
  const [uploadProgress, setUploadProgress] = useState("");

  const otherAdmins = ADMINS.filter(a => a.username !== currentUsername.toLowerCase());

  const toggleCollaborator = (admin: Collaborator) => {
    setCollaborators(prev => {
      const exists = prev.find(c => c.username === admin.username);
      if (exists) return prev.filter(c => c.username !== admin.username);
      if (prev.length >= 5) { webSafeAlert("Limit", "Maximum 5 collaborators allowed"); return prev; }
      return [...prev, admin];
    });
  };

  const pickVideo = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: "video/*", copyToCacheDirectory: true });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    setVideoFile({ uri: asset.uri, name: asset.name || "reel.mp4" });
  };

  const handleUpload = async () => {
    if (!url.trim()) { webSafeAlert("Error", "Please paste your Instagram reel link"); return; }
    if (!url.includes("instagram.com")) { webSafeAlert("Error", "Please enter a valid Instagram URL"); return; }
    if (!user) return;
    setUploading(true);
    let videoPath: string | null = null;
    try {
      if (videoFile) {
        setUploadProgress("Uploading video...");
        const ext = videoFile.name.split(".").pop() || "mp4";
        const presignRes = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: `reel-${Date.now()}.${ext}`, contentType: "video/mp4" }),
        });
        if (!presignRes.ok) throw new Error("Failed to get upload URL");
        const { uploadURL, objectPath } = await presignRes.json();
        if (Platform.OS === "web") {
          const response = await fetch(videoFile.uri);
          const blob = await response.blob();
          const putRes = await fetch(uploadURL, {
            method: "PUT",
            headers: { "Content-Type": "video/mp4" },
            body: blob,
          });
          if (!putRes.ok) throw new Error("Video upload failed");
        } else {
          const uploadRes = await FileSystem.uploadAsync(uploadURL, videoFile.uri, {
            httpMethod: "PUT",
            headers: { "Content-Type": "video/mp4" },
          });
          if (uploadRes.status < 200 || uploadRes.status >= 300) throw new Error("Video upload failed");
        }
        videoPath = objectPath;
      }
      setUploadProgress("Saving reel...");
      const res = await fetch(`${API_BASE}/api/reels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instagramUrl: url.trim(),
          caption: caption.trim(),
          uploadedBy: user.username,
          uploadedByName: user.name,
          collaborators: collaborators.length > 0 ? collaborators : undefined,
          collaboratorUsername: collaborators[0]?.username ?? null,
          collaboratorName: collaborators[0]?.name ?? null,
          videoPath,
        }),
      });
      if (res.ok) {
        setUrl(""); setCaption(""); setCollaborators([]); setVideoFile(null); setUploadProgress("");
        onClose(); onUploaded();
        webSafeAlert("Success", "Reel uploaded successfully!");
      } else {
        webSafeAlert("Error", "Failed to save reel");
      }
    } catch (err: any) {
      webSafeAlert("Error", err?.message || "Network error. Please try again.");
    } finally {
      setUploading(false);
      setUploadProgress("");
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.uploadSheet}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} borderRadius={24} />
          <View style={styles.commentsHandle} />
          <View style={styles.commentsHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <LinearGradient colors={[Colors.dark.neonPurple, Colors.dark.neonPink]} style={styles.uploadIconBg}>
                <Ionicons name="add" size={20} color="#fff" />
              </LinearGradient>
              <Text style={styles.commentsTitle}>Upload Reel</Text>
            </View>
            <Pressable onPress={onClose}><Feather name="x" size={20} color={Colors.dark.textSecondary} /></Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 550 }}>
            <Text style={styles.uploadLabel}>Instagram Reel Link</Text>
            <View style={styles.uploadInputWrapper}>
              <Ionicons name="logo-instagram" size={18} color={Colors.dark.neonPink} style={{ marginLeft: 14 }} />
              <TextInput
                style={styles.uploadInput}
                placeholder="https://www.instagram.com/reel/..."
                placeholderTextColor={Colors.dark.textMuted}
                value={url}
                onChangeText={setUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
            </View>

            <Text style={[styles.uploadLabel, { marginTop: 14 }]}>Caption</Text>
            <TextInput
              style={styles.captionInput}
              placeholder="Add a caption..."
              placeholderTextColor={Colors.dark.textMuted}
              value={caption}
              onChangeText={setCaption}
              multiline
              maxLength={300}
            />

            <Text style={[styles.uploadLabel, { marginTop: 14 }]}>Collaborate with (max 5)</Text>
            <View style={styles.collaboratorRow}>
              {otherAdmins.map(a => {
                const isSelected = collaborators.some(c => c.username === a.username);
                return (
                  <Pressable
                    key={a.username}
                    style={[styles.collaboratorBtn, isSelected && styles.collaboratorBtnActive]}
                    onPress={() => toggleCollaborator(a)}
                  >
                    <LinearGradient
                      colors={getAdminGradient(a.username)}
                      style={styles.collaboratorAvatarSmall}
                    >
                      <Text style={{ fontSize: 10, fontFamily: "Inter_700Bold", color: "#fff" }}>
                        {a.name[0].toUpperCase()}
                      </Text>
                    </LinearGradient>
                    <Text style={[styles.collaboratorBtnText, isSelected && { color: Colors.dark.neonCyan }]}>
                      {a.name.split(" ")[0]}
                    </Text>
                    {isSelected && <Feather name="check" size={14} color={Colors.dark.neonCyan} />}
                  </Pressable>
                );
              })}
            </View>

            {user && (
              <View style={styles.uploaderRow}>
                <Ionicons name="shield-checkmark" size={14} color={Colors.dark.neonPurple} />
                <Text style={styles.uploaderText}>Uploading as </Text>
                <Text style={[styles.uploaderText, { color: Colors.dark.neonCyan, fontFamily: "Inter_600SemiBold" }]}>
                  {user.name}
                </Text>
                {collaborators.length > 0 && (
                  <>
                    <Text style={[styles.uploaderText, { color: Colors.dark.textMuted }]}> + </Text>
                    <Text style={[styles.uploaderText, { color: Colors.dark.neonPurple, fontFamily: "Inter_600SemiBold" }]}>
                      {collaborators.map(c => c.name.split(" ")[0]).join(", ")}
                    </Text>
                  </>
                )}
              </View>
            )}

            <Text style={[styles.uploadLabel, { marginTop: 14 }]}>In-App Video (optional)</Text>
            <Pressable style={styles.videoPickerBtn} onPress={pickVideo}>
              <Feather name={videoFile ? "check-circle" : "video"} size={16} color={videoFile ? Colors.dark.neonGreen : Colors.dark.neonCyan} />
              <Text style={[styles.videoPickerText, videoFile && { color: Colors.dark.neonGreen }]}>
                {videoFile ? videoFile.name : "Attach video file for in-app playback"}
              </Text>
            </Pressable>

            {uploadProgress ? (
              <Text style={styles.uploadProgressText}>{uploadProgress}</Text>
            ) : null}

            <Pressable style={[styles.uploadBtn, uploading && { opacity: 0.6 }]} onPress={handleUpload} disabled={uploading}>
              <LinearGradient
                colors={[Colors.dark.neonPurple, Colors.dark.neonPink]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.uploadBtnGrad}
              >
                {uploading ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <ActivityIndicator color="#fff" size="small" />
                    <Text style={styles.uploadBtnText}>{uploadProgress || "Uploading..."}</Text>
                  </View>
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                    <Text style={styles.uploadBtnText}>Upload Reel</Text>
                  </>
                )}
              </LinearGradient>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function InAppVideoPlayer({ videoUrl, reelHeight, isFocused, userHasInteracted, onUserInteract }: { videoUrl: string; reelHeight: number; isFocused: boolean; userHasInteracted?: boolean; onUserInteract?: () => void }) {
  const { width: winW } = useWindowDimensions();
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [feedbackIcon, setFeedbackIcon] = useState<string | null>(null);
  const webVideoRef = useRef<HTMLVideoElement | null>(null);
  const isWeb = Platform.OS === "web";
  const [isMuted, setIsMuted] = useState(isWeb);
  const [isBuffering, setIsBuffering] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    if (!videoUrl) { setResolvedUrl(null); return; }
    let cancelled = false;
    setResolvedUrl(resolveStorageUrlSync(videoUrl));
    resolveStorageUrl(videoUrl).then(url => {
      if (!cancelled && url) setResolvedUrl(url);
    });
    return () => { cancelled = true; };
  }, [videoUrl]);

  const player = useVideoPlayer(isWeb ? "" : (resolvedUrl ?? ""), p => { p.loop = true; });

  const focusedRef = useRef(isFocused);
  const pausedRef = useRef(isPaused);
  const srcLoadedRef = useRef<string | null>(null);
  focusedRef.current = isFocused;
  pausedRef.current = isPaused;

  useEffect(() => {
    if (isWeb) {
      const el = webVideoRef.current;
      if (!el) return;
      let cleanups: (() => void)[] = [];

      if (!isFocused) {
        try { el.pause(); } catch {}
        return;
      }

      if (userHasInteracted) {
        el.muted = false;
        setIsMuted(false);
      } else {
        el.muted = true;
        setIsMuted(true);
      }

      const srcChanged = resolvedUrl && srcLoadedRef.current !== resolvedUrl;
      if (srcChanged) {
        setIsBuffering(true);
        setVideoFailed(false);
        el.src = resolvedUrl!;
        srcLoadedRef.current = resolvedUrl;
      }

      const tryPlay = () => {
        if (!focusedRef.current || pausedRef.current) return;
        if (!el.paused) return;
        const p = el.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => {
            if (!focusedRef.current || pausedRef.current) return;
            el.muted = true;
            setIsMuted(true);
            el.play().catch(() => {});
          });
        }
      };

      const onStall = () => {
        if (focusedRef.current && !pausedRef.current && el.paused) {
          tryPlay();
        }
      };
      const onWaiting = () => { setIsBuffering(true); };
      const onPlaying = () => { setIsBuffering(false); setVideoFailed(false); };
      const onCanPlay = () => { setIsBuffering(false); };
      const onError = () => { setVideoFailed(true); setIsBuffering(false); };
      el.addEventListener("stalled", onStall);
      el.addEventListener("waiting", onWaiting);
      el.addEventListener("playing", onPlaying);
      el.addEventListener("canplay", onCanPlay);
      el.addEventListener("error", onError);
      cleanups.push(() => {
        el.removeEventListener("stalled", onStall);
        el.removeEventListener("waiting", onWaiting);
        el.removeEventListener("playing", onPlaying);
        el.removeEventListener("canplay", onCanPlay);
        el.removeEventListener("error", onError);
      });

      if (resolvedUrl && !isPaused) {
        if (el.readyState >= 2 || !srcChanged) {
          tryPlay();
        } else {
          el.load();
          let handled = false;
          const onReady = () => {
            if (handled) return;
            handled = true;
            el.removeEventListener("canplay", onReady);
            el.removeEventListener("loadeddata", onReady);
            if (focusedRef.current && !pausedRef.current) tryPlay();
          };
          el.addEventListener("canplay", onReady);
          el.addEventListener("loadeddata", onReady);
          cleanups.push(() => {
            el.removeEventListener("canplay", onReady);
            el.removeEventListener("loadeddata", onReady);
          });

          const timeout = setTimeout(() => {
            if (!handled && focusedRef.current && !pausedRef.current) {
              handled = true;
              el.removeEventListener("canplay", onReady);
              el.removeEventListener("loadeddata", onReady);
              tryPlay();
            }
          }, 5000);
          cleanups.push(() => clearTimeout(timeout));
        }
      } else {
        try { if (!el.paused) el.pause(); } catch {}
      }

      return () => { cleanups.forEach(fn => fn()); };
    } else {
      try {
        if (resolvedUrl && isFocused && !isPaused) player.play();
        else player.pause();
      } catch {}
    }
  }, [resolvedUrl, isFocused, isPaused, userHasInteracted]);

  useEffect(() => {
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    };
  }, []);

  const showFeedback = (icon: string) => {
    setFeedbackIcon(icon);
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedbackIcon(null), 600);
  };

  const scheduleHide = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShowControls(false), 3000);
  };

  const handleTap = () => {
    if (isWeb && webVideoRef.current) {
      const el = webVideoRef.current;
      if (isMuted) {
        el.muted = false;
        setIsMuted(false);
        onUserInteract?.();
        showFeedback("volume-2");
        if (el.paused) {
          el.play().catch(() => {});
          setIsPaused(false);
        }
        setShowControls(true);
        scheduleHide();
        return;
      }
      if (el.paused) {
        el.play().catch((err: any) => {
          el.muted = true;
          setIsMuted(true);
          el.play().catch(() => {});
        });
        setIsPaused(false);
        showFeedback("play");
      } else {
        el.pause();
        setIsPaused(true);
        showFeedback("pause");
      }
    } else {
      setIsPaused(p => {
        const next = !p;
        showFeedback(next ? "pause" : "play");
        return next;
      });
    }
    setShowControls(true);
    scheduleHide();
  };

  const seekBy = (seconds: number) => {
    try {
      if (isWeb && webVideoRef.current) {
        webVideoRef.current.currentTime = Math.max(0, webVideoRef.current.currentTime + seconds);
      } else {
        const current = player.currentTime;
        player.currentTime = Math.max(0, current + seconds);
      }
    } catch {}
    showFeedback(seconds > 0 ? "fast-forward" : "rewind");
    scheduleHide();
  };

  const videoW = winW;
  const videoH = reelHeight;

  if (!resolvedUrl) {
    return (
      <View style={{ width: videoW, height: videoH, alignItems: "center", justifyContent: "center", backgroundColor: "#000" }}>
        <ActivityIndicator size="large" color={Colors.dark.neonCyan} />
      </View>
    );
  }

  return (
    <View style={{ width: videoW, height: videoH, backgroundColor: "#000" }}>
      {isWeb ? (
        <video
          ref={webVideoRef}
          src={resolvedUrl ?? undefined}
          style={{ width: videoW, height: videoH, objectFit: "cover", backgroundColor: "#000", pointerEvents: "none" } as any}
          loop
          muted={isMuted}
          playsInline
          preload="auto"
        />
      ) : (
        <VideoView
          player={player}
          style={{ width: videoW, height: videoH }}
          contentFit="cover"
          nativeControls={false}
        />
      )}
      {isWeb && isBuffering && !isPaused && !videoFailed && (
        <View style={{ ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.3)" }} pointerEvents="none">
          <ActivityIndicator size="large" color={Colors.dark.neonCyan} />
        </View>
      )}
      {videoFailed && (
        <View style={{ ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" }}>
          <MaterialCommunityIcons name="video-off-outline" size={40} color={Colors.dark.textMuted} />
          <Text style={{ color: Colors.dark.textSecondary, marginTop: 8, fontSize: 13 }}>Failed to load</Text>
          <Pressable
            onPress={() => {
              setVideoFailed(false);
              setIsBuffering(true);
              if (webVideoRef.current && resolvedUrl) {
                webVideoRef.current.src = resolvedUrl;
                webVideoRef.current.load();
                const tryRetryPlay = () => {
                  if (focusedRef.current && !pausedRef.current && webVideoRef.current) {
                    webVideoRef.current.play().catch(() => {});
                  }
                };
                webVideoRef.current.addEventListener("canplay", tryRetryPlay, { once: true });
              }
            }}
            style={{ marginTop: 10, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 16, backgroundColor: Colors.dark.neonCyan + "20", borderWidth: 1, borderColor: Colors.dark.neonCyan }}
          >
            <Text style={{ color: Colors.dark.neonCyan, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>Retry</Text>
          </Pressable>
        </View>
      )}
      <Pressable style={StyleSheet.absoluteFill} onPress={handleTap}>
        {isWeb && isMuted && !videoFailed && (
          <View style={videoControlStyles.mutedIndicator}>
            <View style={videoControlStyles.mutedBadge}>
              <Feather name="volume-x" size={16} color="#fff" />
              <Text style={{ color: "#fff", fontSize: 11, fontFamily: "Inter_500Medium", marginLeft: 4 }}>Tap to unmute</Text>
            </View>
          </View>
        )}
        {feedbackIcon && (
          <View style={videoControlStyles.feedbackOverlay}>
            <View style={videoControlStyles.feedbackCircle}>
              <Feather name={feedbackIcon as "play" | "pause" | "fast-forward" | "rewind" | "volume-2"} size={36} color="#fff" />
            </View>
          </View>
        )}
        {showControls && (
          <View style={videoControlStyles.controlsRow}>
            <Pressable style={videoControlStyles.seekBtn} onPress={(e) => { e.stopPropagation(); seekBy(-10); }}>
              <MaterialCommunityIcons name="rewind-10" size={30} color="#fff" />
            </Pressable>
            <Pressable style={videoControlStyles.playPauseBtn} onPress={(e) => {
              e.stopPropagation();
              setIsPaused(p => {
                const next = !p;
                showFeedback(next ? "pause" : "play");
                return next;
              });
              scheduleHide();
            }}>
              <Feather name={isPaused ? "play" : "pause"} size={32} color="#fff" />
            </Pressable>
            <Pressable style={videoControlStyles.seekBtn} onPress={(e) => { e.stopPropagation(); seekBy(10); }}>
              <MaterialCommunityIcons name="fast-forward-10" size={30} color="#fff" />
            </Pressable>
          </View>
        )}
      </Pressable>
    </View>
  );
}

const videoControlStyles = StyleSheet.create({
  feedbackOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  feedbackCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  controlsRow: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 40,
    backgroundColor: "rgba(0,0,0,0.25)",
  },
  seekBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  playPauseBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  mutedIndicator: {
    position: "absolute",
    top: 16,
    right: 16,
    zIndex: 10,
  },
  mutedBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});

function ReelCard({ reel, reelHeight, onCommentPress, onDelete, isAdmin, isFocused, userHasInteracted, onUserInteract }: {
  reel: Reel;
  reelHeight: number;
  onCommentPress: (reel: Reel) => void;
  onDelete: (reel: Reel) => void;
  isAdmin: boolean;
  isFocused: boolean;
  userHasInteracted?: boolean;
  onUserInteract?: () => void;
}) {
  const { user } = useAuth();
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(reel.likesCount);
  const [likeLoading, setLikeLoading] = useState(false);

  const gradient = getAdminGradient(reel.uploadedBy);
  const collabs = reel.collaboratorsArr ?? [];

  const videoUrl = reel.videoPath || null;

  useEffect(() => {
    if (user) checkLikeStatus();
  }, [user?.id]);

  const checkLikeStatus = async () => {
    if (!user) return;
    try {
      const res = await fetch(`${API_BASE}/api/reels/${reel.id}/like-status?userId=${user.id}`);
      const data = await res.json();
      setLiked(data.liked);
    } catch {}
  };

  const handleLike = async () => {
    if (!user) { webSafeAlert("Login Required", "Please login to like reels"); return; }
    if (likeLoading) return;
    setLikeLoading(true);
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikesCount(prev => wasLiked ? prev - 1 : prev + 1);
    try {
      await fetch(`${API_BASE}/api/reels/${reel.id}/like`, {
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

  const openInApp = async () => {
    try {
      await WebBrowser.openBrowserAsync(reel.instagramUrl, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
        toolbarColor: Colors.dark.background,
      });
    } catch {
      webSafeAlert("Error", "Could not open the reel link");
    }
  };

  return (
    <View style={[styles.reelCard, { height: reelHeight }]}>
      {videoUrl ? (
        <InAppVideoPlayer videoUrl={videoUrl} reelHeight={reelHeight} isFocused={isFocused} userHasInteracted={userHasInteracted} onUserInteract={onUserInteract} />
      ) : (
        <>
          <LinearGradient
            colors={[Colors.dark.gradientStart, gradient[0] + "25", gradient[1] + "18", Colors.dark.gradientStart]}
            locations={[0, 0.3, 0.7, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.bgCircles} pointerEvents="none">
            {[0, 1, 2, 3].map(i => (
              <View key={i} style={[styles.bgCircle, {
                width: 120 + i * 60,
                height: 120 + i * 60,
                borderRadius: 60 + i * 30,
                borderColor: gradient[0] + "20",
                top: reelHeight * 0.25 + i * 30,
                left: -30 + i * 15,
              }]} />
            ))}
          </View>
          <Pressable style={styles.reelCenter} onPress={openInApp}>
            <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.instagramIcon}>
              <LinearGradient colors={gradient} style={styles.instagramIconBg}>
                <Ionicons name="logo-instagram" size={52} color="#fff" />
              </LinearGradient>
              <View style={[styles.glowRing, { borderColor: gradient[0] + "40" }]} />
              <View style={styles.playHint}>
                <Feather name="play-circle" size={18} color={Colors.dark.text} />
                <Text style={styles.playHintText}>Tap to Watch on Instagram</Text>
              </View>
            </Animated.View>
          </Pressable>
        </>
      )}

      {isAdmin && (
        <Pressable
          style={styles.deleteReelBtn}
          onPress={() => onDelete(reel)}
        >
          <View style={styles.deleteReelBtnInner}>
            <Feather name="trash-2" size={16} color={Colors.dark.error} />
          </View>
        </Pressable>
      )}

      <LinearGradient
        colors={["transparent", Colors.dark.gradientStart + "CC", Colors.dark.gradientStart]}
        style={styles.bottomOverlay}
      >
        <View style={styles.reelContent}>
          <View style={styles.reelLeft}>
            <View style={styles.uploaderRow2}>
              {reel.uploaderProfilePhoto ? (
                <ProfileImage uri={reel.uploaderProfilePhoto} size={36} />
              ) : (
                <LinearGradient colors={gradient} style={styles.uploaderAvatar}>
                  <Text style={styles.uploaderAvatarText}>{reel.uploadedByName[0].toUpperCase()}</Text>
                </LinearGradient>
              )}
              {collabs.map((c, i) => {
                const cGrad = getAdminGradient(c.username);
                return c.profilePhoto ? (
                  <ProfileImage key={c.username} uri={c.profilePhoto} size={36} style={{ marginLeft: i === 0 ? -12 : -10, borderWidth: 2, borderColor: Colors.dark.background }} />
                ) : (
                  <LinearGradient key={c.username} colors={cGrad} style={[styles.uploaderAvatar, { marginLeft: i === 0 ? -12 : -10, borderWidth: 2, borderColor: Colors.dark.background }]}>
                    <Text style={styles.uploaderAvatarText}>{c.name[0].toUpperCase()}</Text>
                  </LinearGradient>
                );
              })}
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={styles.uploaderName} numberOfLines={1}>
                    {reel.uploadedByName.split(" ")[0]}
                    {collabs.length === 1 ? ` & ${collabs[0].name.split(" ")[0]}` : collabs.length > 1 ? ` +${collabs.length}` : ""}
                  </Text>
                  <View style={styles.verifiedBadge}>
                    <Feather name="check-circle" size={13} color={Colors.dark.neonCyan} />
                  </View>
                </View>
                <Text style={styles.uploaderUsername} numberOfLines={1}>@{reel.uploadedBy}{collabs.length > 0 ? ` · ${collabs.map(c => "@" + c.username).join(" ")}` : ""} · {timeAgo(reel.createdAt)}</Text>
              </View>
            </View>

            {reel.caption ? <Text style={styles.reelCaption} numberOfLines={3}>{reel.caption}</Text> : null}

            <Pressable style={styles.openInstagramBtn} onPress={openInApp}>
              <LinearGradient
                colors={["#833ab4", "#fd1d1d", "#fcb045"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.openInstagramGrad}
              >
                <Ionicons name="logo-instagram" size={14} color="#fff" />
                <Text style={styles.openInstagramText}>Watch In-App</Text>
                <Feather name="play" size={13} color="#fff" />
              </LinearGradient>
            </Pressable>
          </View>

          <View style={styles.reelActions}>
            <Pressable style={styles.actionBtn} onPress={handleLike}>
              <Ionicons name={liked ? "heart" : "heart-outline"} size={28} color={liked ? Colors.dark.neonPink : Colors.dark.text} />
              <Text style={[styles.actionCount, liked && { color: Colors.dark.neonPink }]}>{formatCount(likesCount)}</Text>
            </Pressable>

            <Pressable style={styles.actionBtn} onPress={() => onCommentPress(reel)}>
              <Ionicons name="chatbubble-outline" size={26} color={Colors.dark.text} />
              <Text style={styles.actionCount}>{formatCount(reel.commentsCount)}</Text>
            </Pressable>

            <Pressable style={styles.actionBtn} onPress={openInApp}>
              <Feather name="play-circle" size={26} color={Colors.dark.text} />
              <Text style={styles.actionCount}>Watch</Text>
            </Pressable>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

function EmptyReels({ isAdmin, onUpload }: { isAdmin: boolean; onUpload: () => void }) {
  return (
    <View style={styles.emptyContainer}>
      <LinearGradient colors={[Colors.dark.neonPurple + "20", Colors.dark.neonCyan + "10"]} style={styles.emptyGradient} />
      <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.emptyContent}>
        <LinearGradient colors={[Colors.dark.neonPurple, Colors.dark.neonPink]} style={styles.emptyIcon}>
          <Ionicons name="logo-instagram" size={40} color="#fff" />
        </LinearGradient>
        <Text style={styles.emptyTitle}>No Reels Yet</Text>
        <Text style={styles.emptySubtitle}>
          {isAdmin ? "Be the first to share a reel with the community!" : "The KS Team hasn't uploaded any reels yet. Check back soon!"}
        </Text>
        {isAdmin && (
          <Pressable style={styles.emptyUploadBtn} onPress={onUpload}>
            <LinearGradient colors={[Colors.dark.neonPurple, Colors.dark.neonPink]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.emptyUploadGrad}>
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.emptyUploadText}>Upload First Reel</Text>
            </LinearGradient>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

export default function ReelsScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const pathname = usePathname();
  const isFocused = pathname === "/reels";
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [selectedReel, setSelectedReel] = useState<Reel | null>(null);
  const [showComments, setShowComments] = useState(false);

  const { height: winHeight } = useWindowDimensions();
  const isAdmin = user?.role === "admin";
  const topPad = Platform.OS === "web" ? 0 : insets.top;
  const bottomPad = Platform.OS === "web" ? 60 : insets.bottom + 84;
  const reelHeight = winHeight - topPad - bottomPad;
  const [activeReelIndex, setActiveReelIndex] = useState(0);
  const activeReelIndexRef = useRef(0);
  const [userHasInteracted, setUserHasInteracted] = useState(false);
  const handleUserInteract = useCallback(() => setUserHasInteracted(true), []);

  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 80 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems?.length > 0) {
      const idx = viewableItems[0].index ?? 0;
      activeReelIndexRef.current = idx;
      setActiveReelIndex(idx);
    }
  }).current;

  const getItemLayout = useCallback((_: any, index: number) => ({
    length: reelHeight,
    offset: topPad + reelHeight * index,
    index,
  }), [reelHeight, topPad]);

  useEffect(() => {
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!isFocused) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
  }, [isFocused]);

  const fetchReels = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/reels`);
      const data = await res.json();
      setReels(Array.isArray(data) ? data : []);
    } catch {
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { fetchReels(); }, []);

  const onRefresh = () => { setRefreshing(true); fetchReels(); };

  const handleDelete = (reel: Reel) => {
    webSafeConfirm("Delete Reel", "Are you sure you want to delete this reel?", async () => {
      try {
        await fetch(`${API_BASE}/api/reels/${reel.id}`, { method: "DELETE" });
        setReels(prev => prev.filter(r => r.id !== reel.id));
      } catch {
        webSafeAlert("Error", "Failed to delete reel");
      }
    });
  };

  if (loading) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={Colors.dark.neonCyan} />
        <Text style={styles.loadingText}>Loading Reels...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {reels.length === 0 ? (
        <EmptyReels isAdmin={isAdmin} onUpload={() => setShowUpload(true)} />
      ) : (
        <FlatList
          data={reels}
          keyExtractor={item => String(item.id)}
          showsVerticalScrollIndicator={false}
          pagingEnabled
          snapToInterval={reelHeight}
          snapToAlignment="start"
          decelerationRate="fast"
          windowSize={3}
          maxToRenderPerBatch={2}
          removeClippedSubviews={Platform.OS !== "web"}
          getItemLayout={getItemLayout}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.dark.neonCyan} />}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onScroll={(e) => {
            const offsetY = e.nativeEvent.contentOffset.y - topPad;
            const idx = Math.max(0, Math.round(offsetY / reelHeight));
            if (idx < reels.length && idx !== activeReelIndexRef.current) {
              activeReelIndexRef.current = idx;
              setActiveReelIndex(idx);
            }
          }}
          scrollEventThrottle={16}
          renderItem={({ item, index }) => (
            <ReelCard
              reel={item}
              reelHeight={reelHeight}
              onCommentPress={r => { setSelectedReel(r); setShowComments(true); }}
              onDelete={handleDelete}
              isAdmin={isAdmin}
              isFocused={isFocused && index === activeReelIndex}
              userHasInteracted={userHasInteracted}
              onUserInteract={handleUserInteract}
            />
          )}
          ListHeaderComponent={<View style={{ height: topPad }} />}
          ListFooterComponent={<View style={{ height: bottomPad }} />}
        />
      )}

      <View style={[styles.header, { top: Platform.OS === "web" ? 12 : topPad }]} pointerEvents="none">
        <Text style={styles.headerTitle}>Reels</Text>
        <Text style={styles.headerSubtitle}>From KS Team</Text>
      </View>

      {isAdmin && (
        <Pressable style={[styles.fab, { bottom: bottomPad + 20 }]} onPress={() => setShowUpload(true)}>
          <LinearGradient colors={[Colors.dark.neonPurple, Colors.dark.neonPink]} style={styles.fabGrad}>
            <Ionicons name="add" size={26} color="#fff" />
          </LinearGradient>
        </Pressable>
      )}

      <UploadReelModal
        visible={showUpload}
        onClose={() => setShowUpload(false)}
        onUploaded={fetchReels}
        currentUsername={user?.username ?? ""}
      />

      <CommentsModal
        visible={showComments}
        reel={selectedReel}
        onClose={() => { setShowComments(false); fetchReels(); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  loadingText: { marginTop: 16, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", fontSize: 14 },

  reelCard: { width: SCREEN_WIDTH, overflow: "hidden" },
  bgCircles: { position: "absolute", inset: 0 },
  bgCircle: { position: "absolute", borderWidth: 1 },

  reelCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 120,
  },
  instagramIcon: { alignItems: "center", gap: 12 },
  instagramIconBg: {
    width: 120,
    height: 120,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#833ab4",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 30,
    elevation: 20,
  },
  glowRing: {
    position: "absolute",
    width: 144,
    height: 144,
    borderRadius: 44,
    borderWidth: 1,
  },
  playHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
  playHintText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.text,
  },

  deleteReelBtn: {
    position: "absolute",
    top: 56,
    right: 16,
  },
  deleteReelBtnInner: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "rgba(255,60,60,0.15)",
    borderWidth: 1,
    borderColor: "rgba(255,60,60,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },

  bottomOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 80,
    paddingBottom: 16,
    paddingHorizontal: 16,
  },
  reelContent: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  reelLeft: { flex: 1, gap: 10 },

  uploaderRow2: { flexDirection: "row", alignItems: "center", gap: 10 },
  uploaderAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  uploaderAvatarImg: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  uploaderAvatarText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
  uploaderName: { fontSize: 15, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  uploaderUsername: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", marginTop: 1 },
  verifiedBadge: {},
  reelCaption: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", lineHeight: 18 },

  openInstagramBtn: { alignSelf: "flex-start", borderRadius: 20, overflow: "hidden" },
  openInstagramGrad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  openInstagramText: { fontSize: 12, fontFamily: "Inter_700Bold", color: "#fff" },

  reelActions: { gap: 20, alignItems: "center" },
  actionBtn: { alignItems: "center", gap: 4 },
  actionCount: { fontSize: 12, color: Colors.dark.text, fontFamily: "Inter_600SemiBold" },

  header: { position: "absolute", left: 20 },
  headerTitle: { fontSize: 28, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  headerSubtitle: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 2 },

  fab: { position: "absolute", right: 20 },
  fabGrad: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },

  emptyContainer: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyGradient: { position: "absolute", inset: 0 },
  emptyContent: { alignItems: "center", paddingHorizontal: 40, gap: 16 },
  emptyIcon: { width: 80, height: 80, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: Colors.dark.text, textAlign: "center" },
  emptySubtitle: { fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 22 },
  emptyUploadBtn: { borderRadius: 16, overflow: "hidden", marginTop: 8 },
  emptyUploadGrad: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12, paddingHorizontal: 24 },
  emptyUploadText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },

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
  commentUsername: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  commentTime: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  commentText: { fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", lineHeight: 20, marginTop: 2 },
  commentActions: { flexDirection: "column", gap: 10, alignItems: "center", justifyContent: "center", paddingLeft: 4 },
  commentLikeBtn: { alignItems: "center", gap: 2 },
  commentLikeCount: { fontSize: 10, fontFamily: "Inter_500Medium", color: Colors.dark.textMuted },
  authorBadge: {
    paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 6,
  },
  authorBadgeText: { fontSize: 9, fontFamily: "Inter_700Bold", color: "#fff", letterSpacing: 0.5 },
  pinnedLabel: {
    flexDirection: "row", alignItems: "center", gap: 2,
  },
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

  uploadSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden", paddingHorizontal: 20, paddingBottom: 36 },
  uploadIconBg: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  uploadLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: Colors.dark.textSecondary, marginBottom: 8 },
  uploadInputWrapper: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12, borderWidth: 1, borderColor: Colors.dark.border,
    height: 48,
  },
  uploadInput: {
    flex: 1, paddingHorizontal: 12, paddingVertical: 12,
    color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 14,
  },
  captionInput: {
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12, borderWidth: 1, borderColor: Colors.dark.border,
    paddingHorizontal: 14, paddingVertical: 12,
    color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 14,
    height: 80, textAlignVertical: "top",
  },
  collaboratorRow: { flexDirection: "row", gap: 8, flexWrap: "wrap", marginBottom: 4 },
  collaboratorBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingVertical: 8, paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: Colors.dark.surfaceElevated,
    borderWidth: 1, borderColor: Colors.dark.border,
  },
  collaboratorBtnActive: { borderColor: Colors.dark.neonCyan, backgroundColor: Colors.dark.neonCyan + "10" },
  collaboratorBtnText: { fontSize: 13, color: Colors.dark.textMuted, fontFamily: "Inter_500Medium" },
  collaboratorAvatarSmall: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  uploaderRow: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: Colors.dark.neonPurple + "10",
    borderRadius: 8, padding: 8, marginBottom: 4,
  },
  uploaderText: { fontSize: 12, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular" },
  uploadBtn: { borderRadius: 14, overflow: "hidden", marginTop: 16 },
  uploadBtnGrad: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14 },
  uploadBtnText: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#fff" },
  videoPickerBtn: {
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
    marginTop: 6,
  },
  videoPickerText: { fontSize: 13, fontFamily: "Inter_400Regular", color: Colors.dark.neonCyan, flex: 1 },
  uploadProgressText: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", marginTop: 6, textAlign: "center" },
});
