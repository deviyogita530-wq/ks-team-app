import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Linking,
  TextInput,
  Platform,
  Alert,
  Modal,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import ShimmerLoader from "@/components/ShimmerLoader";
import { resolveStorageUrl, resolveStorageUrlSync } from "@/utils/resolveStorageUrl";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons, Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, useSharedValue, useAnimatedStyle, withSpring, withTiming, withRepeat, withSequence, Easing, FadeIn } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";

import { useAuth } from "@/context/auth";
import { useCart } from "@/context/cart";
import { ProductCardSkeleton } from "@/components/SkeletonLoader";
import Colors from "@/constants/colors";
import { webSafeAlert, webSafeConfirm } from "@/utils/alert";
import { installApkFromBlob, formatFileSize } from "@/utils/apkStorage";

const CATEGORIES = ["All", "Software", "Applications", "XML", "Assets", "Files", "Others"];
const CATEGORY_ICONS: Record<string, string> = {
  All: "apps",
  Software: "code-braces",
  Applications: "cellphone",
  XML: "file-code",
  Assets: "image-multiple",
  Files: "folder",
  Others: "dots-horizontal",
};

import { API_BASE } from "@/utils/apiBase";

interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  discount: number;
  category: string;
  imageUrl?: string | null;
}

function ProductCard({ product, onBuy, onAddToCart, inCart, onPress }: {
  product: Product;
  onBuy: () => void;
  onAddToCart: () => void;
  inCart: boolean;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const [imageFailed, setImageFailed] = React.useState(false);

  const discountedPrice = product.price * (1 - product.discount / 100);
  const catColor = getCategoryColor(product.category);

  const [resolvedImageUrl, setResolvedImageUrl] = React.useState<string | null>(() => resolveStorageUrlSync(product.imageUrl));
  React.useEffect(() => {
    let cancelled = false;
    resolveStorageUrl(product.imageUrl).then(url => { if (!cancelled) setResolvedImageUrl(url); });
    return () => { cancelled = true; };
  }, [product.imageUrl]);

  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.97 : 1 })}>
    <Animated.View entering={FadeInDown.springify()} style={[animStyle, styles.productCard]}>
      <LinearGradient
        colors={[catColor + "08", "transparent"]}
        style={StyleSheet.absoluteFill}
        borderRadius={20}
      />

      {resolvedImageUrl && !imageFailed ? (
        <View style={styles.productImageWrapper}>
          <ShimmerLoader width="100%" height={140} borderRadius={12} style={{ position: "absolute", top: 0, left: 0, right: 0 }} />
          <Image
            source={{ uri: resolvedImageUrl }}
            style={styles.productImage}
            contentFit="cover"
            transition={200}
            onError={() => setImageFailed(true)}
            recyclingKey={resolvedImageUrl}
          />
          <LinearGradient
            colors={["transparent", Colors.dark.surface + "E0"]}
            style={styles.productImageGradient}
          />
          <View style={[styles.categoryChip, { backgroundColor: catColor + "20", borderColor: catColor + "40", position: "absolute", top: 8, left: 8 }]}>
            <MaterialCommunityIcons
              name={(CATEGORY_ICONS[product.category] || "dots-horizontal") as any}
              size={12}
              color={catColor}
            />
            <Text style={[styles.categoryChipText, { color: catColor }]}>{product.category}</Text>
          </View>
        </View>
      ) : (
        <View style={[styles.productImageWrapper, { alignItems: "center", justifyContent: "center" }]}>
          <LinearGradient colors={[catColor + "18", catColor + "06"]} style={StyleSheet.absoluteFill} />
          <MaterialCommunityIcons
            name={(CATEGORY_ICONS[product.category] || "dots-horizontal") as any}
            size={32}
            color={catColor}
          />
          <View style={[styles.categoryChip, { backgroundColor: catColor + "20", borderColor: catColor + "40", position: "absolute", top: 8, left: 8 }]}>
            <MaterialCommunityIcons
              name={(CATEGORY_ICONS[product.category] || "dots-horizontal") as any}
              size={12}
              color={catColor}
            />
            <Text style={[styles.categoryChipText, { color: catColor }]}>{product.category}</Text>
          </View>
        </View>
      )}

      <Text style={styles.productName} numberOfLines={2}>{product.name}</Text>
      <Text style={styles.productDesc} numberOfLines={3}>{product.description}</Text>

      <View style={styles.priceRow}>
        <View>
          <Text style={styles.productPrice}>₹{discountedPrice.toFixed(0)}</Text>
          {product.discount > 0 && (
            <View style={styles.discountRow}>
              <Text style={styles.originalPrice}>₹{product.price.toFixed(0)}</Text>
              <View style={styles.discountBadge}>
                <Text style={styles.discountText}>{product.discount}% OFF</Text>
              </View>
            </View>
          )}
        </View>

        <View style={styles.actionBtns}>
          <Pressable
            style={({ pressed }) => [
              styles.cartBtn,
              inCart && styles.cartBtnActive,
              { opacity: pressed ? 0.7 : 1 },
            ]}
            onPress={onAddToCart}
          >
            <Feather
              name={inCart ? "check" : "shopping-cart"}
              size={16}
              color={inCart ? Colors.dark.neonGreen : Colors.dark.textSecondary}
            />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.buyBtn, { opacity: pressed ? 0.8 : 1 }]}
            onPress={onBuy}
          >
            <LinearGradient
              colors={[Colors.dark.neonCyan, "#0080FF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.buyBtnGrad}
            >
              <MaterialCommunityIcons name="whatsapp" size={14} color="#000" />
              <Text style={styles.buyBtnText}>Buy</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </View>
    </Animated.View>
    </Pressable>
  );
}

