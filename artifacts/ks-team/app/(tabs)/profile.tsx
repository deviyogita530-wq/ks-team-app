import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Platform,
  Switch,
  Modal,
} from "react-native";
import { webSafeAlert } from "@/utils/alert";
import { requestNotificationPermission, getNotificationPermission } from "@/utils/notifications";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import Animated, { FadeInDown } from "react-native-reanimated";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/auth";

const ADMIN_GRADIENTS: Record<string, [string, string]> = {
  himanshu: [Colors.dark.neonCyan, Colors.dark.neonPurple],
  ashish: [Colors.dark.neonPurple, Colors.dark.neonPink],
  aarush: [Colors.dark.neonPink, "#FF6B00"],
};

function getGradient(username: string, role: string): [string, string] {
  if (role === "admin") {
    return ADMIN_GRADIENTS[username.toLowerCase()] ?? [Colors.dark.neonCyan, Colors.dark.neonPurple];
  }
  return [Colors.dark.neonCyan, Colors.dark.neonGreen];
}

const MIN_PROFILE_CROP = 80;

function ProfileCropModal({ visible, imageUri, onConfirm, onCancel }: {
  visible: boolean;
  imageUri: string;
  onConfirm: (croppedBase64: string) => void;
  onCancel: () => void;
}) {
  const [imgDims, setImgDims] = useState({ w: 0, h: 0 });
  const [containerW, setContainerW] = useState(300);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [cropSize, setCropSize] = useState(0);
  const dragRef = useRef({ x: 0, y: 0, ox: 0, oy: 0, oSize: 0, mode: "" });
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!visible || !imageUri || Platform.OS !== "web") return;
    const img = new window.Image();
    img.onload = () => {
      setImgDims({ w: img.width, h: img.height });
      const s = Math.min(img.width, img.height);
      setCropSize(s);
      setCropOffset({ x: (img.width - s) / 2, y: (img.height - s) / 2 });
    };
    img.src = imageUri;
  }, [visible, imageUri]);

  if (Platform.OS !== "web") return null;

  const scale = imgDims.w > 0 ? containerW / imgDims.w : 1;
  const displayH = imgDims.h * scale;
  const dSize = cropSize * scale;
  const dX = cropOffset.x * scale;
  const dY = cropOffset.y * scale;
  const maxCropSize = Math.min(imgDims.w, imgDims.h);

  const clampCrop = (x: number, y: number, size: number) => ({
    x: Math.max(0, Math.min(x, imgDims.w - size)),
    y: Math.max(0, Math.min(y, imgDims.h - size)),
  });

  const startDrag = (e: any, mode: string) => {
    e.stopPropagation?.();
    dragRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, ox: cropOffset.x, oy: cropOffset.y, oSize: cropSize, mode };
  };

  const moveDrag = (e: any) => {
    const d = dragRef.current;
    const dx = (e.nativeEvent.pageX - d.x) / scale;
    const dy = (e.nativeEvent.pageY - d.y) / scale;
    if (d.mode === "move") {
      const clamped = clampCrop(d.ox + dx, d.oy + dy, cropSize);
      setCropOffset(clamped);
    } else if (d.mode === "br") {
      const delta = Math.max(dx, dy);
      const newSize = Math.max(MIN_PROFILE_CROP, Math.min(d.oSize + delta, maxCropSize, imgDims.w - d.ox, imgDims.h - d.oy));
      setCropSize(newSize);
    } else if (d.mode === "tl") {
      const delta = Math.max(dx, dy);
      const newSize = Math.max(MIN_PROFILE_CROP, Math.min(d.oSize - delta, maxCropSize));
      const actualDelta = d.oSize - newSize;
      const nx = Math.max(0, d.ox + actualDelta);
      const ny = Math.max(0, d.oy + actualDelta);
      const clampedSize = Math.min(newSize, imgDims.w - nx, imgDims.h - ny);
      setCropSize(Math.max(MIN_PROFILE_CROP, clampedSize));
      setCropOffset({ x: nx, y: ny });
    }
  };

  const handleZoom = (zoomIn: boolean) => {
    const step = maxCropSize * 0.1;
    const newSize = zoomIn
      ? Math.max(MIN_PROFILE_CROP, cropSize - step)
      : Math.min(maxCropSize, cropSize + step);
    const cx = cropOffset.x + cropSize / 2;
    const cy = cropOffset.y + cropSize / 2;
    const nx = cx - newSize / 2;
    const ny = cy - newSize / 2;
    const clamped = clampCrop(nx, ny, newSize);
    setCropSize(newSize);
    setCropOffset(clamped);
  };

  const cornerResponder = (mode: string) => ({
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderGrant: (e: any) => startDrag(e, mode),
    onResponderMove: moveDrag,
  });

  const handleConfirm = async () => {
    setProcessing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 300;
      canvas.height = 300;
      const ctx = canvas.getContext("2d")!;
      const img = new window.Image();
      img.crossOrigin = "anonymous";
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = reject;
        img.src = imageUri;
      });
      ctx.beginPath();
      ctx.arc(150, 150, 150, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(img, cropOffset.x, cropOffset.y, cropSize, cropSize, 0, 0, 300, 300);
      const base64 = canvas.toDataURL("image/jpeg", 0.8);
      onConfirm(base64);
    } catch {
      webSafeAlert("Error", "Failed to crop image");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={profileCropStyles.overlay}>
        <View style={profileCropStyles.container}>
          <LinearGradient colors={[Colors.dark.surface, Colors.dark.background]} style={StyleSheet.absoluteFill} borderRadius={20} />
          <View style={profileCropStyles.header}>
            <Text style={profileCropStyles.title}>Crop Profile Photo</Text>
            <Pressable onPress={onCancel}><Feather name="x" size={20} color={Colors.dark.textSecondary} /></Pressable>
          </View>
          <Text style={profileCropStyles.hint}>Drag to move · Drag corners to resize · Use +/- to zoom</Text>

          <View style={profileCropStyles.imageContainer} onLayout={(e) => setContainerW(e.nativeEvent.layout.width)}>
            <View style={{ width: containerW, height: displayH, position: "relative" }}>
              <Image source={{ uri: imageUri }} style={{ width: containerW, height: displayH }} contentFit="contain" />

              <View style={[profileCropStyles.dimOverlay, { top: 0, left: 0, right: 0, height: dY }]} />
              <View style={[profileCropStyles.dimOverlay, { top: dY + dSize, left: 0, right: 0, bottom: 0 }]} />
              <View style={[profileCropStyles.dimOverlay, { top: dY, left: 0, width: dX, height: dSize }]} />
              <View style={[profileCropStyles.dimOverlay, { top: dY, right: 0, width: Math.max(0, containerW - dX - dSize), height: dSize }]} />

              <View
                style={[profileCropStyles.cropCircle, { left: dX, top: dY, width: dSize, height: dSize, borderRadius: dSize / 2 }]}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(e) => startDrag(e, "move")}
                onResponderMove={moveDrag}
              />

              <View style={[profileCropStyles.corner, { left: dX - 12, top: dY - 12 }]} {...cornerResponder("tl")}>
                <View style={profileCropStyles.cornerTL} />
              </View>
              <View style={[profileCropStyles.corner, { left: dX + dSize - 12, top: dY + dSize - 12 }]} {...cornerResponder("br")}>
                <View style={profileCropStyles.cornerBR} />
              </View>
            </View>
          </View>

          <View style={profileCropStyles.zoomRow}>
            <Pressable style={profileCropStyles.zoomBtn} onPress={() => handleZoom(false)}>
              <Feather name="zoom-out" size={18} color={Colors.dark.text} />
            </Pressable>
            <View style={profileCropStyles.zoomBarTrack}>
              <View style={[profileCropStyles.zoomBarFill, { width: `${(maxCropSize - MIN_PROFILE_CROP) > 0 ? Math.round(((maxCropSize - cropSize) / (maxCropSize - MIN_PROFILE_CROP)) * 100) : 0}%` }]} />
            </View>
            <Pressable style={profileCropStyles.zoomBtn} onPress={() => handleZoom(true)}>
              <Feather name="zoom-in" size={18} color={Colors.dark.text} />
            </Pressable>
          </View>

          <View style={profileCropStyles.buttons}>
            <Pressable style={profileCropStyles.cancelBtn} onPress={onCancel}>
              <Text style={profileCropStyles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[profileCropStyles.confirmBtn, processing && { opacity: 0.5 }]}
              onPress={handleConfirm}
              disabled={processing}
            >
              <LinearGradient colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]} style={StyleSheet.absoluteFill} borderRadius={12} />
              {processing ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Feather name="check" size={16} color="#fff" />
                  <Text style={profileCropStyles.confirmText}>Crop</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const profileCropStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", justifyContent: "center", alignItems: "center", padding: 20 },
  container: { width: "100%", maxWidth: 420, borderRadius: 20, overflow: "hidden", padding: 16 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  title: { fontSize: 18, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  hint: { fontSize: 12, color: Colors.dark.textMuted, marginBottom: 12 },
  imageContainer: { width: "100%", alignItems: "center", overflow: "hidden", borderRadius: 12 },
  dimOverlay: { position: "absolute", backgroundColor: "rgba(0,0,0,0.55)" },
  cropCircle: { position: "absolute", borderWidth: 2, borderColor: Colors.dark.neonCyan, zIndex: 10, overflow: "hidden" },
  corner: { position: "absolute", width: 24, height: 24, zIndex: 20 },
  cornerTL: { position: "absolute", top: 10, left: 10, width: 16, height: 16, borderTopWidth: 3, borderLeftWidth: 3, borderColor: "#fff" },
  cornerBR: { position: "absolute", bottom: 10, right: 10, width: 16, height: 16, borderBottomWidth: 3, borderRightWidth: 3, borderColor: "#fff" },
  zoomRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 12, paddingHorizontal: 8 },
  zoomBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.dark.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.dark.border },
  zoomBarTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: Colors.dark.border, overflow: "hidden" },
  zoomBarFill: { height: "100%", borderRadius: 2, backgroundColor: Colors.dark.neonCyan },
  buttons: { flexDirection: "row", justifyContent: "flex-end", gap: 12, marginTop: 16 },
  cancelBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: Colors.dark.border },
  cancelText: { color: Colors.dark.textSecondary, fontSize: 14, fontFamily: "Inter_500Medium" },
  confirmBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, overflow: "hidden" },
  confirmText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
});

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { user, logout, updateProfile } = useAuth();

  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [photoUri, setPhotoUri] = useState<string | null>(user?.profilePhoto ?? null);
  const [saving, setSaving] = useState(false);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [notifStatus, setNotifStatus] = useState("default");
  const [showCropModal, setShowCropModal] = useState(false);
  const [rawPickedUri, setRawPickedUri] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") {
      const perm = getNotificationPermission();
      setNotifStatus(perm);
      setNotifEnabled(perm === "granted");
    }
  }, []);

  const handleToggleNotifications = async () => {
    if (Platform.OS !== "web") return;
    if (notifStatus === "denied") {
      webSafeAlert("Notifications Blocked", "Please enable notifications in your browser settings.");
      return;
    }
    const granted = await requestNotificationPermission();
    setNotifEnabled(granted);
    setNotifStatus(granted ? "granted" : "denied");
  };

  if (!user) return null;

  const isAdmin = user.role === "admin";
  const gradient = getGradient(user.username, user.role);
  const initials = user.name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);

  const pickImage = async () => {
    if (pickingPhoto) return;
    setPickingPhoto(true);
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        webSafeAlert("Permission Required", "Please allow access to your photo library to set a profile photo.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: Platform.OS !== "web",
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        if (Platform.OS === "web") {
          setRawPickedUri(asset.uri);
          setShowCropModal(true);
        } else {
          const manipulated = await ImageManipulator.manipulateAsync(
            asset.uri,
            [{ resize: { width: 300, height: 300 } }],
            { compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true }
          );
          if (manipulated.base64) {
            setPhotoUri(`data:image/jpeg;base64,${manipulated.base64}`);
          }
        }
      }
    } catch (e) {
      webSafeAlert("Error", "Failed to pick image. Please try again.");
    } finally {
      setPickingPhoto(false);
    }
  };

  const handleCropConfirm = (croppedBase64: string) => {
    setPhotoUri(croppedBase64);
    setShowCropModal(false);
    setRawPickedUri(null);
  };

  const handleCropCancel = () => {
    setShowCropModal(false);
    setRawPickedUri(null);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      webSafeAlert("Error", "Name cannot be empty");
      return;
    }
    if (isAdmin && !email.trim()) {
      webSafeAlert("Error", "Email cannot be empty");
      return;
    }
    setSaving(true);
    try {
      await updateProfile(name.trim(), photoUri, isAdmin ? email.trim() : undefined);
      webSafeAlert("Saved!", "Your profile has been updated.");
    } catch (e: any) {
      webSafeAlert("Error", e.message || "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  const hasChanges =
    name.trim() !== user.name ||
    photoUri !== (user.profilePhoto ?? null) ||
    (isAdmin && email.trim() !== user.email);

  return (
    <>
    <ProfileCropModal
      visible={showCropModal}
      imageUri={rawPickedUri ?? ""}
      onConfirm={handleCropConfirm}
      onCancel={handleCropCancel}
    />
    <View style={styles.container}>
      <LinearGradient
        colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.topGlow, { backgroundColor: gradient[0] + "08" }]} pointerEvents="none" />
      <View style={[styles.bottomGlow, { backgroundColor: gradient[1] + "06" }]} pointerEvents="none" />

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Platform.OS === "web" ? 16 : insets.top + 20,
            paddingBottom: Platform.OS === "web" ? 64 + 20 : insets.bottom + 100,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeInDown.delay(50).springify()}>
          <Text style={styles.screenTitle}>My Profile</Text>
          <Text style={styles.screenSubtitle}>Manage your account</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(150).springify()} style={styles.photoSection}>
          <Pressable style={styles.photoWrapper} onPress={pickImage} disabled={pickingPhoto}>
            {photoUri ? (
              <Image
                source={{ uri: photoUri }}
                style={styles.photo}
                contentFit="cover"
              />
            ) : (
              <LinearGradient colors={gradient} style={styles.photoPlaceholder}>
                <Text style={styles.photoInitials}>{initials}</Text>
              </LinearGradient>
            )}
            <LinearGradient
              colors={gradient}
              style={styles.photoEditBadge}
            >
              {pickingPhoto ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Feather name="camera" size={14} color="#fff" />
              )}
            </LinearGradient>
          </Pressable>

          <Text style={styles.photoHint}>Tap to change photo</Text>

          {isAdmin && (
            <View style={styles.adminBadgeRow}>
              <LinearGradient colors={gradient} style={styles.adminBadge}>
                <Ionicons name="shield-checkmark" size={12} color="#fff" />
                <Text style={styles.adminBadgeText}>Administrator</Text>
              </LinearGradient>
            </View>
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(200).springify()} style={styles.card}>
          <Text style={styles.sectionLabel}>Account Info</Text>

          <View style={styles.fieldGroup}>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Display Name</Text>
              <View style={[styles.inputWrapper, { borderColor: Colors.dark.glassBorder }]}>
                <Feather name="user" size={16} color={Colors.dark.textMuted} style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Your display name"
                  placeholderTextColor={Colors.dark.textMuted}
                  maxLength={50}
                />
                <Feather name="edit-2" size={14} color={Colors.dark.neonCyan + "80"} style={{ marginRight: 14 }} />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Username</Text>
              <View style={[styles.inputWrapper, styles.readOnly]}>
                <Feather name="at-sign" size={16} color={Colors.dark.textMuted} style={styles.inputIcon} />
                <Text style={styles.readOnlyText}>@{user.username}</Text>
                <Feather name="lock" size={13} color={Colors.dark.textMuted} style={{ marginRight: 14 }} />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Email {isAdmin && <Text style={{ color: Colors.dark.neonCyan, fontSize: 11 }}>(editable)</Text>}</Text>
              {isAdmin ? (
                <View style={[styles.inputWrapper, { borderColor: Colors.dark.glassBorder }]}>
                  <Feather name="mail" size={16} color={Colors.dark.textMuted} style={styles.inputIcon} />
                  <TextInput
                    style={styles.input}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="Your email"
                    placeholderTextColor={Colors.dark.textMuted}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <Feather name="edit-2" size={14} color={Colors.dark.neonCyan + "80"} style={{ marginRight: 14 }} />
                </View>
              ) : (
                <View style={[styles.inputWrapper, styles.readOnly]}>
                  <Feather name="mail" size={16} color={Colors.dark.textMuted} style={styles.inputIcon} />
                  <Text style={styles.readOnlyText}>{user.email}</Text>
                  <Feather name="lock" size={13} color={Colors.dark.textMuted} style={{ marginRight: 14 }} />
                </View>
              )}
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Role</Text>
              <View style={[styles.inputWrapper, styles.readOnly]}>
                <MaterialCommunityIcons
                  name={isAdmin ? "shield-account" : "account"}
                  size={17}
                  color={isAdmin ? Colors.dark.neonPurple : Colors.dark.neonCyan}
                  style={styles.inputIcon}
                />
                <Text style={[styles.readOnlyText, { color: isAdmin ? Colors.dark.neonPurple : Colors.dark.neonCyan }]}>
                  {isAdmin ? "Administrator" : "Client"}
                </Text>
              </View>
            </View>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(300).springify()}>
          <Pressable
            style={[styles.saveBtn, (!hasChanges || saving) && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={!hasChanges || saving}
          >
            <LinearGradient
              colors={hasChanges ? gradient : [Colors.dark.border, Colors.dark.border]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.saveBtnGrad}
            >
              {saving ? (
                <ActivityIndicator color={hasChanges ? "#000" : Colors.dark.textMuted} />
              ) : (
                <>
                  <Feather name="check" size={18} color={hasChanges ? "#000" : Colors.dark.textMuted} />
                  <Text style={[styles.saveBtnText, !hasChanges && { color: Colors.dark.textMuted }]}>
                    Save Changes
                  </Text>
                </>
              )}
            </LinearGradient>
          </Pressable>
        </Animated.View>

        {Platform.OS === "web" && (
          <Animated.View entering={FadeInDown.delay(350).springify()} style={styles.permissionsCard}>
            <View style={styles.permissionsHeader}>
              <View style={styles.permissionsIcon}>
                <Ionicons name="settings-outline" size={18} color={Colors.dark.neonPurple} />
              </View>
              <Text style={styles.sectionLabel}>Permissions</Text>
            </View>

            <View style={styles.permissionRow}>
              <View style={styles.permissionInfo}>
                <View style={styles.permissionIconBg}>
                  <Ionicons name="notifications-outline" size={18} color={Colors.dark.neonCyan} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permissionTitle}>Push Notifications</Text>
                  <Text style={styles.permissionDesc}>
                    {notifStatus === "granted"
                      ? "Enabled — you'll receive alerts"
                      : notifStatus === "denied"
                        ? "Blocked — enable in browser settings"
                        : "Get notified about cart updates & more"}
                  </Text>
                </View>
              </View>
              <Switch
                value={notifEnabled}
                onValueChange={handleToggleNotifications}
                trackColor={{ false: Colors.dark.border, true: Colors.dark.neonCyan + "60" }}
                thumbColor={notifEnabled ? Colors.dark.neonCyan : Colors.dark.textMuted}
                disabled={notifStatus === "denied"}
              />
            </View>

            <View style={styles.permissionRow}>
              <View style={styles.permissionInfo}>
                <View style={[styles.permissionIconBg, { backgroundColor: Colors.dark.neonGreen + "15" }]}>
                  <Ionicons name="camera-outline" size={18} color={Colors.dark.neonGreen} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permissionTitle}>Camera & Photos</Text>
                  <Text style={styles.permissionDesc}>Used for profile photo upload</Text>
                </View>
              </View>
              <View style={styles.permissionBadge}>
                <Text style={styles.permissionBadgeText}>Auto</Text>
              </View>
            </View>

            <View style={[styles.permissionRow, { borderBottomWidth: 0 }]}>
              <View style={styles.permissionInfo}>
                <View style={[styles.permissionIconBg, { backgroundColor: Colors.dark.neonPurple + "15" }]}>
                  <MaterialCommunityIcons name="web" size={18} color={Colors.dark.neonPurple} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permissionTitle}>Storage Access</Text>
                  <Text style={styles.permissionDesc}>For file uploads (videos, images)</Text>
                </View>
              </View>
              <View style={styles.permissionBadge}>
                <Text style={styles.permissionBadgeText}>Auto</Text>
              </View>
            </View>
          </Animated.View>
        )}

        <Animated.View entering={FadeInDown.delay(400).springify()} style={styles.dangerSection}>
          <Text style={styles.dangerLabel}>Account Actions</Text>
          <Pressable style={styles.logoutBtn} onPress={logout}>
            <View style={styles.logoutBtnInner}>
              <Feather name="log-out" size={18} color={Colors.dark.error} />
              <Text style={styles.logoutText}>Sign Out</Text>
            </View>
            <Feather name="chevron-right" size={16} color={Colors.dark.error + "60"} />
          </Pressable>
        </Animated.View>
      </ScrollView>
    </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  topGlow: {
    position: "absolute",
    width: 300,
    height: 300,
    borderRadius: 150,
    top: -80,
    right: -80,
  },
  bottomGlow: {
    position: "absolute",
    width: 250,
    height: 250,
    borderRadius: 125,
    bottom: 100,
    left: -60,
  },
  scroll: { paddingHorizontal: 20, gap: 20 },

  screenTitle: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
    marginBottom: 4,
  },
  screenSubtitle: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    marginBottom: 4,
  },

  photoSection: { alignItems: "center", gap: 10 },
  photoWrapper: { position: "relative" },
  photo: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 2,
    borderColor: Colors.dark.glassBorder,
  },
  photoPlaceholder: {
    width: 110,
    height: 110,
    borderRadius: 55,
    alignItems: "center",
    justifyContent: "center",
  },
  photoInitials: {
    fontSize: 36,
    fontFamily: "Inter_700Bold",
    color: "#fff",
  },
  photoEditBadge: {
    position: "absolute",
    bottom: -4,
    right: -4,
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: Colors.dark.background,
  },
  photoHint: {
    fontSize: 12,
    color: Colors.dark.textMuted,
    fontFamily: "Inter_400Regular",
  },
  adminBadgeRow: { marginTop: 2 },
  adminBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  adminBadgeText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    color: "#fff",
    letterSpacing: 0.5,
  },

  card: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    gap: 16,
  },
  sectionLabel: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.textMuted,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  fieldGroup: { gap: 14 },
  field: { gap: 6 },
  fieldLabel: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.textSecondary,
    marginLeft: 4,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    overflow: "hidden",
  },
  inputIcon: { marginLeft: 14, marginRight: 10 },
  input: {
    flex: 1,
    paddingVertical: 13,
    color: Colors.dark.text,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
  },
  readOnly: { opacity: 0.7 },
  readOnlyText: {
    flex: 1,
    paddingVertical: 14,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
  },

  saveBtn: { borderRadius: 16, overflow: "hidden" },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 15,
  },
  saveBtnText: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    color: "#000",
  },

  permissionsCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
  },
  permissionsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 16,
    paddingBottom: 8,
  },
  permissionsIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Colors.dark.neonPurple + "15",
    alignItems: "center",
    justifyContent: "center",
  },
  permissionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.border,
  },
  permissionInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  permissionIconBg: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.dark.neonCyan + "15",
    alignItems: "center",
    justifyContent: "center",
  },
  permissionTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.text,
  },
  permissionDesc: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: Colors.dark.textMuted,
    marginTop: 2,
  },
  permissionBadge: {
    backgroundColor: Colors.dark.surfaceElevated,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  permissionBadgeText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    color: Colors.dark.textMuted,
  },

  dangerSection: { gap: 10 },
  dangerLabel: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.textMuted,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginLeft: 4,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Colors.dark.error + "10",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.dark.error + "25",
  },
  logoutBtnInner: { flexDirection: "row", alignItems: "center", gap: 12 },
  logoutText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.error,
  },
});
