import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Linking,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import Colors from "@/constants/colors";

const himanshuAvatar = require("@/assets/avatars/himanshu.png");
const ashishAvatar = require("@/assets/avatars/ashish.png");
const aarushAvatar = require("@/assets/avatars/aarush.png");

const API_BASE = Platform.OS === "web"
  ? `${typeof window !== "undefined" ? window.location.origin : ""}`
  : `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

const TEAM_MEMBERS = [
  {
    name: "Himanshu Sharma",
    username: "himanshu",
    tag: "Founder",
    description: "Creative visionary leading a team of 3 editors. Building cutting-edge digital solutions at KS Team.",
    phone: "+91 6367689041",
    instagram: "https://www.instagram.com/_ksteam3_?igsh=M3h6NnBlcGt1cGw2",
    initials: "HS",
    defaultPhoto: himanshuAvatar,
    accentColor: Colors.dark.neonCyan,
    gradientColors: [Colors.dark.neonCyan, "#0080FF"] as [string, string],
    icon: "crown" as const,
  },
  {
    name: "Ashish Kumawat",
    username: "ashish",
    tag: "President",
    description: "Strategic leader managing operations and a talented team of 3 editors at KS Team.",
    phone: null,
    instagram: "https://www.instagram.com/ashish__.skrx?igsh=MWdvdnU2Zjc0aHc1Yg==",
    initials: "AK",
    defaultPhoto: ashishAvatar,
    accentColor: Colors.dark.neonPurple,
    gradientColors: [Colors.dark.neonPurple, Colors.dark.neonPink] as [string, string],
    icon: "shield-account" as const,
  },
  {
    name: "Aarush Kumawat",
    username: "aarush",
    tag: "President",
    description: "Driving innovation and leading a creative team of 3 editors with excellence at KS Team.",
    phone: null,
    instagram: "https://www.instagram.com/aarush___.skrx?igsh=MTU5b3UzM2htcnF4cA==",
    initials: "AR",
    defaultPhoto: aarushAvatar,
    accentColor: Colors.dark.neonPink,
    gradientColors: [Colors.dark.neonPink, "#FF6B00"] as [string, string],
    icon: "shield-account" as const,
  },
];

function TeamMemberCard({ member, delay, dynamicPhoto }: { member: typeof TEAM_MEMBERS[0]; delay: number; dynamicPhoto?: string | null }) {
  const openInstagram = () => {
    Linking.openURL(member.instagram);
  };

  const callPhone = () => {
    if (member.phone) Linking.openURL(`tel:${member.phone}`);
  };

  const photoSource = dynamicPhoto ? { uri: dynamicPhoto } : member.defaultPhoto;

  return (
    <Animated.View entering={FadeInDown.delay(delay).springify()} style={styles.card}>
      <LinearGradient
        colors={[member.accentColor + "12", member.accentColor + "04"]}
        style={StyleSheet.absoluteFill}
        borderRadius={24}
      />
      <View style={[styles.cardBorder, { borderColor: member.accentColor + "30" }]} />

      <View style={styles.cardHeader}>
        <View style={styles.avatarContainer}>
          <View style={[styles.avatarBorder, { borderColor: member.accentColor + "60" }]}>
            <Image source={photoSource} style={styles.avatarPhoto} contentFit="cover" />
          </View>
          <View style={[styles.avatarGlow, { backgroundColor: member.accentColor + "20" }]} />
        </View>

        <View style={styles.memberInfo}>
          <Text style={styles.memberName}>{member.name}</Text>
          <View style={[styles.tagBadge, { backgroundColor: member.accentColor + "20", borderColor: member.accentColor + "50" }]}>
            <MaterialCommunityIcons name={member.icon} size={12} color={member.accentColor} />
            <Text style={[styles.tagText, { color: member.accentColor }]}>{member.tag}</Text>
          </View>
        </View>
      </View>

      <Text style={styles.description}>{member.description}</Text>

      <View style={styles.contactRow}>
        {member.phone && (
          <Pressable
            style={({ pressed }) => [
              styles.contactBtn,
              { backgroundColor: Colors.dark.neonCyan + "15", borderColor: Colors.dark.neonCyan + "40", opacity: pressed ? 0.7 : 1 },
            ]}
            onPress={callPhone}
          >
            <Feather name="phone" size={14} color={Colors.dark.neonCyan} />
            <Text style={[styles.contactBtnText, { color: Colors.dark.neonCyan }]}>Call</Text>
          </Pressable>
        )}
        <Pressable
          style={({ pressed }) => [
            styles.followBtn,
            { opacity: pressed ? 0.8 : 1, flex: member.phone ? undefined : 1 },
          ]}
          onPress={openInstagram}
        >
          <LinearGradient
            colors={member.gradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.followBtnGrad}
          >
            <MaterialCommunityIcons name="instagram" size={16} color="#fff" />
            <Text style={styles.followBtnText}>Follow Now</Text>
          </LinearGradient>
        </Pressable>
      </View>
    </Animated.View>
  );
}

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const [adminPhotos, setAdminPhotos] = useState<Record<string, string | null>>({});

  useEffect(() => {
    fetch(`${API_BASE}/api/auth/admin-profiles`)
      .then(r => r.json())
      .then((profiles: { username: string; name: string; profilePhoto: string | null }[]) => {
        const map: Record<string, string | null> = {};
        profiles.forEach(p => { map[p.username] = p.profilePhoto; });
        setAdminPhotos(map);
      })
      .catch(() => {});
  }, []);

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[Colors.dark.background, Colors.dark.gradientEnd, Colors.dark.background]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.bgGlow} pointerEvents="none" />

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
          <Text style={styles.pageTitle}>Our Team</Text>
          <Text style={styles.pageSubtitle}>The people behind KS Team</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(100).springify()} style={styles.companyCard}>
          <LinearGradient
            colors={[Colors.dark.neonCyan + "15", Colors.dark.neonPurple + "10"]}
            style={StyleSheet.absoluteFill}
            borderRadius={20}
          />
          <View style={styles.companyLogo}>
            <LinearGradient
              colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
              style={styles.companyLogoGrad}
            >
              <Text style={styles.companyLogoText}>KS</Text>
            </LinearGradient>
          </View>
          <View>
            <Text style={styles.companyName}>KS Team</Text>
            <Text style={styles.companyTagline}>Premium Digital Content Creators</Text>
          </View>
        </Animated.View>

        {TEAM_MEMBERS.map((member, i) => (
          <TeamMemberCard
            key={member.name}
            member={member}
            delay={200 + i * 120}
            dynamicPhoto={adminPhotos[member.username]}
          />
        ))}

        <Animated.View entering={FadeInUp.delay(600).springify()} style={styles.footer}>
          <Feather name="heart" size={14} color={Colors.dark.neonPink} />
          <Text style={styles.footerText}>Built with passion by KS Team</Text>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  scroll: { padding: 20, flexGrow: 1 },
  bgGlow: {
    position: "absolute",
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: Colors.dark.neonPurple + "06",
    top: 50,
    right: -80,
  },
  pageHeader: { marginBottom: 24 },
  pageTitle: { fontSize: 28, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  pageSubtitle: { fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 4 },
  companyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
    marginBottom: 24,
  },
  companyLogo: {},
  companyLogoGrad: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  companyLogoText: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#000" },
  companyName: { fontSize: 20, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  companyTagline: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 2 },
  card: {
    borderRadius: 24,
    overflow: "hidden",
    padding: 20,
    marginBottom: 16,
    position: "relative",
  },
  cardBorder: {
    position: "absolute",
    inset: 0,
    borderRadius: 24,
    borderWidth: 1,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 14 },
  avatarContainer: { position: "relative" },
  avatarBorder: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2,
    overflow: "hidden",
    zIndex: 1,
  },
  avatarPhoto: {
    width: "100%",
    height: "100%",
    borderRadius: 34,
  },
  avatarGlow: {
    position: "absolute",
    inset: -4,
    borderRadius: 38,
  },
  memberInfo: { flex: 1, gap: 8 },
  memberName: { fontSize: 18, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  tagBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 20,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  tagText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  description: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    lineHeight: 22,
    marginBottom: 16,
  },
  contactRow: { flexDirection: "row", gap: 10 },
  contactBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  contactBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  followBtn: { flex: 1, borderRadius: 12, overflow: "hidden" },
  followBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  followBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#fff" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
    paddingVertical: 16,
  },
  footerText: { color: Colors.dark.textMuted, fontSize: 13, fontFamily: "Inter_400Regular" },
});
