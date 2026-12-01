import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  Modal,
  Platform,
  ActivityIndicator,
} from "react-native";
import { webSafeAlert, webSafeConfirm } from "@/utils/alert";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons, Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/context/auth";
import Colors from "@/constants/colors";

import { API_BASE } from "@/utils/apiBase";
const CATEGORIES = ["Software", "Applications", "XML", "Assets", "Files", "Others"];

interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  discount: number;
  category: string;
  imageUrl: string | null;
}

interface AppUser {
  id: number;
  username: string;
  email: string;
  name: string;
  role: string;
  profilePhoto: string | null;
  createdAt: string;
}

interface AdminReel {
  id: number;
  instagramUrl: string;
  caption: string;
  uploadedBy: string;
  uploadedByName: string;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
}

function StatCard({ label, value, icon, color, delay }: any) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).springify()} style={[styles.statCard, { borderColor: color + "30" }]}>
      <LinearGradient colors={[color + "15", "transparent"]} style={StyleSheet.absoluteFill} borderRadius={16} />
      <View style={[styles.statIcon, { backgroundColor: color + "20" }]}>
        <Feather name={icon} size={20} color={color} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Animated.View>
  );
}

function ProductForm({
  initial,
  onSave,
  onClose,
  loading,
}: {
  initial?: Product | null;
  onSave: (data: any) => void;
  onClose: () => void;
  loading: boolean;
}) {
  const [form, setForm] = useState({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    price: initial?.price?.toString() ?? "",
    discount: initial?.discount?.toString() ?? "0",
    category: initial?.category ?? "Software",
    imageUrl: initial?.imageUrl ?? null as string | null,
  });

  const [uploading, setUploading] = useState(false);
  const [resolvedPreviewUrl, setResolvedPreviewUrl] = useState<string | null>(null);

  React.useEffect(() => {
    if (!form.imageUrl) { setResolvedPreviewUrl(null); return; }
    if (form.imageUrl.startsWith("http") || form.imageUrl.startsWith("data:")) {
      setResolvedPreviewUrl(form.imageUrl);
    } else if (form.imageUrl.startsWith("/objects/")) {
      fetch(`${API_BASE}/api/storage/resolve-url?path=${encodeURIComponent(form.imageUrl)}`)
        .then(r => { if (!r.ok) throw new Error(); return r.json(); })
        .then(d => setResolvedPreviewUrl(d.url || null)).catch(() => setResolvedPreviewUrl(null));
    } else {
      setResolvedPreviewUrl(form.imageUrl);
    }
  }, [form.imageUrl]);

  const pickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { webSafeAlert("Permission needed", "Allow photo access to upload a product image"); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.7,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      const asset = result.assets[0];
      setUploading(true);
      try {
        const reqRes = await fetch(`${API_BASE}/api/storage/uploads/request-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: asset.fileName || "product.jpg", contentType: asset.mimeType || "image/jpeg" }),
        });
        if (!reqRes.ok) throw new Error("Failed to get upload URL");
        const { uploadURL, objectPath } = await reqRes.json();

        const blob = await fetch(asset.uri).then(r => r.blob());
        const putRes = await fetch(uploadURL, { method: "PUT", body: blob, headers: { "Content-Type": asset.mimeType || "image/jpeg" } });
        if (!putRes.ok) throw new Error("Failed to upload image");

        setForm(f => ({ ...f, imageUrl: objectPath }));
      } catch (e: any) {
        webSafeAlert("Upload Failed", e.message || "Could not upload product image");
      } finally {
        setUploading(false);
      }
    }
  };

  const removeImage = () => setForm(f => ({ ...f, imageUrl: null }));

  return (
    <View style={styles.modalOverlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View entering={FadeInDown.springify()} style={styles.modal}>
        <LinearGradient
          colors={[Colors.dark.surfaceElevated, Colors.dark.surface]}
          style={StyleSheet.absoluteFill}
          borderRadius={24}
        />
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{initial ? "Edit Product" : "Add Product"}</Text>
          <Pressable onPress={onClose}>
            <Feather name="x" size={22} color={Colors.dark.textSecondary} />
          </Pressable>
        </View>

        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={styles.formField}>
            <Text style={styles.fieldLabel}>Product Image</Text>
            {uploading ? (
              <View style={[styles.imagePickerBtn, { justifyContent: "center", alignItems: "center" }]}>
                <LinearGradient
                  colors={[Colors.dark.neonCyan + "10", Colors.dark.neonPurple + "10"]}
                  style={StyleSheet.absoluteFill}
                  borderRadius={12}
                />
                <ActivityIndicator size="large" color={Colors.dark.neonCyan} />
                <Text style={[styles.imagePickerText, { marginTop: 8 }]}>Uploading...</Text>
              </View>
            ) : form.imageUrl ? (
              <View style={styles.imagePreviewWrapper}>
                <Image source={{ uri: resolvedPreviewUrl || form.imageUrl }} style={styles.imagePreview} contentFit="cover" />
                <LinearGradient colors={["transparent", "rgba(0,0,0,0.7)"]} style={styles.imagePreviewOverlay} />
                <Pressable style={styles.removeImageBtn} onPress={removeImage}>
                  <Feather name="trash-2" size={14} color="#fff" />
                  <Text style={styles.removeImageText}>Remove</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable style={styles.imagePickerBtn} onPress={pickImage}>
                <LinearGradient
                  colors={[Colors.dark.neonCyan + "10", Colors.dark.neonPurple + "10"]}
                  style={StyleSheet.absoluteFill}
                  borderRadius={12}
                />
                <MaterialCommunityIcons name="image-plus" size={24} color={Colors.dark.neonCyan} />
                <Text style={styles.imagePickerText}>Add Product Image</Text>
                <Text style={styles.imagePickerSub}>Tap to choose from gallery</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.formField}>
            <Text style={styles.fieldLabel}>Product Name</Text>
            <TextInput
              style={styles.fieldInput}
              placeholder="Enter name"
              placeholderTextColor={Colors.dark.textMuted}
              value={form.name}
              onChangeText={v => setForm(f => ({ ...f, name: v }))}
            />
          </View>
          <View style={styles.formField}>
            <Text style={styles.fieldLabel}>Description</Text>
            <TextInput
              style={[styles.fieldInput, styles.textArea]}
              placeholder="Enter description"
              placeholderTextColor={Colors.dark.textMuted}
              value={form.description}
              onChangeText={v => setForm(f => ({ ...f, description: v }))}
              multiline
              numberOfLines={4}
            />
          </View>
          <View style={styles.priceRow}>
            <View style={[styles.formField, { flex: 1 }]}>
              <Text style={styles.fieldLabel}>Price (₹)</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="0"
                placeholderTextColor={Colors.dark.textMuted}
                value={form.price}
                onChangeText={v => setForm(f => ({ ...f, price: v }))}
                keyboardType="numeric"
              />
            </View>
            <View style={[styles.formField, { flex: 1 }]}>
              <Text style={styles.fieldLabel}>Discount (%)</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="0"
                placeholderTextColor={Colors.dark.textMuted}
                value={form.discount}
                onChangeText={v => setForm(f => ({ ...f, discount: v }))}
                keyboardType="numeric"
              />
            </View>
          </View>
          <View style={styles.formField}>
            <Text style={styles.fieldLabel}>Category</Text>
            <View style={styles.catRow}>
              {CATEGORIES.map(cat => (
                <Pressable
                  key={cat}
                  style={[styles.catPill, form.category === cat && styles.catPillActive]}
                  onPress={() => setForm(f => ({ ...f, category: cat }))}
                >
                  <Text style={[styles.catPillText, form.category === cat && styles.catPillTextActive]}>
                    {cat}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <Pressable
            style={({ pressed }) => [styles.saveBtn, { opacity: loading || uploading || pressed ? 0.7 : 1 }]}
            onPress={() => onSave({
              ...form,
              price: parseFloat(form.price),
              discount: parseFloat(form.discount || "0"),
              imageUrl: form.imageUrl,
            })}
            disabled={loading || uploading}
          >
            <LinearGradient
              colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.saveBtnGrad}
            >
              <Feather name={loading ? "loader" : "check"} size={18} color="#000" />
              <Text style={styles.saveBtnText}>{initial ? "Update" : "Add"} Product</Text>
            </LinearGradient>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </View>
  );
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

export default function AdminScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editProduct, setEditProduct] = useState<Product | null>(null);

  if (user?.role !== "admin") {
    return (
      <View style={styles.unauthorized}>
        <Feather name="shield-off" size={48} color={Colors.dark.error} />
        <Text style={styles.unauthorizedText}>Access Denied</Text>
      </View>
    );
  }

  const { data: stats } = useQuery<any>({
    queryKey: ["adminStats"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/admin/stats`);
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: products, isLoading: loadingProducts } = useQuery<Product[]>({
    queryKey: ["products"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/products`);
      return res.json();
    },
  });

  const { data: appUsers, isLoading: loadingUsers } = useQuery<AppUser[]>({
    queryKey: ["adminUsers"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/admin/users`);
      return res.json();
    },
    refetchInterval: 30000,
  });

  const { data: reels, isLoading: loadingReels } = useQuery<AdminReel[]>({
    queryKey: ["reels"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/reels`);
      return res.json();
    },
  });

  const { data: videos } = useQuery<any[]>({
    queryKey: ["videos"],
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/videos`);
      return res.json();
    },
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await fetch(`${API_BASE}/api/products`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create product");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
      setShowForm(false);
    },
    onError: (err: any) => {
      webSafeAlert("Error", err.message || "Failed to create product");
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: any }) => {
      const res = await fetch(`${API_BASE}/api/products/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to update product");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      setShowForm(false);
      setEditProduct(null);
    },
    onError: (err: any) => {
      webSafeAlert("Error", err.message || "Failed to update product");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`${API_BASE}/api/products/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete product");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
    },
    onError: (err: any) => {
      webSafeAlert("Error", err.message || "Failed to delete product");
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`${API_BASE}/api/admin/users/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete user");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["adminUsers"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
    },
    onError: (err: any) => {
      webSafeAlert("Error", err.message || "Failed to delete user");
    },
  });

  const deleteReelMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`${API_BASE}/api/reels/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete reel");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reels"] }),
    onError: (err: any) => {
      webSafeAlert("Error", err.message || "Failed to delete reel");
    },
  });

  const deleteVideoMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`${API_BASE}/api/videos/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete video");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["videos"] }),
    onError: (err: any) => {
      webSafeAlert("Error", err.message || "Failed to delete video");
    },
  });

  const handleSave = (data: any) => {
    if (editProduct) {
      updateMutation.mutate({ id: editProduct.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const handleDeleteProduct = (product: Product) => {
    webSafeConfirm("Delete Product", `Delete "${product.name}"?`, () => deleteMutation.mutate(product.id));
  };

  const handleDeleteUser = (u: AppUser) => {
    webSafeConfirm("Delete User", `Remove "${u.name}" (@${u.username})? This cannot be undone.`, () => deleteUserMutation.mutate(u.id));
  };

  const handleDeleteReel = (reel: AdminReel) => {
    webSafeConfirm("Delete Reel", "Remove this reel from the feed?", () => deleteReelMutation.mutate(reel.id));
  };

  const handleDeleteVideo = (v: any) => {
    webSafeConfirm("Delete Video", `Remove "${v.title}"?`, () => deleteVideoMutation.mutate(v.id));
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={[Colors.dark.background, Colors.dark.gradientEnd, Colors.dark.background]} style={StyleSheet.absoluteFill} />

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          {
            paddingTop: Platform.OS === "web" ? 16 : insets.top + 16,
            paddingBottom: Platform.OS === "web" ? 20 + 64 : insets.bottom + 100,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeInDown.delay(50).springify()} style={styles.pageHeader}>
          <View style={styles.adminBadge}>
            <MaterialCommunityIcons name="shield-crown" size={16} color={Colors.dark.neonPurple} />
            <Text style={styles.adminBadgeText}>Admin Panel</Text>
          </View>
          <Text style={styles.pageTitle}>Dashboard</Text>
          <Text style={styles.pageSubtitle}>Full control over your app</Text>
        </Animated.View>

        <View style={styles.statsGrid}>
          <StatCard label="Users" value={stats?.totalUsers ?? 0} icon="users" color={Colors.dark.neonCyan} delay={100} />
          <StatCard label="Products" value={products?.length ?? 0} icon="package" color={Colors.dark.neonPurple} delay={150} />
          <StatCard label="Reels" value={reels?.length ?? 0} icon="play-circle" color={Colors.dark.neonPink} delay={175} />
          <StatCard label="Videos" value={videos?.length ?? 0} icon="film" color={Colors.dark.neonGreen} delay={200} />
        </View>

        <Animated.View entering={FadeInDown.delay(250).springify()} style={styles.chartCard}>
          <LinearGradient colors={[Colors.dark.neonPurple + "10", "transparent"]} style={StyleSheet.absoluteFill} borderRadius={20} />
          <Text style={styles.chartTitle}>Activity Overview</Text>
          <View style={styles.chartBars}>
            {(stats?.recentActivity ?? []).map((item: any, i: number) => {
              const maxVal = Math.max(...(stats?.recentActivity ?? []).map((a: any) => a.count), 1);
              const height = Math.max((item.count / maxVal) * 80, 8);
              const colors = [Colors.dark.neonCyan, Colors.dark.neonPurple, Colors.dark.neonPink];
              return (
                <View key={item.label} style={styles.barItem}>
                  <View style={styles.barWrapper}>
                    <LinearGradient
                      colors={[colors[i % 3], colors[i % 3] + "60"]}
                      style={[styles.bar, { height }]}
                    />
                  </View>
                  <Text style={styles.barLabel}>{item.label}</Text>
                  <Text style={[styles.barValue, { color: colors[i % 3] }]}>{item.count}</Text>
                </View>
              );
            })}
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(300).springify()} style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={[styles.sectionIconBg, { backgroundColor: Colors.dark.neonCyan + "20" }]}>
                <Feather name="package" size={16} color={Colors.dark.neonCyan} />
              </View>
              <Text style={styles.sectionTitle}>Products ({products?.length ?? 0})</Text>
            </View>
            <Pressable
              style={styles.addBtn}
              onPress={() => { setEditProduct(null); setShowForm(true); }}
            >
              <LinearGradient
                colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.addBtnGrad}
              >
                <Feather name="plus" size={16} color="#000" />
                <Text style={styles.addBtnText}>Add</Text>
              </LinearGradient>
            </Pressable>
          </View>

          {(products ?? []).map((product, i) => (
            <Animated.View
              key={product.id}
              entering={FadeInDown.delay(350 + i * 40).springify()}
              style={styles.itemRow}
            >
              {product.imageUrl ? (
                <Image
                  source={{ uri: product.imageUrl }}
                  style={styles.productThumb}
                  contentFit="cover"
                />
              ) : (
                <View style={[styles.productThumb, { backgroundColor: Colors.dark.neonCyan + "15", alignItems: "center", justifyContent: "center" }]}>
                  <Feather name="package" size={14} color={Colors.dark.neonCyan} />
                </View>
              )}
              <View style={styles.itemInfo}>
                <Text style={styles.itemName} numberOfLines={1}>{product.name}</Text>
                <View style={styles.itemMeta}>
                  <Text style={styles.itemSub}>{product.category}</Text>
                  <Text style={[styles.itemSub, { color: Colors.dark.neonCyan }]}>₹{product.price}</Text>
                  {product.discount > 0 && (
                    <View style={styles.discountPill}>
                      <Text style={styles.discountPillText}>{product.discount}% off</Text>
                    </View>
                  )}
                </View>
              </View>
              <View style={styles.itemActions}>
                <Pressable
                  style={styles.editBtn}
                  onPress={() => { setEditProduct(product); setShowForm(true); }}
                >
                  <Feather name="edit-2" size={14} color={Colors.dark.neonCyan} />
                </Pressable>
                <Pressable
                  style={styles.deleteBtn}
                  onPress={() => handleDeleteProduct(product)}
                >
                  <Feather name="trash-2" size={14} color={Colors.dark.error} />
                </Pressable>
              </View>
            </Animated.View>
          ))}

          {!loadingProducts && !products?.length && (
            <View style={styles.emptySection}>
              <Feather name="package" size={28} color={Colors.dark.textMuted} />
              <Text style={styles.emptyText}>No products yet</Text>
            </View>
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(400).springify()} style={[styles.section, { marginTop: 16 }]}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={[styles.sectionIconBg, { backgroundColor: Colors.dark.neonPurple + "20" }]}>
                <Feather name="users" size={16} color={Colors.dark.neonPurple} />
              </View>
              <Text style={styles.sectionTitle}>Users ({appUsers?.length ?? 0})</Text>
            </View>
            <Text style={styles.sectionNote}>Registered Clients</Text>
          </View>

          {loadingUsers ? (
            <View style={styles.emptySection}>
              <Feather name="loader" size={20} color={Colors.dark.textMuted} />
            </View>
          ) : (appUsers ?? []).length === 0 ? (
            <View style={styles.emptySection}>
              <Feather name="user-x" size={28} color={Colors.dark.textMuted} />
              <Text style={styles.emptyText}>No clients yet</Text>
            </View>
          ) : (
            (appUsers ?? []).map((u, i) => (
              <Animated.View
                key={u.id}
                entering={FadeInDown.delay(450 + i * 35).springify()}
                style={styles.itemRow}
              >
                <View style={[styles.userAvatar, { backgroundColor: Colors.dark.neonPurple + "20" }]}>
                  {u.profilePhoto ? (
                    <Image source={{ uri: u.profilePhoto }} style={{ width: 38, height: 38, borderRadius: 19 }} contentFit="cover" />
                  ) : (
                    <Text style={{ fontSize: 15, fontFamily: "Inter_700Bold", color: Colors.dark.neonPurple }}>
                      {u.name[0]?.toUpperCase()}
                    </Text>
                  )}
                </View>
                <View style={styles.itemInfo}>
                  <Text style={styles.itemName} numberOfLines={1}>{u.name}</Text>
                  <View style={styles.itemMeta}>
                    <Text style={styles.itemSub}>@{u.username}</Text>
                    <Text style={[styles.itemSub, { color: Colors.dark.textMuted }]}>{u.email}</Text>
                  </View>
                </View>
                <Pressable style={styles.deleteBtn} onPress={() => handleDeleteUser(u)}>
                  <Feather name="trash-2" size={14} color={Colors.dark.error} />
                </Pressable>
              </Animated.View>
            ))
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(500).springify()} style={[styles.section, { marginTop: 16 }]}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={[styles.sectionIconBg, { backgroundColor: Colors.dark.neonPink + "20" }]}>
                <Ionicons name="play-circle-outline" size={16} color={Colors.dark.neonPink} />
              </View>
              <Text style={styles.sectionTitle}>Reels ({reels?.length ?? 0})</Text>
            </View>
            <Text style={styles.sectionNote}>Feed Management</Text>
          </View>

          {loadingReels ? (
            <View style={styles.emptySection}>
              <Feather name="loader" size={20} color={Colors.dark.textMuted} />
            </View>
          ) : (reels ?? []).length === 0 ? (
            <View style={styles.emptySection}>
              <Ionicons name="play-circle-outline" size={28} color={Colors.dark.textMuted} />
              <Text style={styles.emptyText}>No reels posted yet</Text>
            </View>
          ) : (
            (reels ?? []).map((reel, i) => (
              <Animated.View
                key={reel.id}
                entering={FadeInDown.delay(550 + i * 30).springify()}
                style={styles.itemRow}
              >
                <View style={[styles.reelIconBg]}>
                  <LinearGradient colors={[Colors.dark.neonPink, Colors.dark.neonPurple]} style={styles.reelIconGrad}>
                    <Ionicons name="logo-instagram" size={14} color="#fff" />
                  </LinearGradient>
                </View>
                <View style={styles.itemInfo}>
                  <Text style={styles.itemName} numberOfLines={1}>
                    {reel.caption || "No caption"}
                  </Text>
                  <View style={styles.itemMeta}>
                    <Text style={styles.itemSub}>by {reel.uploadedByName.split(" ")[0]}</Text>
                    <View style={styles.reelStats}>
                      <Feather name="heart" size={10} color={Colors.dark.neonPink} />
                      <Text style={[styles.itemSub, { color: Colors.dark.neonPink }]}>{reel.likesCount}</Text>
                    </View>
                    <View style={styles.reelStats}>
                      <Feather name="message-circle" size={10} color={Colors.dark.textMuted} />
                      <Text style={styles.itemSub}>{reel.commentsCount}</Text>
                    </View>
                  </View>
                </View>
                <Pressable style={styles.deleteBtn} onPress={() => handleDeleteReel(reel)}>
                  <Feather name="trash-2" size={14} color={Colors.dark.error} />
                </Pressable>
              </Animated.View>
            ))
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(600).springify()} style={[styles.section, { marginTop: 16 }]}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={[styles.sectionIconBg, { backgroundColor: Colors.dark.neonGreen + "20" }]}>
                <MaterialCommunityIcons name="video-outline" size={16} color={Colors.dark.neonGreen} />
              </View>
              <Text style={styles.sectionTitle}>Videos ({videos?.length ?? 0})</Text>
            </View>
            <Text style={styles.sectionNote}>Video Library</Text>
          </View>

          {(videos ?? []).length === 0 ? (
            <View style={styles.emptySection}>
              <MaterialCommunityIcons name="video-off-outline" size={28} color={Colors.dark.textMuted} />
              <Text style={styles.emptyText}>No videos uploaded yet</Text>
            </View>
          ) : (
            (videos ?? []).map((v, i) => (
              <Animated.View
                key={v.id}
                entering={FadeInDown.delay(650 + i * 30).springify()}
                style={styles.itemRow}
              >
                <View style={styles.videoIconBg}>
                  <LinearGradient colors={[Colors.dark.neonGreen, Colors.dark.neonCyan]} style={styles.reelIconGrad}>
                    <MaterialCommunityIcons name="play" size={14} color="#000" />
                  </LinearGradient>
                </View>
                <View style={styles.itemInfo}>
                  <Text style={styles.itemName} numberOfLines={1}>{v.title}</Text>
                  <View style={styles.itemMeta}>
                    <Text style={styles.itemSub}>by {v.uploadedByName.split(" ")[0]}</Text>
                    {v.description ? (
                      <Text style={styles.itemSub} numberOfLines={1}>{v.description}</Text>
                    ) : null}
                  </View>
                </View>
                <Pressable style={styles.deleteBtn} onPress={() => handleDeleteVideo(v)}>
                  <Feather name="trash-2" size={14} color={Colors.dark.error} />
                </Pressable>
              </Animated.View>
            ))
          )}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(700).springify()} style={[styles.appInfoCard, { marginTop: 16 }]}>
          <LinearGradient
            colors={[Colors.dark.neonCyan + "10", Colors.dark.neonPurple + "10"]}
            style={StyleSheet.absoluteFill}
            borderRadius={20}
          />
          <View style={styles.appInfoHeader}>
            <MaterialCommunityIcons name="information-outline" size={18} color={Colors.dark.neonCyan} />
            <Text style={styles.appInfoTitle}>App Info</Text>
          </View>
          <View style={styles.appInfoRow}>
            <Text style={styles.appInfoLabel}>App Name</Text>
            <Text style={styles.appInfoValue}>KS Team</Text>
          </View>
          <View style={styles.appInfoRow}>
            <Text style={styles.appInfoLabel}>WhatsApp</Text>
            <Text style={styles.appInfoValue}>+91 6367689041</Text>
          </View>
          <View style={styles.appInfoRow}>
            <Text style={styles.appInfoLabel}>Admin Team</Text>
            <Text style={styles.appInfoValue}>Himanshu · Ashish · Aarush</Text>
          </View>
          <View style={styles.appInfoRow}>
            <Text style={styles.appInfoLabel}>Total Content</Text>
            <Text style={[styles.appInfoValue, { color: Colors.dark.neonCyan }]}>
              {(products?.length ?? 0) + (reels?.length ?? 0) + (videos?.length ?? 0)} items
            </Text>
          </View>
        </Animated.View>
      </ScrollView>

      {showForm && (
        <Modal transparent visible animationType="slide">
          <ProductForm
            initial={editProduct}
            onSave={handleSave}
            onClose={() => { setShowForm(false); setEditProduct(null); }}
            loading={createMutation.isPending || updateMutation.isPending}
          />
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  scroll: { padding: 20 },
  unauthorized: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, backgroundColor: Colors.dark.background },
  unauthorizedText: { fontSize: 20, fontFamily: "Inter_600SemiBold", color: Colors.dark.error },
  pageHeader: { marginBottom: 24 },
  adminBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.dark.neonPurple + "20",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 20,
    alignSelf: "flex-start",
    marginBottom: 8,
    borderWidth: 1,
    borderColor: Colors.dark.neonPurple + "40",
  },
  adminBadgeText: { fontSize: 12, color: Colors.dark.neonPurple, fontFamily: "Inter_600SemiBold" },
  pageTitle: { fontSize: 28, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  pageSubtitle: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 4 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 20 },
  statCard: {
    width: "47.5%",
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    overflow: "hidden",
    gap: 6,
  },
  statIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: { fontSize: 22, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  statLabel: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  chartCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 20,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
  },
  chartTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: Colors.dark.text, marginBottom: 16 },
  chartBars: { flexDirection: "row", gap: 24, alignItems: "flex-end", height: 120 },
  barItem: { flex: 1, alignItems: "center", gap: 6 },
  barWrapper: { width: "100%", alignItems: "center", justifyContent: "flex-end", height: 80 },
  bar: { width: "60%", borderRadius: 8 },
  barLabel: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_500Medium" },
  barValue: { fontSize: 14, fontFamily: "Inter_700Bold" },
  section: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    gap: 4,
  },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionIconBg: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  sectionTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  sectionNote: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  addBtn: { borderRadius: 10, overflow: "hidden" },
  addBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  addBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#000" },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.dark.border + "60",
  },
  productThumb: {
    width: 38,
    height: 38,
    borderRadius: 10,
    flexShrink: 0,
    overflow: "hidden",
  },
  itemInfo: { flex: 1 },
  itemName: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  itemMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" },
  itemSub: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  itemActions: { flexDirection: "row", gap: 6 },
  discountPill: {
    backgroundColor: Colors.dark.neonGreen + "20",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  discountPillText: { fontSize: 10, color: Colors.dark.neonGreen, fontFamily: "Inter_600SemiBold" },
  editBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: Colors.dark.neonCyan + "15",
    alignItems: "center",
    justifyContent: "center",
  },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: Colors.dark.error + "15",
    alignItems: "center",
    justifyContent: "center",
  },
  userAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    overflow: "hidden",
  },
  reelIconBg: { width: 38, height: 38, borderRadius: 10, overflow: "hidden", flexShrink: 0 },
  videoIconBg: { width: 38, height: 38, borderRadius: 10, overflow: "hidden", flexShrink: 0 },
  reelIconGrad: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center" },
  reelStats: { flexDirection: "row", alignItems: "center", gap: 3 },
  emptySection: { alignItems: "center", gap: 6, paddingVertical: 20 },
  emptyText: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  appInfoCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
    gap: 12,
  },
  appInfoHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  appInfoTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  appInfoRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  appInfoLabel: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  appInfoValue: { fontSize: 12, color: Colors.dark.textSecondary, fontFamily: "Inter_600SemiBold" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  modal: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    overflow: "hidden",
    maxHeight: "95%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  modalTitle: { fontSize: 20, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  formField: { gap: 8, marginBottom: 16 },
  fieldLabel: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_500Medium" },
  fieldInput: {
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.dark.text,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
  },
  textArea: { height: 100, textAlignVertical: "top", paddingTop: 12 },
  imagePickerBtn: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.dark.neonCyan + "30",
    borderStyle: "dashed",
    paddingVertical: 24,
    alignItems: "center",
    gap: 6,
    overflow: "hidden",
  },
  imagePickerText: { fontSize: 14, color: Colors.dark.neonCyan, fontFamily: "Inter_600SemiBold" },
  imagePickerSub: { fontSize: 11, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular" },
  imagePreviewWrapper: {
    borderRadius: 12,
    overflow: "hidden",
    height: 160,
    position: "relative",
  },
  imagePreview: { width: "100%", height: "100%" },
  imagePreviewOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
  },
  removeImageBtn: {
    position: "absolute",
    bottom: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: Colors.dark.error + "CC",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  removeImageText: { fontSize: 12, color: "#fff", fontFamily: "Inter_600SemiBold" },
  priceRow: { flexDirection: "row", gap: 12 },
  catRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  catPill: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: Colors.dark.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  catPillActive: { backgroundColor: Colors.dark.neonCyan + "20", borderColor: Colors.dark.neonCyan },
  catPillText: { fontSize: 13, color: Colors.dark.textMuted, fontFamily: "Inter_500Medium" },
  catPillTextActive: { color: Colors.dark.neonCyan },
  saveBtn: { borderRadius: 14, overflow: "hidden", marginTop: 8 },
  saveBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 16,
  },
  saveBtnText: { fontSize: 16, fontFamily: "Inter_700Bold", color: "#000" },
});