interface AppItem {
  id: number;
  name: string;
  description: string;
  logoPath: string | null;
  apkPath: string;
  apkSize: number;
  uploadedBy: string;
  downloadCount: number;
  createdAt: string;
}

function AppCard({ app, onDelete, isAdmin, onDownloadComplete }: {
  app: AppItem;
  onDelete?: () => void;
  isAdmin: boolean;
  onDownloadComplete?: () => void;
}) {
  const [resolvedLogoUrl, setResolvedLogoUrl] = React.useState<string | null>(() => resolveStorageUrlSync(app.logoPath));
  React.useEffect(() => {
    let cancelled = false;
    resolveStorageUrl(app.logoPath).then(url => { if (!cancelled) setResolvedLogoUrl(url); });
    return () => { cancelled = true; };
  }, [app.logoPath]);

  const [logoFailed, setLogoFailed] = React.useState(false);
  const [downloading, setDownloading] = React.useState(false);
  const [downloadProgress, setDownloadProgress] = React.useState(0);
  const [downloaded, setDownloaded] = React.useState(false);
  const progressAnim = useSharedValue(0);
  const pulseAnim = useSharedValue(1);

  

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${progressAnim.value * 100}%`,
  }));

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulseAnim.value,
  }));

  const handleDownloadWithProgress = async () => {
    setDownloading(true);
    setDownloadProgress(0);
    progressAnim.value = 0;
    pulseAnim.value = withRepeat(
      withSequence(
        withTiming(0.4, { duration: 600, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 600, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );

    try {
      fetch(`${API_BASE}/api/applications/${app.id}/download`, { method: "POST" }).catch(() => {});

      setDownloadProgress(10);
      progressAnim.value = withTiming(0.1, { duration: 200 });

      if (Platform.OS === "web") {
        const apkUrl = `${API_BASE}/api/applications/${app.id}/download-apk`;
        const a = document.createElement("a");
        a.href = apkUrl;
        a.download = `${app.name.replace(/[^a-zA-Z0-9._-]/g, "_")}.apk`;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        setDownloadProgress(100);
        progressAnim.value = withTiming(1, { duration: 300 });
        setTimeout(() => {
          setDownloading(false);
          setDownloadProgress(0);
          progressAnim.value = 0;
          pulseAnim.value = 1;
          setDownloaded(true);
          onDownloadComplete?.();
        }, 1500);
      } else {
        const resolveRes = await fetch(`${API_BASE}/api/storage/resolve-url?path=${encodeURIComponent(app.apkPath)}`);
        if (!resolveRes.ok) throw new Error("Resolve failed");
        const { url } = await resolveRes.json();
        Linking.openURL(url);
        setDownloadProgress(100);
        progressAnim.value = withTiming(1, { duration: 300 });
        setTimeout(() => {
          setDownloading(false);
          setDownloadProgress(0);
          progressAnim.value = 0;
          pulseAnim.value = 1;
          setDownloaded(true);
        }, 1200);
      }
    } catch {
      webSafeAlert("Error", "Failed to download APK");
      setDownloading(false);
      setDownloadProgress(0);
      progressAnim.value = 0;
      pulseAnim.value = 1;
    }
  };

  return (
    <Animated.View entering={FadeInDown.springify()} style={appStyles.card}>
      <LinearGradient
        colors={[Colors.dark.neonPurple + "08", "transparent"]}
        style={StyleSheet.absoluteFill}
      />
      <View style={appStyles.cardRow}>
        <View style={appStyles.logoWrapper}>
          {resolvedLogoUrl && !logoFailed ? (
            <View style={{ width: "100%", height: "100%" }}>
              <ShimmerLoader width="100%" height="100%" borderRadius={16} style={{ position: "absolute" }} />
              <Image source={{ uri: resolvedLogoUrl }} style={appStyles.logo} contentFit="cover" transition={200} onError={() => setLogoFailed(true)} recyclingKey={resolvedLogoUrl} />
            </View>
          ) : (
            <View style={appStyles.logoPlaceholder}>
              <MaterialCommunityIcons name="android" size={28} color={Colors.dark.neonPurple} />
            </View>
          )}
        </View>
        <View style={appStyles.info}>
          <Text style={appStyles.appName} numberOfLines={1}>{app.name}</Text>
          {app.description ? (
            <Text style={appStyles.appDesc} numberOfLines={2}>{app.description}</Text>
          ) : null}
          {app.apkSize > 0 && (
            <View style={appStyles.metaRow}>
              <View style={appStyles.metaChip}>
                <Feather name="hard-drive" size={10} color={Colors.dark.textMuted} />
                <Text style={appStyles.metaText}>{formatFileSize(app.apkSize)}</Text>
              </View>
            </View>
          )}
        </View>
        <View style={appStyles.actions}>
          {downloading ? (
            <View style={appStyles.downloadingContainer}>
              <Animated.View style={[appStyles.downloadingPulse, pulseStyle]}>
                <View style={appStyles.progressBarBg}>
                  <Animated.View style={[appStyles.progressBarFill as any, progressBarStyle]} />
                </View>
                <Text style={appStyles.progressText}>{downloadProgress}%</Text>
              </Animated.View>
            </View>
          ) : downloaded ? (
            <View style={appStyles.downloadedIndicator}>
              <Feather name="check-circle" size={16} color={Colors.dark.neonCyan} />
              <Text style={appStyles.downloadedText}>Downloaded</Text>
            </View>
          ) : (
            <Pressable onPress={handleDownloadWithProgress} style={({ pressed }) => [appStyles.downloadBtn, { opacity: pressed ? 0.8 : 1 }]}>
              <LinearGradient
                colors={[Colors.dark.neonPurple, "#8B5CF6"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={appStyles.downloadBtnGrad}
              >
                <Feather name="download" size={14} color="#fff" />
                <Text style={appStyles.downloadBtnText}>APK</Text>
              </LinearGradient>
            </Pressable>
          )}
          {isAdmin && onDelete && !downloading && (
            <Pressable onPress={onDelete} style={appStyles.deleteBtn}>
              <Feather name="trash-2" size={14} color={Colors.dark.neonPink} />
            </Pressable>
          )}
        </View>
      </View>
      {downloading && (
        <Animated.View entering={FadeIn.duration(300)} style={appStyles.fullProgressBar}>
          <LinearGradient
            colors={[Colors.dark.neonPurple, Colors.dark.neonCyan]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[StyleSheet.absoluteFill, { borderRadius: 4 }]}
          />
          <Animated.View style={[appStyles.fullProgressFill, progressBarStyle]}>
            <LinearGradient
              colors={[Colors.dark.neonPurple, Colors.dark.neonCyan]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[StyleSheet.absoluteFill, { borderRadius: 4 }]}
            />
          </Animated.View>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: Colors.dark.surface + "C0", borderRadius: 4 }]} />
          <Animated.View style={[appStyles.fullProgressFill, progressBarStyle]}>
            <LinearGradient
              colors={[Colors.dark.neonPurple, Colors.dark.neonCyan]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[StyleSheet.absoluteFill, { borderRadius: 4 }]}
            />
          </Animated.View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

function UploadAppModal({ visible, onClose, onUploaded, token }: {
  visible: boolean;
  onClose: () => void;
  onUploaded: () => void;
  token: string;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [logoFile, setLogoFile] = useState<{ uri: string; name: string; type: string } | null>(null);
  const [apkFile, setApkFile] = useState<{ uri: string; name: string; size: number; type: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const uploadAnim = useSharedValue(0);

  const uploadBarStyle = useAnimatedStyle(() => ({
    width: `${uploadAnim.value * 100}%`,
  }));

  const pickLogo = async () => {
    if (Platform.OS === "web") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = (e: any) => {
        const file = e.target.files?.[0];
        if (file) {
          setLogoFile({ uri: URL.createObjectURL(file), name: file.name, type: file.type });
          (input as any)._rawFile = file;
          setLogoFile({ uri: URL.createObjectURL(file), name: file.name, type: file.type, _rawFile: file } as any);
        }
      };
      input.click();
    } else {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setLogoFile({ uri: asset.uri, name: asset.fileName || "logo.png", type: asset.mimeType || "image/png" });
      }
    }
  };

  const pickApk = async () => {
    if (Platform.OS === "web") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".apk,application/vnd.android.package-archive";
      input.onchange = (e: any) => {
        const file = e.target.files?.[0];
        if (file) {
          setApkFile({ uri: URL.createObjectURL(file), name: file.name, size: file.size, type: file.type, _rawFile: file } as any);
        }
      };
      input.click();
    } else {
      const result = await DocumentPicker.getDocumentAsync({ type: "*/*" });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        setApkFile({ uri: asset.uri, name: asset.name, size: asset.size || 0, type: asset.mimeType || "application/octet-stream" });
      }
    }
  };

  const uploadFileToStorage = async (file: any, contentType: string): Promise<string> => {
    const reqRes = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: file.name, contentType }),
    });
    if (!reqRes.ok) throw new Error("Failed to get upload URL");
    const { uploadURL, objectPath } = await reqRes.json();

    let blob: Blob;
    if (Platform.OS === "web" && (file as any)._rawFile) {
      blob = (file as any)._rawFile;
    } else {
      const resp = await fetch(file.uri);
      blob = await resp.blob();
    }

    const putRes = await fetch(uploadURL, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: blob,
    });
    if (!putRes.ok) throw new Error("Upload failed");
    return objectPath;
  };

  const handleUpload = async () => {
    if (!name.trim()) { webSafeAlert("Required", "Please enter an app name"); return; }
    if (!apkFile) { webSafeAlert("Required", "Please select an APK file"); return; }

    setUploading(true);
    setUploadProgress(0);
    uploadAnim.value = 0;

    try {
      let logoPath: string | null = null;
      if (logoFile) {
        setUploadProgress(10);
        uploadAnim.value = withTiming(0.1, { duration: 200 });
        logoPath = await uploadFileToStorage(logoFile, logoFile.type || "image/png");
        setUploadProgress(30);
        uploadAnim.value = withTiming(0.3, { duration: 200 });
      }

      setUploadProgress(logoFile ? 35 : 10);
      uploadAnim.value = withTiming(logoFile ? 0.35 : 0.1, { duration: 200 });

      const apkPath = await uploadFileToStorage(apkFile, "application/vnd.android.package-archive");
      setUploadProgress(80);
      uploadAnim.value = withTiming(0.8, { duration: 300 });

      const createRes = await fetch(`${API_BASE}/api/applications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          logoPath,
          apkPath,
          apkSize: apkFile.size || 0,
        }),
      });

      if (!createRes.ok) {
        if (createRes.status === 401) {
          throw new Error("Session expired. Please log out and log back in, then try again.");
        }
        const err = await createRes.json().catch(() => ({}));
        throw new Error(err.error || "Failed to create application");
      }

      setUploadProgress(100);
      uploadAnim.value = withTiming(1, { duration: 200 });

      setTimeout(() => {
        setUploading(false);
        setName("");
        setDescription("");
        setLogoFile(null);
        setApkFile(null);
        setUploadProgress(0);
        uploadAnim.value = 0;
        onUploaded();
        onClose();
      }, 800);
    } catch (err: any) {
      webSafeAlert("Error", err.message || "Upload failed");
      setUploading(false);
      setUploadProgress(0);
      uploadAnim.value = 0;
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={uploadStyles.overlay}>
        <View style={uploadStyles.sheet}>
          <LinearGradient
            colors={[Colors.dark.surface, Colors.dark.background]}
            style={StyleSheet.absoluteFill}
          />
          <View style={uploadStyles.handle} />

          <View style={uploadStyles.header}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <LinearGradient colors={[Colors.dark.neonPurple, Colors.dark.neonPink]} style={uploadStyles.iconBg}>
                <MaterialCommunityIcons name="android" size={18} color="#fff" />
              </LinearGradient>
              <Text style={uploadStyles.title}>Add Application</Text>
            </View>
            <Pressable onPress={onClose}>
              <Feather name="x" size={22} color={Colors.dark.textMuted} />
            </Pressable>
          </View>

          <ScrollView style={{ paddingHorizontal: 20 }} showsVerticalScrollIndicator={false}>
            <Text style={uploadStyles.label}>App Name *</Text>
            <View style={uploadStyles.inputWrapper}>
              <TextInput
                style={uploadStyles.input}
                placeholder="Enter application name"
                placeholderTextColor={Colors.dark.textMuted}
                value={name}
                onChangeText={setName}
              />
            </View>

            <Text style={uploadStyles.label}>Description</Text>
            <TextInput
              style={uploadStyles.descInput}
              placeholder="Brief description (optional)"
              placeholderTextColor={Colors.dark.textMuted}
              value={description}
              onChangeText={setDescription}
              multiline
            />

            <Text style={uploadStyles.label}>App Logo</Text>
            <Pressable onPress={pickLogo} style={uploadStyles.filePickerBtn}>
              {logoFile ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Image source={{ uri: logoFile.uri }} style={{ width: 36, height: 36, borderRadius: 8 }} />
                  <Text style={uploadStyles.filePickerText} numberOfLines={1}>{logoFile.name}</Text>
                  <Pressable onPress={() => setLogoFile(null)}>
                    <Feather name="x-circle" size={16} color={Colors.dark.neonPink} />
                  </Pressable>
                </View>
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Feather name="image" size={18} color={Colors.dark.neonPurple} />
                  <Text style={uploadStyles.filePickerText}>Choose logo image</Text>
                </View>
              )}
            </Pressable>

            <Text style={uploadStyles.label}>APK File *</Text>
            <Pressable onPress={pickApk} style={[uploadStyles.filePickerBtn, uploadStyles.apkPickerBtn]}>
              {apkFile ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                  <MaterialCommunityIcons name="android" size={20} color={Colors.dark.neonGreen} />
                  <View style={{ flex: 1 }}>
                    <Text style={uploadStyles.filePickerText} numberOfLines={1}>{apkFile.name}</Text>
                    <Text style={{ fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" }}>
                      {formatFileSize(apkFile.size)}
                    </Text>
                  </View>
                  <Pressable onPress={() => setApkFile(null)}>
                    <Feather name="x-circle" size={16} color={Colors.dark.neonPink} />
                  </Pressable>
                </View>
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <MaterialCommunityIcons name="android" size={20} color={Colors.dark.neonGreen} />
                  <Text style={[uploadStyles.filePickerText, { color: Colors.dark.neonGreen }]}>Choose APK file</Text>
                </View>
              )}
            </Pressable>

            {uploading && (
              <Animated.View entering={FadeIn.duration(300)} style={uploadStyles.progressSection}>
                <View style={uploadStyles.progressBarBg}>
                  <Animated.View style={[uploadStyles.progressFill as any, uploadBarStyle]}>
                    <LinearGradient
                      colors={[Colors.dark.neonPurple, Colors.dark.neonCyan]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[StyleSheet.absoluteFill, { borderRadius: 6 }]}
                    />
                  </Animated.View>
                </View>
                <Text style={uploadStyles.progressText}>
                  {uploadProgress < 30 ? "Uploading logo..." :
                   uploadProgress < 80 ? "Uploading APK..." :
                   uploadProgress < 100 ? "Saving..." : "Done!"}
                  {" "}{uploadProgress}%
                </Text>
              </Animated.View>
            )}

            <Pressable
              onPress={handleUpload}
              disabled={uploading}
              style={({ pressed }) => [uploadStyles.uploadBtn, { opacity: pressed || uploading ? 0.7 : 1 }]}
            >
              <LinearGradient
                colors={[Colors.dark.neonPurple, Colors.dark.neonPink]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={uploadStyles.uploadBtnGrad}
              >
                {uploading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Feather name="upload-cloud" size={18} color="#fff" />
                    <Text style={uploadStyles.uploadBtnText}>Upload Application</Text>
                  </>
                )}
              </LinearGradient>
            </Pressable>

            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const uploadStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    overflow: "hidden", maxHeight: "85%", minHeight: 400, paddingBottom: 24,
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: Colors.dark.textMuted + "60",
    alignSelf: "center", marginTop: 12, marginBottom: 16,
  },
  header: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center",
    paddingHorizontal: 20, marginBottom: 20,
  },
  iconBg: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  label: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: Colors.dark.textSecondary, marginBottom: 8, marginTop: 16 },
  inputWrapper: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12, borderWidth: 1, borderColor: Colors.dark.border, height: 48,
  },
  input: {
    flex: 1, paddingHorizontal: 14,
    color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 14,
  },
  descInput: {
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12, borderWidth: 1, borderColor: Colors.dark.border,
    paddingHorizontal: 14, paddingVertical: 12,
    color: Colors.dark.text, fontFamily: "Inter_400Regular", fontSize: 14,
    height: 70, textAlignVertical: "top",
  },
  filePickerBtn: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14,
    borderWidth: 1, borderColor: Colors.dark.neonPurple + "40", borderStyle: "dashed",
  },
  apkPickerBtn: { borderColor: Colors.dark.neonGreen + "40" },
  filePickerText: { fontSize: 13, fontFamily: "Inter_400Regular", color: Colors.dark.neonPurple, flex: 1 },
  progressSection: { marginTop: 16, gap: 8 },
  progressBarBg: {
    height: 8, borderRadius: 6, backgroundColor: Colors.dark.surfaceElevated, overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 6 },
  progressText: { fontSize: 12, fontFamily: "Inter_500Medium", color: Colors.dark.textSecondary, textAlign: "center" },
  uploadBtn: { borderRadius: 14, overflow: "hidden", marginTop: 20 },
  uploadBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 14,
  },
  uploadBtnText: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#fff" },
});

