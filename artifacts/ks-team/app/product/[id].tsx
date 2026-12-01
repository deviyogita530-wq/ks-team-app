import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Linking,
  ActivityIndicator,
  Platform,
} from "react-native";
import { webSafeAlert } from "@/utils/alert";
import { useLocalSearchParams, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons, Ionicons } from "@expo/vector-icons";
import ShimmerLoader from "@/components/ShimmerLoader";
import { resolveStorageUrl, resolveStorageUrlSync } from "@/utils/resolveStorageUrl";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import Colors from "@/constants/colors";
import { useAuth } from "@/context/auth";
import { useCart } from "@/context/cart";

import { API_BASE } from "@/utils/apiBase";

const CATEGORY_COLORS: Record<string, string> = {
  Software: Colors.dark.neonCyan,
  Applications: Colors.dark.neonPurple,
  XML: Colors.dark.neonGreen,
  Assets: Colors.dark.neonPink,
  Files: "#FF8C00",
  Others: Colors.dark.textSecondary,
};

const CATEGORY_ICONS: Record<string, string> = {
  Software: "code-braces",
  Applications: "cellphone",
  XML: "file-code",
  Assets: "image-multiple",
  Files: "folder",
  Others: "dots-horizontal",
};

interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  discount: number;
  category: string;
  imageUrl?: string | null;
}

interface RatingData {
  average: number;
  count: number;
  userRating: number;
}

