import React, { useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeInRight } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";

import { useAuth } from "@/context/auth";
import { useCart } from "@/context/cart";
import Colors from "@/constants/colors";

const FEATURE_CARDS = [
  {
    icon: "shopping-bag" as const,
    iconLib: "feather" as const,
    title: "Store",
    desc: "Browse & buy digital products",
    color: Colors.dark.neonCyan,
    route: "/(tabs)/store" as const,
  },
  {
    icon: "users" as const,
    iconLib: "feather" as const,
    title: "About Us",
    desc: "Meet the KS Team",
    color: Colors.dark.neonPurple,
    route: "/(tabs)/about" as const,
  },
  {
    icon: "play-circle" as const,
    iconLib: "feather" as const,
    title: "Reels",
    desc: "Watch our latest content",
    color: Colors.dark.neonPink,
    route: "/(tabs)/reels" as const,
  },
  {
    icon: "shopping-cart" as const,
    iconLib: "feather" as const,
    title: "Cart",
    desc: "Your saved items",
    color: Colors.dark.neonGreen,
    route: "/(tabs)/cart" as const,
  },
];

function FeatureCard({ icon, title, desc, color, route, delay }: any) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).springify()} style={styles.featureCardWrapper}>
      <Pressable
        style={({ pressed }) => [styles.featureCard, { borderColor: color + "30", opacity: pressed ? 0.8 : 1 }]}
        onPress={() => router.push(route)}
      >
        <LinearGradient
          colors={[color + "15", color + "05"]}
          style={StyleSheet.absoluteFill}
          borderRadius={20}
        />
        <View style={[styles.featureIcon, { backgroundColor: color + "20", borderColor: color + "40" }]}>
          <Feather name={icon} size={22} color={color} />
        </View>
        <Text style={styles.featureTitle}>{title}</Text>
        <Text style={styles.featureDesc}>{desc}</Text>
        <Feather name="chevron-right" size={14} color={color} style={styles.featureArrow} />
      </Pressable>
    </Animated.View>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const { cartCount, refetchCart } = useCart();

  useEffect(() => {
    if (user) refetchCart(user.id);
  }, [user?.id]);

  const isAdmin = user?.role === "admin";

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[Colors.dark.background, Colors.dark.gradientEnd, Colors.dark.background]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.bgGlow1} pointerEvents="none" />
      <View style={styles.bgGlow2} pointerEvents="none" />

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
        <Animated.View entering={FadeInDown.delay(50).springify()} style={styles.header}>
          <View>
            <Text style={styles.greeting}>
              {isAdmin ? "Welcome back," : "Hello,"}
            </Text>
            <Text style={styles.userName}>{user?.name ?? "Guest"}</Text>
            {isAdmin ? (
              <View style={styles.adminBadge}>
                <Ionicons name="shield-checkmark" size={12} color={Colors.dark.neonPurple} />
                <Text style={styles.adminBadgeText}>Administrator</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.headerActions}>
            {isAdmin && (
              <Pressable
                style={styles.adminBtn}
                onPress={() => router.push("/(tabs)/admin" as any)}
              >
                <MaterialCommunityIcons name="view-dashboard" size={20} color={Colors.dark.neonPurple} />
              </Pressable>
            )}
            <Pressable style={styles.logoutBtn} onPress={logout}>
              <Feather name="log-out" size={18} color={Colors.dark.textSecondary} />
            </Pressable>
          </View>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(150).springify()} style={styles.heroCard}>
          <LinearGradient
            colors={[Colors.dark.neonCyan + "20", Colors.dark.neonPurple + "20"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroGradient}
          />
          <LinearGradient
            colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.heroLogoGrad}
          >
            <Text style={styles.heroLogoText}>KS</Text>
          </LinearGradient>
          <View style={styles.heroContent}>
            <Text style={styles.heroTitle}>KS Team Store</Text>
            <Text style={styles.heroDesc}>
              Premium digital products — software, apps, assets & more
            </Text>
            <Pressable
              style={styles.heroBtn}
              onPress={() => router.push("/(tabs)/store")}
            >
              <LinearGradient
                colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.heroBtnGrad}
              >
                <Text style={styles.heroBtnText}>Browse Store</Text>
                <Feather name="arrow-right" size={16} color="#000" />
              </LinearGradient>
            </Pressable>
          </View>
        </Animated.View>

        <Text style={styles.sectionTitle}>Quick Access</Text>

        <View style={styles.featureGrid}>
          {FEATURE_CARDS.map((card, i) => (
            <FeatureCard key={card.title} {...card} delay={200 + i * 80} />
          ))}
        </View>

        {isAdmin && (
          <Animated.View entering={FadeInRight.delay(500).springify()}>
            <Pressable
              style={styles.adminPanel}
              onPress={() => router.push("/(tabs)/admin" as any)}
            >
              <LinearGradient
                colors={[Colors.dark.neonPurple + "20", Colors.dark.neonPink + "10"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
                borderRadius={16}
              />
              <View style={styles.adminPanelIcon}>
                <MaterialCommunityIcons name="view-dashboard-outline" size={24} color={Colors.dark.neonPurple} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.adminPanelTitle}>Admin Dashboard</Text>
                <Text style={styles.adminPanelDesc}>Manage products, view analytics & stats</Text>
              </View>
              <Feather name="chevron-right" size={18} color={Colors.dark.neonPurple} />
            </Pressable>
          </Animated.View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  scroll: { padding: 20, flexGrow: 1 },
  bgGlow1: {
    position: "absolute",
    width: 350,
    height: 350,
    borderRadius: 175,
    backgroundColor: Colors.dark.neonCyan + "05",
    top: -100,
    right: -120,
  },
  bgGlow2: {
    position: "absolute",
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: Colors.dark.neonPurple + "05",
    bottom: 200,
    left: -80,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 24,
  },
  greeting: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
  },
  userName: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
    marginTop: 2,
  },
  adminBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  adminBadgeText: {
    fontSize: 11,
    color: Colors.dark.neonPurple,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.5,
  },
  headerActions: { flexDirection: "row", gap: 8 },
  adminBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.dark.neonPurple + "15",
    borderWidth: 1,
    borderColor: Colors.dark.neonPurple + "30",
    alignItems: "center",
    justifyContent: "center",
  },
  logoutBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.dark.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.dark.border,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: {
    borderRadius: 24,
    overflow: "hidden",
    marginBottom: 28,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    flexDirection: "row",
    alignItems: "center",
    padding: 20,
    gap: 16,
  },
  heroGradient: { ...StyleSheet.absoluteFillObject },
  heroLogoGrad: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  heroLogoText: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#000" },
  heroContent: { flex: 1, gap: 8 },
  heroTitle: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
  },
  heroDesc: {
    fontSize: 12,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
  },
  heroBtn: { borderRadius: 10, overflow: "hidden", alignSelf: "flex-start" },
  heroBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  heroBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#000" },
  sectionTitle: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
    marginBottom: 16,
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 20,
  },
  featureCardWrapper: { width: "47%" },
  featureCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    gap: 8,
    overflow: "hidden",
    minHeight: 130,
  },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  featureTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.text,
  },
  featureDesc: {
    fontSize: 12,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    lineHeight: 16,
    flex: 1,
  },
  featureArrow: { alignSelf: "flex-end" },
  adminPanel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.dark.neonPurple + "30",
    overflow: "hidden",
  },
  adminPanelIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.dark.neonPurple + "15",
    alignItems: "center",
    justifyContent: "center",
  },
  adminPanelTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: Colors.dark.text,
  },
  adminPanelDesc: {
    fontSize: 12,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
});