const appStyles = StyleSheet.create({
  card: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  logoWrapper: {
    width: 52,
    height: 52,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: Colors.dark.surfaceElevated,
  },
  logo: {
    width: 52,
    height: 52,
  },
  logoPlaceholder: {
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.dark.neonPurple + "15",
  },
  info: {
    flex: 1,
    gap: 3,
  },
  appName: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
  },
  appDesc: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: Colors.dark.textSecondary,
    lineHeight: 17,
  },
  metaRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  metaText: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
    color: Colors.dark.textMuted,
  },
  actions: {
    alignItems: "center",
    gap: 6,
  },
  downloadBtn: {
    borderRadius: 10,
    overflow: "hidden",
  },
  downloadBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  downloadBtnText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    color: "#fff",
  },
  deleteBtn: {
    padding: 4,
  },
  downloadingContainer: {
    alignItems: "center",
    gap: 4,
    minWidth: 60,
  },
  downloadingPulse: {
    alignItems: "center",
    gap: 4,
    width: "100%",
  },
  progressBarBg: {
    width: 60,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.dark.surfaceElevated,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 3,
    backgroundColor: Colors.dark.neonPurple,
  },
  progressText: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.neonCyan,
  },
  fullProgressBar: {
    height: 4,
    borderRadius: 4,
    backgroundColor: Colors.dark.surfaceElevated,
    marginTop: 10,
    overflow: "hidden",
  },
  fullProgressFill: {
    position: "absolute",
    top: 0,
    left: 0,
    height: "100%",
    borderRadius: 4,
    overflow: "hidden",
  },
  downloadedIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: Colors.dark.neonCyan + "15",
    borderWidth: 1,
    borderColor: Colors.dark.neonCyan + "30",
  },
  downloadedText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.neonCyan,
  },
});