function StarRow({ rating, interactive, onRate }: { rating: number; interactive?: boolean; onRate?: (r: number) => void }) {
  return (
    <View style={styles.starRow}>
      {[1, 2, 3, 4, 5].map(star => (
        <Pressable key={star} onPress={() => interactive && onRate?.(star)} disabled={!interactive}>
          <Ionicons
            name={star <= Math.round(rating) ? "star" : "star-outline"}
            size={interactive ? 32 : 18}
            color={star <= Math.round(rating) ? "#FFD700" : Colors.dark.textMuted}
          />
        </Pressable>
      ))}
    </View>
  );
}

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { addToCart, isInCart } = useCart();

  const [product, setProduct] = useState<Product | null>(null);
  const [ratingData, setRatingData] = useState<RatingData>({ average: 0, count: 0, userRating: 0 });
  const [loadingProduct, setLoadingProduct] = useState(true);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [addedToCart, setAddedToCart] = useState(false);
  const [resolvedImageUrl, setResolvedImageUrl] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    if (!product?.imageUrl) { setResolvedImageUrl(null); return; }
    let cancelled = false;
    setResolvedImageUrl(resolveStorageUrlSync(product.imageUrl));
    resolveStorageUrl(product.imageUrl).then(url => { if (!cancelled) setResolvedImageUrl(url); });
    return () => { cancelled = true; };
  }, [product?.imageUrl]);

  useEffect(() => {
    fetchProduct();
    fetchRating();
  }, [id]);

  const fetchProduct = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/products/${id}`);
      const data = await res.json();
      setProduct(data);
    } catch {
    } finally {
      setLoadingProduct(false);
    }
  };

  const fetchRating = async () => {
    if (!id) return;
    const url = user
      ? `${API_BASE}/api/products/${id}/rating?userId=${user.id}`
      : `${API_BASE}/api/products/${id}/rating`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      setRatingData(data);
    } catch {}
  };

  const handleRate = async (rating: number) => {
    if (!user) { webSafeAlert("Login Required", "Please login to rate products"); return; }
    if (!id) return;
    setSubmittingRating(true);
    try {
      const res = await fetch(`${API_BASE}/api/products/${id}/rate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: user.id, rating }),
      });
      const data = await res.json();
      setRatingData(data);
      webSafeAlert("Thanks!", "Your rating has been submitted.");
    } catch {
      webSafeAlert("Error", "Failed to submit rating");
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleBuy = () => {
    if (!product) return;
    const discounted = product.price * (1 - product.discount / 100);
    const msg = encodeURIComponent(
      `Hi! I want to buy "${product.name}" (${product.category})\n\nPrice: ₹${discounted.toFixed(0)}${product.discount > 0 ? ` (${product.discount}% off from ₹${product.price})` : ""}\n\nPlease share payment details.`
    );
    Linking.openURL(`https://wa.me/916367689041?text=${msg}`);
  };

  const handleAddToCart = () => {
    if (!user) { webSafeAlert("Login Required", "Please login to add items to cart"); return; }
    if (!product) return;
    addToCart(user.id, product);
    setAddedToCart(true);
    setTimeout(() => setAddedToCart(false), 2000);
  };

  if (loadingProduct) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <LinearGradient colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]} style={StyleSheet.absoluteFill} />
        <ActivityIndicator size="large" color={Colors.dark.neonCyan} />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={[styles.container, { alignItems: "center", justifyContent: "center" }]}>
        <LinearGradient colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]} style={StyleSheet.absoluteFill} />
        <Text style={{ color: Colors.dark.text, fontFamily: "Inter_600SemiBold", fontSize: 16 }}>Product not found</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ color: Colors.dark.neonCyan, fontFamily: "Inter_600SemiBold" }}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const catColor = CATEGORY_COLORS[product.category] || Colors.dark.neonCyan;
  const discountedPrice = product.price * (1 - product.discount / 100);
  const inCartNow = isInCart(product.id);

  return (
    <View style={[styles.container, { paddingTop: Platform.OS === "web" ? 0 : insets.top }]}>
      <LinearGradient colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]} style={StyleSheet.absoluteFill} />
      <View style={[styles.topGlow, { backgroundColor: catColor + "10" }]} pointerEvents="none" />

      <View style={styles.navBar}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Feather name="arrow-left" size={20} color={Colors.dark.text} />
        </Pressable>
        <Text style={styles.navTitle} numberOfLines={1}>{product.category}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeInDown.delay(50).springify()}>
          {resolvedImageUrl && !imageFailed ? (
            <View style={styles.productImageBox}>
              <ShimmerLoader width="100%" height={220} borderRadius={20} style={{ position: "absolute", top: 0, left: 0, right: 0 }} />
              <Image
                source={{ uri: resolvedImageUrl }}
                style={styles.productImageFull}
                contentFit="cover"
                transition={200}
                onError={() => setImageFailed(true)}
                recyclingKey={resolvedImageUrl}
              />
              <LinearGradient
                colors={["transparent", Colors.dark.background + "CC"]}
                style={styles.productImageGradient}
              />
              <View style={[styles.catBadge, { backgroundColor: catColor + "CC", borderColor: catColor, position: "absolute", bottom: 12, left: 12 }]}>
                <MaterialCommunityIcons name={(CATEGORY_ICONS[product.category] || "package") as any} size={12} color="#fff" />
                <Text style={[styles.catBadgeText, { color: "#fff" }]}>{product.category}</Text>
              </View>
            </View>
          ) : (
            <LinearGradient
              colors={[catColor + "25", catColor + "08"]}
              style={styles.productIconBox}
            >
              <MaterialCommunityIcons
                name={(CATEGORY_ICONS[product.category] || "package") as any}
                size={56}
                color={catColor}
              />
            </LinearGradient>
          )}

          {!resolvedImageUrl && (
            <View style={[styles.catBadge, { backgroundColor: catColor + "20", borderColor: catColor + "50" }]}>
              <Text style={[styles.catBadgeText, { color: catColor }]}>{product.category}</Text>
            </View>
          )}

          <Text style={styles.productName}>{product.name}</Text>

          <View style={styles.ratingDisplay}>
            <StarRow rating={ratingData.average} />
            <Text style={styles.ratingText}>
              {ratingData.average > 0 ? ratingData.average.toFixed(1) : "No ratings"}
              {ratingData.count > 0 ? ` (${ratingData.count} ${ratingData.count === 1 ? "review" : "reviews"})` : ""}
            </Text>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(150).springify()} style={styles.priceCard}>
          <LinearGradient
            colors={[catColor + "12", "transparent"]}
            style={StyleSheet.absoluteFill}
            borderRadius={20}
          />
          <View style={styles.priceRow}>
            <View>
              <Text style={[styles.currentPrice, { color: catColor }]}>₹{discountedPrice.toFixed(0)}</Text>
              {product.discount > 0 && (
                <View style={styles.discountRow}>
                  <Text style={styles.originalPrice}>₹{product.price.toFixed(0)}</Text>
                  <View style={styles.discountBadge}>
                    <Text style={styles.discountText}>{product.discount}% OFF</Text>
                  </View>
                </View>
              )}
            </View>
            {product.discount > 0 && (
              <View style={styles.savingBadge}>
                <Text style={styles.savingText}>Save ₹{(product.price - discountedPrice).toFixed(0)}</Text>
              </View>
            )}
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(200).springify()} style={styles.descCard}>
          <Text style={styles.sectionLabel}>About this product</Text>
          <Text style={styles.description}>{product.description}</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(300).springify()} style={styles.ratingCard}>
          <Text style={styles.sectionLabel}>Rate this product</Text>
          {ratingData.userRating > 0 && (
            <Text style={styles.yourRatingLabel}>Your rating: {ratingData.userRating}/5</Text>
          )}
          {submittingRating ? (
            <ActivityIndicator color={Colors.dark.neonCyan} style={{ marginVertical: 8 }} />
          ) : (
            <StarRow rating={ratingData.userRating} interactive onRate={handleRate} />
          )}
          <Text style={styles.ratingHint}>
            {ratingData.userRating > 0 ? "Tap to change your rating" : "Tap a star to rate"}
          </Text>
        </Animated.View>
      </ScrollView>

      <Animated.View
        entering={FadeInUp.delay(100).springify()}
        style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}
      >
        <LinearGradient
          colors={["transparent", Colors.dark.gradientStart + "EE", Colors.dark.gradientStart]}
          style={StyleSheet.absoluteFill}
        />
        <Pressable
          style={[styles.cartBtn, (inCartNow || addedToCart) && styles.cartBtnActive]}
          onPress={handleAddToCart}
        >
          <Feather
            name={inCartNow || addedToCart ? "check" : "shopping-cart"}
            size={20}
            color={inCartNow || addedToCart ? Colors.dark.neonGreen : Colors.dark.textSecondary}
          />
          <Text style={[styles.cartBtnText, (inCartNow || addedToCart) && { color: Colors.dark.neonGreen }]}>
            {inCartNow || addedToCart ? "In Cart" : "Add to Cart"}
          </Text>
        </Pressable>

        <Pressable style={styles.buyBtn} onPress={handleBuy}>
          <LinearGradient
            colors={["#25D366", "#128C7E"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.buyBtnGrad}
          >
            <MaterialCommunityIcons name="whatsapp" size={20} color="#fff" />
            <Text style={styles.buyBtnText}>Buy on WhatsApp</Text>
          </LinearGradient>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  topGlow: {
    position: "absolute",
    width: 300,
    height: 300,
    borderRadius: 150,
    top: -60,
    right: -80,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.dark.glassBackground,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  navTitle: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.textSecondary,
  },
  scroll: { paddingHorizontal: 20, paddingTop: 8, gap: 20 },
  productIconBox: {
    width: 110,
    height: 110,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
    alignSelf: "center",
  },
  productImageBox: {
    width: "100%",
    height: 220,
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 16,
    position: "relative",
  },
  productImageFull: { width: "100%", height: "100%" },
  productImageGradient: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 80,
  },
  catBadge: {
    alignSelf: "center",
    paddingVertical: 5,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  catBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  productName: {
    fontSize: 26,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
    textAlign: "center",
    lineHeight: 34,
    marginBottom: 12,
  },
  ratingDisplay: {
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  starRow: { flexDirection: "row", gap: 4 },
  ratingText: {
    fontSize: 13,
    color: Colors.dark.textMuted,
    fontFamily: "Inter_400Regular",
  },
  priceCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
  },
  priceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  currentPrice: { fontSize: 32, fontFamily: "Inter_700Bold" },
  discountRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  originalPrice: { fontSize: 16, color: Colors.dark.textMuted, textDecorationLine: "line-through", fontFamily: "Inter_400Regular" },
  discountBadge: { backgroundColor: Colors.dark.neonGreen + "20", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  discountText: { fontSize: 11, color: Colors.dark.neonGreen, fontFamily: "Inter_700Bold" },
  savingBadge: {
    backgroundColor: Colors.dark.neonGreen + "15",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.dark.neonGreen + "30",
  },
  savingText: { fontSize: 13, color: Colors.dark.neonGreen, fontFamily: "Inter_600SemiBold" },
  descCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    gap: 10,
  },
  sectionLabel: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  description: {
    fontSize: 15,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    lineHeight: 24,
  },
  ratingCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    gap: 12,
    alignItems: "flex-start",
  },
  yourRatingLabel: {
    fontSize: 13,
    color: "#FFD700",
    fontFamily: "Inter_600SemiBold",
  },
  ratingHint: {
    fontSize: 12,
    color: Colors.dark.textMuted,
    fontFamily: "Inter_400Regular",
  },
  bottomBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  cartBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
    backgroundColor: Colors.dark.glassBackground,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
  },
  cartBtnActive: { borderColor: Colors.dark.neonGreen + "60", backgroundColor: Colors.dark.neonGreen + "10" },
  cartBtnText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.textSecondary,
  },
  buyBtn: { flex: 1.5, borderRadius: 16, overflow: "hidden" },
  buyBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 15,
  },
  buyBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
});
