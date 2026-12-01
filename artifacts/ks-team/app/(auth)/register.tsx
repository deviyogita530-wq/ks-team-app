import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import Animated, { FadeInDown } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";

import { useAuth } from "@/context/auth";
import { NeonInput } from "@/components/NeonInput";
import { NeonButton } from "@/components/NeonButton";
import Colors from "@/constants/colors";
import { webSafeAlert } from "@/utils/alert";

export default function RegisterScreen() {
  const insets = useSafeAreaInsets();
  const { register } = useAuth();
  const [form, setForm] = useState({ name: "", username: "", email: "", password: "" });
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!form.name || !form.username || !form.email || !form.password) {
      webSafeAlert("Error", "Please fill in all fields");
      return;
    }
    if (form.password.length < 6) {
      webSafeAlert("Error", "Password must be at least 6 characters");
      return;
    }
    setLoading(true);
    try {
      await register(form.username, form.email, form.password, form.name);
      router.replace("/(tabs)");
    } catch (e: any) {
      webSafeAlert("Registration Failed", e.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <LinearGradient colors={[Colors.dark.gradientStart, Colors.dark.gradientEnd, Colors.dark.gradientStart]} style={StyleSheet.absoluteFill} />
      <View style={styles.glow1} pointerEvents="none" />
      <View style={styles.glow2} pointerEvents="none" />

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Feather name="arrow-left" size={20} color={Colors.dark.text} />
          </Pressable>

          <Animated.View entering={FadeInDown.delay(100).springify()}>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>Join the KS Team community</Text>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(200).springify()} style={styles.card}>
            <View style={styles.form}>
              <NeonInput
                label="Full Name"
                placeholder="Your full name"
                value={form.name}
                onChangeText={v => setForm(f => ({ ...f, name: v }))}
                icon={<Feather name="user" size={18} color={Colors.dark.textMuted} />}
              />
              <NeonInput
                label="Username"
                placeholder="Choose a username"
                value={form.username}
                onChangeText={v => setForm(f => ({ ...f, username: v }))}
                autoCapitalize="none"
                autoCorrect={false}
                icon={<Feather name="at-sign" size={18} color={Colors.dark.textMuted} />}
              />
              <NeonInput
                label="Email"
                placeholder="your@email.com"
                value={form.email}
                onChangeText={v => setForm(f => ({ ...f, email: v }))}
                autoCapitalize="none"
                keyboardType="email-address"
                icon={<Feather name="mail" size={18} color={Colors.dark.textMuted} />}
              />
              <NeonInput
                label="Password"
                placeholder="Min. 6 characters"
                value={form.password}
                onChangeText={v => setForm(f => ({ ...f, password: v }))}
                secureTextEntry
                icon={<Feather name="lock" size={18} color={Colors.dark.textMuted} />}
              />

              <NeonButton onPress={handleRegister} loading={loading} color={Colors.dark.neonPurple}>
                Create Account
              </NeonButton>
            </View>

            <View style={styles.loginRow}>
              <Text style={styles.loginText}>Already have an account?</Text>
              <Pressable onPress={() => router.back()}>
                <Text style={styles.loginLink}>Sign In</Text>
              </Pressable>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  scroll: { flexGrow: 1, padding: 24 },
  glow1: {
    position: "absolute",
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: Colors.dark.neonPurple + "08",
    top: -60,
    left: -60,
  },
  glow2: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: Colors.dark.neonCyan + "06",
    bottom: 100,
    right: -60,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.dark.textSecondary,
    fontFamily: "Inter_400Regular",
    marginBottom: 28,
  },
  card: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
  },
  form: { gap: 16 },
  loginRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    marginTop: 20,
  },
  loginText: { color: Colors.dark.textSecondary, fontSize: 14, fontFamily: "Inter_400Regular" },
  loginLink: { color: Colors.dark.neonPurple, fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