function getCategoryColor(cat: string): string {
  const map: Record<string, string> = {
    Software: Colors.dark.neonCyan,
    Applications: Colors.dark.neonPurple,
    XML: Colors.dark.neonGreen,
    Assets: Colors.dark.neonPink,
    Files: "#FF8C00",
    Others: Colors.dark.textSecondary,
  };
  return map[cat] || Colors.dark.neonCyan;
}

export default function StoreScreen() {
  const insets = useSafeAreaInsets();
  const { user, token } = useAuth();
  const { addToCart, isInCart, initCart, resetCart } = useCart();
  const queryClient = useQueryClient();
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"" | "price_asc" | "price_desc">("");
  const [showUploadApp, setShowUploadApp] = useState(false);

  useEffect(() => {
    if (user) initCart(user.id);
    else resetCart();
  }, [user?.id]);

  const isAdmin = (user as any)?.role === "admin";
  const showApps = selectedCategory === "Applications";

  const { data: products, isLoading } = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/products`);
      return res.json() as Promise<Product[]>;
    },
  });

  const { data: applications, isLoading: appsLoading } = useQuery({
    queryKey: ["applications"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/applications`);
      return res.json() as Promise<AppItem[]>;
    },
  });

  const filtered = (products ?? []).filter(p => {
    const matchesCat = selectedCategory === "All" || p.category === selectedCategory;
    const matchesSearch = !search || p.name.toLowerCase().includes(search.toLowerCase()) || p.description.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesSearch;
  }).sort((a, b) => {
    if (sort === "price_asc") return a.price - b.price;
    if (sort === "price_desc") return b.price - a.price;
    return 0;
  });

  const filteredApps = (applications ?? []).filter(a => {
    if (!search) return true;
    return a.name.toLowerCase().includes(search.toLowerCase()) || a.description.toLowerCase().includes(search.toLowerCase());
  });

  const handleBuy = (product: Product) => {
    const discounted = product.price * (1 - product.discount / 100);
    const msg = encodeURIComponent(
      `Hi! I want to buy "${product.name}" (${product.category})\n\nPrice: ₹${discounted.toFixed(0)}${product.discount > 0 ? ` (${product.discount}% off from ₹${product.price})` : ""}\n\nPlease share payment details.`
    );
    Linking.openURL(`https://wa.me/916367689041?text=${msg}`);
  };

  const handleAddToCart = (product: Product) => {
    if (!user) { webSafeAlert("Login Required", "Please login to add items to cart"); return; }
    addToCart(user.id, product);
  };


  const handleDeleteApp = (app: AppItem) => {
    webSafeConfirm("Delete Application", `Delete "${app.name}"?`, async () => {
      try {
        const res = await fetch(`${API_BASE}/api/applications/${app.id}`, {
          method: "DELETE",
          headers: {
            "Authorization": `Bearer ${token}`,
          },
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          webSafeAlert("Error", err.error || "Failed to delete application");
          return;
        }
        queryClient.invalidateQueries({ queryKey: ["applications"] });
      } catch {
        webSafeAlert("Error", "Failed to delete application");
      }
    });
  };

  const headerComponent = (
    <View>
      <View style={styles.pageHeader}>
        <View>
          <Text style={styles.pageTitle}>Store</Text>
          <Text style={styles.pageSubtitle}>
            {showApps
              ? `${filteredApps.length} applications available`
              : `${filtered.length} products available`}
          </Text>
        </View>
        {!showApps && (
          <Pressable
            style={[styles.sortBtn, sort && styles.sortBtnActive]}
            onPress={() => setSort(s => s === "" ? "price_asc" : s === "price_asc" ? "price_desc" : "")}
          >
            <Feather
              name="sliders"
              size={16}
              color={sort ? Colors.dark.neonCyan : Colors.dark.textSecondary}
            />
            {sort ? (
              <Text style={styles.sortBtnText}>
                {sort === "price_asc" ? "Low→High" : "High→Low"}
              </Text>
            ) : null}
          </Pressable>
        )}
      </View>

      <View style={styles.searchWrapper}>
        <Feather name="search" size={18} color={Colors.dark.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={showApps ? "Search applications..." : "Search products..."}
          placeholderTextColor={Colors.dark.textMuted}
          value={search}
          onChangeText={setSearch}
        />
        {search ? (
          <Pressable onPress={() => setSearch("")}>
            <Feather name="x" size={16} color={Colors.dark.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={CATEGORIES}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyExtractor={item => item}
        contentContainerStyle={styles.categories}
        renderItem={({ item }) => {
          const active = selectedCategory === item;
          const color = item === "All" ? Colors.dark.neonCyan : getCategoryColor(item);
          return (
            <Pressable
              style={[styles.catChip, active && { backgroundColor: color + "25", borderColor: color }]}
              onPress={() => setSelectedCategory(item)}
            >
              <MaterialCommunityIcons
                name={(CATEGORY_ICONS[item] || "apps") as any}
                size={14}
                color={active ? color : Colors.dark.textMuted}
              />
              <Text style={[styles.catChipText, active && { color }]}>{item}</Text>
            </Pressable>
          );
        }}
      />
    </View>
  );

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[Colors.dark.background, Colors.dark.gradientEnd, Colors.dark.background]}
        style={StyleSheet.absoluteFill}
      />

      {showApps ? (
        <FlatList
          data={filteredApps}
          keyExtractor={item => item.id.toString()}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingTop: Platform.OS === "web" ? 16 : insets.top + 16,
              paddingBottom: Platform.OS === "web" ? 20 + 64 : insets.bottom + 100,
            },
          ]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={headerComponent}
          renderItem={({ item }) => (
            <AppCard
              app={item}
              onDelete={() => handleDeleteApp(item)}
              isAdmin={isAdmin}
              onDownloadComplete={() => queryClient.invalidateQueries({ queryKey: ["applications"] })}
            />
          )}
          ListEmptyComponent={
            appsLoading ? (
              <View>
                {[1, 2, 3].map(i => <ProductCardSkeleton key={i} />)}
              </View>
            ) : (
              <View style={styles.empty}>
                <MaterialCommunityIcons name="cellphone" size={40} color={Colors.dark.textMuted} />
                <Text style={styles.emptyTitle}>No applications yet</Text>
                <Text style={styles.emptyDesc}>
                  {isAdmin ? "Tap + to add your first application" : "Applications will appear here"}
                </Text>
              </View>
            )
          }
        />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={item => item.id.toString()}
          contentContainerStyle={[
            styles.listContent,
            {
              paddingTop: Platform.OS === "web" ? 16 : insets.top + 16,
              paddingBottom: Platform.OS === "web" ? 20 + 64 : insets.bottom + 100,
            },
          ]}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={headerComponent}
          renderItem={({ item }) => (
            <ProductCard
              product={item}
              onBuy={() => handleBuy(item)}
              onAddToCart={() => handleAddToCart(item)}
              inCart={isInCart(item.id)}
              onPress={() => router.push(`/product/${item.id}` as any)}
            />
          )}
          ListEmptyComponent={
            isLoading ? (
              <View>
                {[1, 2, 3].map(i => <ProductCardSkeleton key={i} />)}
              </View>
            ) : (
              <View style={styles.empty}>
                <Feather name="package" size={40} color={Colors.dark.textMuted} />
                <Text style={styles.emptyTitle}>No products found</Text>
                <Text style={styles.emptyDesc}>Try adjusting your filters</Text>
              </View>
            )
          }
        />
      )}

      {isAdmin && showApps && (
        <Pressable
          style={[styles.fab, { bottom: Platform.OS === "web" ? 64 + 20 : insets.bottom + 100 }]}
          onPress={() => setShowUploadApp(true)}
        >
          <LinearGradient colors={[Colors.dark.neonPurple, Colors.dark.neonPink]} style={styles.fabGrad}>
            <Ionicons name="add" size={26} color="#fff" />
          </LinearGradient>
        </Pressable>
      )}

      <UploadAppModal
        visible={showUploadApp}
        onClose={() => setShowUploadApp(false)}
        onUploaded={() => queryClient.invalidateQueries({ queryKey: ["applications"] })}
        token={token || ""}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  listContent: { paddingHorizontal: 20 },
  pageHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  pageTitle: { fontSize: 28, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  pageSubtitle: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 2 },
  sortBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Colors.dark.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  sortBtnActive: { borderColor: Colors.dark.neonCyan + "60", backgroundColor: Colors.dark.neonCyan + "10" },
  sortBtnText: { fontSize: 12, color: Colors.dark.neonCyan, fontFamily: "Inter_500Medium" },
  searchWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    paddingHorizontal: 14,
    height: 48,
    gap: 10,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    color: Colors.dark.text,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  categories: { paddingBottom: 16, gap: 8 },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: Colors.dark.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  catChipText: { fontSize: 13, color: Colors.dark.textMuted, fontFamily: "Inter_500Medium" },
  productCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
    gap: 8,
  },
  productImageWrapper: {
    marginHorizontal: -16,
    marginTop: -16,
    height: 140,
    position: "relative",
    marginBottom: 4,
  },
  productImage: {
    width: "100%",
    height: "100%",
  },
  productImageGradient: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  categoryChipText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  productName: { fontSize: 16, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  productDesc: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", lineHeight: 20 },
  priceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 4 },
  productPrice: { fontSize: 20, fontFamily: "Inter_700Bold", color: Colors.dark.neonCyan },
  discountRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  originalPrice: { fontSize: 13, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", textDecorationLine: "line-through" },
  discountBadge: { backgroundColor: Colors.dark.neonGreen + "20", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  discountText: { fontSize: 10, color: Colors.dark.neonGreen, fontFamily: "Inter_700Bold" },
  actionBtns: { flexDirection: "row", gap: 8, alignItems: "center" },
  cartBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.dark.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    alignItems: "center",
    justifyContent: "center",
  },
  cartBtnActive: { borderColor: Colors.dark.neonGreen + "60", backgroundColor: Colors.dark.neonGreen + "10" },
  buyBtn: { borderRadius: 12, overflow: "hidden" },
  buyBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  buyBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#000" },
  empty: { alignItems: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  emptyDesc: { fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", textAlign: "center" },
  fab: { position: "absolute", right: 20 },
  fabGrad: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", elevation: 8 },
});
