import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  Modal,
  TextInput,
  Alert,
  ScrollView,
  ActivityIndicator,
  Platform,
  RefreshControl,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { VideoView, useVideoPlayer } from "expo-video";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as ScreenOrientation from "expo-screen-orientation";

import Colors from "@/constants/colors";
import { useAuth } from "@/context/auth";
import { webSafeAlert, webSafeConfirm } from "@/utils/alert";

import { API_BASE } from "@/utils/apiBase";
import { resolveStorageUrl, resolveStorageUrlSync } from "@/utils/resolveStorageUrl";

interface AppVideo {
  id: number;
  title: string;
  description: string;
  videoPath: string;
  uploadedBy: string;
  uploadedByName: string;
  likesCount: number;
  createdAt: string;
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

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function VideoPlayerModal({ video, onClose, onLikesUpdate }: { video: AppVideo; onClose: () => void; onLikesUpdate?: (id: number, count: number) => void }) {
  const { width: winW, height: winH } = useWindowDimensions();
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(video.likesCount || 0);
  const [speed, setSpeed] = useState(1);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webVideoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<View | null>(null);

  useEffect(() => {
    if (!video.videoPath) { setResolvedUrl(null); return; }
    let cancelled = false;
    setResolvedUrl(resolveStorageUrlSync(video.videoPath));
    resolveStorageUrl(video.videoPath).then(url => { if (!cancelled && url) setResolvedUrl(url); });
    return () => { cancelled = true; };
  }, [video.videoPath, retryKey]);

  useEffect(() => {
    return () => {
      if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
      if (Platform.OS !== "web") {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
    };
  }, []);

  const isWeb = Platform.OS === "web";
  const player = useVideoPlayer(isWeb ? "" : (resolvedUrl ?? ""), p => {
    p.loop = false;
  });

  useEffect(() => {
    if (resolvedUrl) {
      setVideoError(false);
      if (isWeb) {
        if (webVideoRef.current) {
          webVideoRef.current.src = resolvedUrl;
          webVideoRef.current.onerror = () => setVideoError(true);
          webVideoRef.current.play().catch(() => {});
        }
      } else {
        player.play();
      }
    }
  }, [resolvedUrl]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (!isSeeking) {
        if (isWeb && webVideoRef.current) {
          setCurrentTime(webVideoRef.current.currentTime || 0);
          setDuration(webVideoRef.current.duration || 0);
          setIsPlaying(!webVideoRef.current.paused);
        } else if (player) {
          try {
            setCurrentTime(player.currentTime || 0);
            setDuration(player.duration || 0);
            setIsPlaying(player.playing);
          } catch {}
        }
      }
    }, 250);
    return () => clearInterval(interval);
  }, [player, isSeeking]);

  const resetControlsTimer = useCallback(() => {
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    setShowControls(true);
    controlsTimerRef.current = setTimeout(() => {
      setShowControls(false);
    }, 3000);
  }, []);

  useEffect(() => {
    if (resolvedUrl) resetControlsTimer();
  }, [resolvedUrl]);

  const handleClose = async () => {
    if (Platform.OS !== "web") {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
    if (isFullscreen) {
      try {
        const doc = document as any;
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      } catch {}
    }
    onClose();
  };

  const toggleFullscreen = async () => {
    if (Platform.OS === "web") {
      try {
        const doc = document as any;
        if (doc.fullscreenElement || doc.webkitFullscreenElement) {
          if (doc.exitFullscreen) await doc.exitFullscreen();
          else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
          setIsFullscreen(false);
        } else {
          const containerEl = (containerRef.current as any) instanceof HTMLElement ? containerRef.current as any : null;
          const domEl = containerEl || webVideoRef.current;
          if (domEl) {
            if (domEl.requestFullscreen) await domEl.requestFullscreen();
            else if (domEl.webkitRequestFullscreen) domEl.webkitRequestFullscreen();
            setIsFullscreen(true);
          }
        }
      } catch {}
    }
  };

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const handler = () => {
      const doc = document as any;
      setIsFullscreen(!!(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", handler);
    document.addEventListener("webkitfullscreenchange", handler);
    return () => {
      document.removeEventListener("fullscreenchange", handler);
      document.removeEventListener("webkitfullscreenchange", handler);
    };
  }, []);

  const togglePlay = () => {
    if (isWeb && webVideoRef.current) {
      if (!webVideoRef.current.paused) {
        webVideoRef.current.pause();
        setIsPlaying(false);
        setShowControls(true);
      } else {
        webVideoRef.current.play().catch(() => {});
        setIsPlaying(true);
        resetControlsTimer();
      }
    } else {
      if (player.playing) {
        player.pause();
        setIsPlaying(false);
        setShowControls(true);
      } else {
        player.play();
        setIsPlaying(true);
        resetControlsTimer();
      }
    }
  };

  const handleLike = async () => {
    const wasLiked = liked;
    setLiked(!wasLiked);
    setLikesCount(prev => wasLiked ? Math.max(0, prev - 1) : prev + 1);
    try {
      const endpoint = wasLiked ? "unlike" : "like";
      const res = await fetch(`${API_BASE}/api/videos/${video.id}/${endpoint}`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
        setLikesCount(data.likesCount);
        onLikesUpdate?.(video.id, data.likesCount);
      } else {
        setLiked(wasLiked);
        setLikesCount(prev => wasLiked ? prev + 1 : Math.max(0, prev - 1));
      }
    } catch {
      setLiked(wasLiked);
      setLikesCount(prev => wasLiked ? prev + 1 : Math.max(0, prev - 1));
    }
  };

  const changeSpeed = (newSpeed: number) => {
    setSpeed(newSpeed);
    setShowSpeedMenu(false);
    try {
      if (isWeb && webVideoRef.current) {
        webVideoRef.current.playbackRate = newSpeed;
      } else {
        player.playbackRate = newSpeed;
      }
    } catch {}
  };

  const seekTo = (pct: number) => {
    if (duration > 0) {
      const time = pct * duration;
      if (isWeb && webVideoRef.current) {
        webVideoRef.current.currentTime = time;
      } else {
        player.currentTime = time;
      }
      setCurrentTime(time);
    }
  };

  const handleSeekStart = () => setIsSeeking(true);
  const handleSeekEnd = (pct: number) => {
    seekTo(pct);
    setIsSeeking(false);
  };

  const skipForward = () => {
    if (duration > 0) {
      const newTime = Math.min(currentTime + 10, duration);
      if (isWeb && webVideoRef.current) {
        webVideoRef.current.currentTime = newTime;
      } else {
        player.currentTime = newTime;
      }
      setCurrentTime(newTime);
    }
  };

  const skipBackward = () => {
    const newTime = Math.max(currentTime - 10, 0);
    if (isWeb && webVideoRef.current) {
      webVideoRef.current.currentTime = newTime;
    } else {
      player.currentTime = newTime;
    }
    setCurrentTime(newTime);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const progress = duration > 0 ? currentTime / duration : 0;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={handleClose}>
      <View
        ref={containerRef as any}
        style={playerStyles.fullscreenOverlay}
      >
        <View style={playerStyles.header}>
          <Text style={playerStyles.title} numberOfLines={1}>{video.title}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {Platform.OS === "web" && (
              <Pressable onPress={toggleFullscreen} style={playerStyles.controlBtn}>
                <MaterialCommunityIcons
                  name={isFullscreen ? "fullscreen-exit" : "fullscreen"}
                  size={20}
                  color={isFullscreen ? Colors.dark.neonCyan : Colors.dark.text}
                />
              </Pressable>
            )}
            <Pressable onPress={handleClose} style={playerStyles.controlBtn}>
              <Feather name="x" size={20} color={Colors.dark.text} />
            </Pressable>
          </View>
        </View>

        <Pressable onPress={() => { togglePlay(); resetControlsTimer(); }} style={{ flex: 1, position: "relative" }}>
          {videoError ? (
            <View style={[playerStyles.video, { flex: 1, alignItems: "center", justifyContent: "center" }]}>
              <MaterialCommunityIcons name="video-off-outline" size={48} color={Colors.dark.textMuted} />
              <Text style={{ color: Colors.dark.textSecondary, marginTop: 8, fontSize: 14 }}>Failed to load video</Text>
              <Pressable
                onPress={() => { setVideoError(false); setResolvedUrl(null); setRetryKey(k => k + 1); }}
                style={{ marginTop: 12, paddingHorizontal: 20, paddingVertical: 8, borderRadius: 20, backgroundColor: Colors.dark.neonCyan + "20", borderWidth: 1, borderColor: Colors.dark.neonCyan }}
              >
                <Text style={{ color: Colors.dark.neonCyan, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>Retry</Text>
              </Pressable>
            </View>
          ) : !resolvedUrl ? (
            <View style={[playerStyles.video, { flex: 1, alignItems: "center", justifyContent: "center" }]}>
              <ActivityIndicator size="large" color={Colors.dark.neonCyan} />
              <Text style={{ color: Colors.dark.textSecondary, marginTop: 8 }}>Loading video...</Text>
            </View>
          ) : Platform.OS === "web" ? (
            <video
              ref={webVideoRef}
              src={resolvedUrl}
              style={{
                width: "100%",
                height: "100%",
                backgroundColor: "#000",
                objectFit: "contain",
                pointerEvents: "none",
              } as any}
              autoPlay
              playsInline
              preload="auto"
            />
          ) : (
            <VideoView
              player={player}
              style={[playerStyles.video, { flex: 1 }]}
              allowsFullscreen={false}
              contentFit="contain"
              nativeControls={false}
            />
          )}

          {showControls && resolvedUrl && (
            <View style={playerStyles.controlsOverlay}>
              <View style={playerStyles.playbackControls}>
                <Pressable onPress={skipBackward} style={playerStyles.skipBtn}>
                  <MaterialCommunityIcons name="rewind-10" size={28} color="#fff" />
                </Pressable>
                <Pressable onPress={togglePlay} style={playerStyles.playPauseBtn}>
                  <Ionicons name={isPlaying ? "pause" : "play"} size={36} color="#000" />
                  </Pressable>
                  <Pressable onPress={skipForward} style={playerStyles.skipBtn}>
                    <MaterialCommunityIcons name="fast-forward-10" size={28} color="#fff" />
                  </Pressable>
                </View>
              </View>
            )}
          </Pressable>

          {showControls && resolvedUrl && (
            <View style={playerStyles.progressContainer}>
              <Text style={playerStyles.timeText}>{formatTime(currentTime)}</Text>
              <Pressable
                style={playerStyles.progressBarOuter}
                onPressIn={() => handleSeekStart()}
                onPress={(e) => {
                  const { locationX } = e.nativeEvent;
                  const barWidth = winW - 128;
                  const pct = Math.max(0, Math.min(1, locationX / barWidth));
                  handleSeekEnd(pct);
                }}
              >
                <View style={playerStyles.progressBarBg}>
                  <LinearGradient
                    colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[playerStyles.progressBarFill, { width: `${progress * 100}%` as any }]}
                  />
                  <View style={[playerStyles.progressDot, { left: `${progress * 100}%` as any }]} />
                </View>
              </Pressable>
              <Text style={playerStyles.timeText}>{formatTime(duration)}</Text>
            </View>
          )}

          {showControls && resolvedUrl && (
            <View style={playerStyles.actionsRow}>
              <Pressable onPress={handleLike} style={playerStyles.actionBtn}>
                <Ionicons name={liked ? "heart" : "heart-outline"} size={22} color={liked ? "#FF3B5C" : Colors.dark.text} />
                <Text style={[playerStyles.actionText, liked && { color: "#FF3B5C" }]}>{likesCount}</Text>
              </Pressable>

              <Pressable onPress={() => setShowSpeedMenu(!showSpeedMenu)} style={playerStyles.actionBtn}>
                <MaterialCommunityIcons name="play-speed" size={22} color={speed !== 1 ? Colors.dark.neonCyan : Colors.dark.text} />
                <Text style={[playerStyles.actionText, speed !== 1 && { color: Colors.dark.neonCyan }]}>{speed}x</Text>
              </Pressable>

              {Platform.OS === "web" && (
                <Pressable onPress={toggleFullscreen} style={playerStyles.actionBtn}>
                  <MaterialCommunityIcons name={isFullscreen ? "fullscreen-exit" : "fullscreen"} size={22} color={isFullscreen ? Colors.dark.neonCyan : Colors.dark.text} />
                  <Text style={[playerStyles.actionText, isFullscreen && { color: Colors.dark.neonCyan }]}>
                    {isFullscreen ? "Exit" : "Fill"}
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {showSpeedMenu && (
            <View style={playerStyles.speedMenu}>
              {SPEED_OPTIONS.map(s => (
                <Pressable
                  key={s}
                  onPress={() => changeSpeed(s)}
                  style={[playerStyles.speedOption, speed === s && playerStyles.speedOptionActive]}
                >
                  <Text style={[playerStyles.speedOptionText, speed === s && { color: Colors.dark.neonCyan }]}>{s}x</Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={playerStyles.infoSection}>
            {video.description ? (
              <Text style={playerStyles.desc}>{video.description}</Text>
            ) : null}
            <View style={playerStyles.metaRow}>
              <View style={playerStyles.authorChip}>
                <Feather name="user" size={12} color={Colors.dark.neonCyan} />
                <Text style={playerStyles.authorText}>{video.uploadedByName}</Text>
              </View>
              <Text style={playerStyles.metaTime}>{timeAgo(video.createdAt)}</Text>
            </View>
          </View>
      </View>
    </Modal>
  );
}

const playerStyles = StyleSheet.create({
  fullscreenOverlay: {
    flex: 1,
    backgroundColor: "#000",
    ...(Platform.OS === "web" ? {
      position: "fixed" as any,
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 99999,
    } : {}),
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.border,
  },
  title: { flex: 1, fontSize: 16, fontFamily: "Inter_600SemiBold", color: Colors.dark.text, marginRight: 8 },
  controlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.dark.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
  },
  video: { width: "100%", backgroundColor: "#000" },
  controlsOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "center",
    alignItems: "center",
  },
  playbackControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 32,
  },
  playPauseBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 4,
  },
  skipBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  progressContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  progressBarOuter: {
    flex: 1,
    height: 20,
    justifyContent: "center",
  },
  progressBarBg: {
    height: 4,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 2,
    overflow: "visible",
    position: "relative",
  },
  progressBarFill: {
    height: 4,
    borderRadius: 2,
  },
  progressDot: {
    position: "absolute",
    top: -5,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: Colors.dark.neonCyan,
    marginLeft: -7,
  },
  timeText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    color: Colors.dark.textMuted,
    minWidth: 36,
    textAlign: "center",
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.border,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.border,
  },
  actionBtn: { alignItems: "center", gap: 4 },
  actionText: { fontSize: 11, fontFamily: "Inter_500Medium", color: Colors.dark.textMuted },
  speedMenu: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: Colors.dark.surfaceElevated,
  },
  speedOption: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  speedOptionActive: {
    borderColor: Colors.dark.neonCyan,
    backgroundColor: Colors.dark.neonCyan + "15",
  },
  speedOptionText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  infoSection: {
    padding: 16,
    gap: 10,
  },
  desc: {
    fontSize: 13,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    lineHeight: 20,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  authorChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.dark.neonCyan + "15",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.dark.neonCyan + "30",
  },
  authorText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: Colors.dark.neonCyan },
  metaTime: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  meta: {
    fontSize: 12,
    color: Colors.dark.textMuted,
    fontFamily: "Inter_400Regular",
    padding: 16,
    paddingTop: 8,
  },
});

function UploadVideoModal({ visible, onClose, onUploaded }: {
  visible: boolean;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const { user } = useAuth();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pickedFile, setPickedFile] = useState<{ uri: string; name: string; mimeType: string; size: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const pickVideo = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["video/*"],
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        setPickedFile({
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType ?? "video/mp4",
          size: asset.size ?? 0,
        });
      }
    } catch {
      webSafeAlert("Error", "Failed to pick video");
    }
  };

  const handleUpload = async () => {
    if (!title.trim()) { webSafeAlert("Error", "Please enter a title"); return; }
    if (!pickedFile) { webSafeAlert("Error", "Please pick a video file"); return; }
    if (!user) return;
    setUploading(true);
    setUploadProgress(0);
    try {
      const urlRes = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: pickedFile.name,
          size: pickedFile.size,
          contentType: pickedFile.mimeType,
        }),
      });
      if (!urlRes.ok) throw new Error("Failed to get upload URL");
      const { uploadURL, objectPath } = await urlRes.json();

      setUploadProgress(20);
      if (Platform.OS === "web") {
        const response = await fetch(pickedFile.uri);
        const blob = await response.blob();
        const putRes = await fetch(uploadURL, {
          method: "PUT",
          headers: { "Content-Type": pickedFile.mimeType || "video/mp4" },
          body: blob,
        });
        if (!putRes.ok) throw new Error("Upload failed");
      } else {
        const uploadResult = await FileSystem.uploadAsync(uploadURL, pickedFile.uri, {
          httpMethod: "PUT",
          headers: { "Content-Type": pickedFile.mimeType || "video/mp4" },
        });
        if (uploadResult.status >= 400) throw new Error("Upload failed");
      }
      setUploadProgress(80);

      const videoRes = await fetch(`${API_BASE}/api/videos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          videoPath: objectPath,
          uploadedBy: user.username,
          uploadedByName: user.name,
        }),
      });
      if (!videoRes.ok) throw new Error("Failed to save video");
      setUploadProgress(100);
      setTitle(""); setDescription(""); setPickedFile(null);
      onClose(); onUploaded();
      webSafeAlert("Success", "Video uploaded successfully!");
    } catch (err: any) {
      webSafeAlert("Upload Failed", err.message ?? "Something went wrong. Try again.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={uploadStyles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View entering={FadeInDown.springify()} style={uploadStyles.sheet}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} borderRadius={24} />
          <View style={uploadStyles.handle} />
          <View style={uploadStyles.header}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <LinearGradient colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]} style={uploadStyles.headerIcon}>
                <MaterialCommunityIcons name="video-plus" size={18} color="#000" />
              </LinearGradient>
              <Text style={uploadStyles.headerTitle}>Upload Video</Text>
            </View>
            <Pressable onPress={onClose}>
              <Feather name="x" size={22} color={Colors.dark.textSecondary} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 500 }}>
            <Text style={uploadStyles.fieldLabel}>Title *</Text>
            <TextInput
              style={uploadStyles.input}
              placeholder="Video title"
              placeholderTextColor={Colors.dark.textMuted}
              value={title}
              onChangeText={setTitle}
              maxLength={80}
            />

            <Text style={uploadStyles.fieldLabel}>Description</Text>
            <TextInput
              style={[uploadStyles.input, uploadStyles.textArea]}
              placeholder="Add a description..."
              placeholderTextColor={Colors.dark.textMuted}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={3}
              maxLength={300}
            />

            <Text style={uploadStyles.fieldLabel}>Video File *</Text>
            <Pressable style={uploadStyles.filePicker} onPress={pickVideo}>
              <LinearGradient
                colors={pickedFile ? [Colors.dark.neonGreen + "20", "transparent"] : [Colors.dark.surfaceElevated, Colors.dark.surface]}
                style={StyleSheet.absoluteFill}
                borderRadius={14}
              />
              {pickedFile ? (
                <>
                  <MaterialCommunityIcons name="check-circle" size={24} color={Colors.dark.neonGreen} />
                  <View style={{ flex: 1 }}>
                    <Text style={[uploadStyles.filePickerText, { color: Colors.dark.neonGreen }]} numberOfLines={1}>
                      {pickedFile.name}
                    </Text>
                    <Text style={uploadStyles.fileSize}>
                      {(pickedFile.size / 1024 / 1024).toFixed(1)} MB
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, color: Colors.dark.textMuted }}>Tap to change</Text>
                </>
              ) : (
                <>
                  <MaterialCommunityIcons name="video-plus-outline" size={24} color={Colors.dark.neonCyan} />
                  <Text style={uploadStyles.filePickerText}>Tap to select video file</Text>
                </>
              )}
            </Pressable>

            {uploading && uploadProgress > 0 && (
              <View style={uploadStyles.progressBar}>
                <View style={[uploadStyles.progressFill, { width: `${uploadProgress}%` as any }]} />
              </View>
            )}

            <Pressable
              style={[uploadStyles.uploadBtn, (uploading || !pickedFile || !title.trim()) && { opacity: 0.5 }]}
              onPress={handleUpload}
              disabled={uploading || !pickedFile || !title.trim()}
            >
              <LinearGradient
                colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={uploadStyles.uploadBtnGrad}
              >
                {uploading ? (
                  <ActivityIndicator color="#000" />
                ) : (
                  <>
                    <Ionicons name="cloud-upload-outline" size={18} color="#000" />
                    <Text style={uploadStyles.uploadBtnText}>Upload Video</Text>
                  </>
                )}
              </LinearGradient>
            </Pressable>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const uploadStyles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
    overflow: "hidden",
    minHeight: 480,
  },
  handle: {
    width: 40,
    height: 4,
    backgroundColor: Colors.dark.border,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 18, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  input: {
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.dark.text,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    marginBottom: 12,
  },
  textArea: { height: 80, textAlignVertical: "top", paddingTop: 12 },
  fieldLabel: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.textSecondary,
    marginBottom: 6,
    marginLeft: 2,
  },
  filePicker: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    padding: 16,
    marginBottom: 16,
    overflow: "hidden",
    minHeight: 60,
  },
  filePickerText: { flex: 1, fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_500Medium" },
  fileSize: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", marginTop: 2 },
  progressBar: {
    height: 4,
    backgroundColor: Colors.dark.border,
    borderRadius: 2,
    overflow: "hidden",
    marginBottom: 16,
  },
  progressFill: {
    height: "100%",
    backgroundColor: Colors.dark.neonCyan,
    borderRadius: 2,
  },
  uploadBtn: { borderRadius: 14, overflow: "hidden" },
  uploadBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
  },
  uploadBtnText: { fontSize: 16, fontFamily: "Inter_700Bold", color: "#000" },
});

function VideoCard({ video, onPlay, onDelete, isAdmin }: {
  video: AppVideo;
  onPlay: () => void;
  onDelete?: () => void;
  isAdmin: boolean;
}) {
  const ADMIN_COLORS: Record<string, string> = {
    himanshu: Colors.dark.neonCyan,
    ashish: Colors.dark.neonPurple,
    aarush: Colors.dark.neonPink,
  };
  const accentColor = ADMIN_COLORS[video.uploadedBy?.toLowerCase()] ?? Colors.dark.neonCyan;

  return (
    <Animated.View entering={FadeInDown.springify()} style={[videoCardStyles.card, { borderColor: accentColor + "20" }]}>
      <LinearGradient
        colors={[accentColor + "08", "transparent"]}
        style={StyleSheet.absoluteFill}
        borderRadius={20}
      />
      <Pressable style={videoCardStyles.playArea} onPress={onPlay}>
        <LinearGradient
          colors={[Colors.dark.surfaceElevated, Colors.dark.surface]}
          style={videoCardStyles.thumbnail}
          borderRadius={14}
        >
          <LinearGradient
            colors={[accentColor + "30", accentColor + "10"]}
            style={StyleSheet.absoluteFill}
            borderRadius={14}
          />
          <View style={videoCardStyles.playIconBg}>
            <LinearGradient
              colors={[accentColor, accentColor + "AA"]}
              style={videoCardStyles.playIconGrad}
            >
              <Ionicons name="play" size={28} color="#000" />
            </LinearGradient>
          </View>
          <View style={videoCardStyles.videoBadge}>
            <MaterialCommunityIcons name="video" size={10} color={accentColor} />
            <Text style={[videoCardStyles.videoBadgeText, { color: accentColor }]}>VIDEO</Text>
          </View>
        </LinearGradient>

        <View style={videoCardStyles.info}>
          <Text style={videoCardStyles.videoTitle} numberOfLines={2}>{video.title}</Text>
          {video.description ? (
            <Text style={videoCardStyles.videoDesc} numberOfLines={2}>{video.description}</Text>
          ) : null}
          <View style={videoCardStyles.meta}>
            <View style={[videoCardStyles.authorChip, { backgroundColor: accentColor + "20", borderColor: accentColor + "40" }]}>
              <Text style={[videoCardStyles.authorText, { color: accentColor }]}>{video.uploadedByName.split(" ")[0]}</Text>
            </View>
            <Text style={videoCardStyles.timeAgo}>{timeAgo(video.createdAt)}</Text>
          </View>
        </View>
      </Pressable>

      {isAdmin && onDelete && (
        <Pressable style={videoCardStyles.deleteBtn} onPress={onDelete}>
          <Feather name="trash-2" size={14} color={Colors.dark.error} />
        </Pressable>
      )}
    </Animated.View>
  );
}

const videoCardStyles = StyleSheet.create({
  card: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
    overflow: "hidden",
  },
  playArea: {
    flexDirection: "row",
    gap: 14,
    padding: 14,
  },
  thumbnail: {
    width: 110,
    height: 90,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    flexShrink: 0,
  },
  playIconBg: {
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  playIconGrad: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  videoBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  videoBadgeText: { fontSize: 8, fontFamily: "Inter_700Bold" },
  info: { flex: 1, justifyContent: "center", gap: 6 },
  videoTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  videoDesc: { fontSize: 12, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", lineHeight: 16 },
  meta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  authorChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  authorText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  timeAgo: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  deleteBtn: {
    position: "absolute",
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: Colors.dark.error + "15",
    alignItems: "center",
    justifyContent: "center",
  },
});

export default function VideosScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const queryClient = useQueryClient();
  const [showUpload, setShowUpload] = useState(false);
  const [playingVideo, setPlayingVideo] = useState<AppVideo | null>(null);

  const { data: videos, isLoading, refetch } = useQuery<AppVideo[]>({
    queryKey: ["videos"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/videos`);
      return res.json();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`${API_BASE}/api/videos/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["videos"] }),
  });

  const handleDelete = (video: AppVideo) => {
    webSafeConfirm("Delete Video", `Remove "${video.title}"?`, () => deleteMutation.mutate(video.id));
  };

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[Colors.dark.background, Colors.dark.gradientEnd, Colors.dark.background]}
        style={StyleSheet.absoluteFill}
      />

      <FlatList
        data={videos ?? []}
        keyExtractor={v => String(v.id)}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Platform.OS === "web" ? 16 : insets.top + 16,
            paddingBottom: Platform.OS === "web" ? 20 + 64 : insets.bottom + 100,
          },
        ]}
        ListHeaderComponent={() => (
          <Animated.View entering={FadeInDown.delay(50).springify()} style={styles.header}>
            <View>
              <View style={styles.headerBadge}>
                <MaterialCommunityIcons name="video-wireless" size={14} color={Colors.dark.neonPurple} />
                <Text style={styles.headerBadgeText}>KS Team</Text>
              </View>
              <Text style={styles.headerTitle}>Videos</Text>
              <Text style={styles.headerSub}>
                {videos?.length ? `${videos.length} video${videos.length !== 1 ? "s" : ""} available` : "No videos yet"}
              </Text>
            </View>
            {isAdmin && (
              <Pressable onPress={() => setShowUpload(true)} style={styles.uploadBtn}>
                <LinearGradient
                  colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.uploadBtnGrad}
                >
                  <Feather name="plus" size={16} color="#000" />
                  <Text style={styles.uploadBtnText}>Upload</Text>
                </LinearGradient>
              </Pressable>
            )}
          </Animated.View>
        )}
        renderItem={({ item }) => (
          <VideoCard
            video={item}
            onPlay={() => setPlayingVideo(item)}
            onDelete={isAdmin ? () => handleDelete(item) : undefined}
            isAdmin={isAdmin}
          />
        )}
        ListEmptyComponent={!isLoading ? (
          <View style={styles.empty}>
            <LinearGradient
              colors={[Colors.dark.neonPurple + "20", Colors.dark.neonCyan + "10"]}
              style={styles.emptyIcon}
            >
              <MaterialCommunityIcons name="video-off-outline" size={40} color={Colors.dark.textMuted} />
            </LinearGradient>
            <Text style={styles.emptyTitle}>No Videos Yet</Text>
            <Text style={styles.emptyText}>
              {isAdmin
                ? "Upload your first video using the button above."
                : "Videos uploaded by the team will appear here."}
            </Text>
          </View>
        ) : null}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={refetch} tintColor={Colors.dark.neonCyan} />}
        showsVerticalScrollIndicator={false}
      />

      {playingVideo && (
        <VideoPlayerModal
          video={playingVideo}
          onClose={() => setPlayingVideo(null)}
          onLikesUpdate={(id, count) => {
            queryClient.setQueryData<AppVideo[]>(["videos"], prev =>
              prev?.map(v => v.id === id ? { ...v, likesCount: count } : v)
            );
          }}
        />
      )}

      {isAdmin && (
        <UploadVideoModal
          visible={showUpload}
          onClose={() => setShowUpload(false)}
          onUploaded={() => queryClient.invalidateQueries({ queryKey: ["videos"] })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  content: { paddingHorizontal: 20 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 24,
  },
  headerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: Colors.dark.neonPurple + "20",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 20,
    alignSelf: "flex-start",
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.dark.neonPurple + "40",
  },
  headerBadgeText: { fontSize: 11, color: Colors.dark.neonPurple, fontFamily: "Inter_600SemiBold" },
  headerTitle: { fontSize: 28, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  headerSub: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 4 },
  uploadBtn: { borderRadius: 12, overflow: "hidden" },
  uploadBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  uploadBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#000" },
  empty: { alignItems: "center", gap: 12, paddingVertical: 60 },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  emptyText: {
    fontSize: 13,
    color: Colors.dark.textMuted,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    maxWidth: 260,
    lineHeight: 20,
  },
});
