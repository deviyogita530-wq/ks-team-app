import React, { useCallback, useEffect, useRef } from "react";
import { View, Text, StyleSheet, Animated, Dimensions, Platform, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "@/context/auth";
import Colors from "@/constants/colors";

export default function IndexScreen() {
  const { width, height } = useWindowDimensions();
  const { user, isLoading } = useAuth();
  const hasNavigated = useRef(false);
  const animationDone = useRef(false);
  const isLoadingRef = useRef(isLoading);
  const userRef = useRef(user);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { isLoadingRef.current = isLoading; }, [isLoading]);

  const logoScale = useRef(new Animated.Value(0.3)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const glowScale = useRef(new Animated.Value(0)).current;

  const tryNavigate = useCallback(() => {
    if (hasNavigated.current || !animationDone.current || isLoadingRef.current) return;
    hasNavigated.current = true;
    if (userRef.current) router.replace("/(tabs)");
    else router.replace("/(auth)/login");
  }, []);

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.spring(logoScale, { toValue: 1, useNativeDriver: true, damping: 10, stiffness: 100 }),
        Animated.timing(logoOpacity, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(glowScale, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
      Animated.timing(textOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.timing(taglineOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.delay(900),
      Animated.timing(screenOpacity, { toValue: 0, duration: 500, useNativeDriver: true }),
    ]).start(() => {
      animationDone.current = true;
      tryNavigate();
    });
  }, []);

  useEffect(() => {
    if (!isLoading) {
      tryNavigate();
    }
  }, [isLoading, tryNavigate]);

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacity, height, minHeight: height }]}>
      <LinearGradient
        colors={["#020208", "#050518", "#08052A", "#050518", "#020208"]}
        locations={[0, 0.2, 0.5, 0.8, 1]}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        style={[
          {
            position: "absolute",
            width: width * 1.2,
            height: width * 1.2,
            borderRadius: width * 0.6,
            backgroundColor: Colors.dark.neonCyan + "08",
            top: height * 0.5 - width * 0.6,
            left: -width * 0.1,
            transform: [{ scale: glowScale }],
            opacity: glowScale,
          },
        ]}
        pointerEvents="none"
      />

      <View style={styles.center}>
        <Animated.View style={{ transform: [{ scale: logoScale }], opacity: logoOpacity }}>
          <LinearGradient
            colors={[Colors.dark.neonCyan, Colors.dark.neonPurple]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.logoBox}
          >
            <Text style={styles.logoText}>KS</Text>
          </LinearGradient>
        </Animated.View>

        <Animated.Text style={[styles.brandName, { opacity: textOpacity }]}>
          KS Team
        </Animated.Text>

        <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
          Your Digital Marketplace
        </Animated.Text>
      </View>

      <Animated.View style={[styles.dotsRow, { opacity: taglineOpacity }]}>
        {[Colors.dark.neonCyan, Colors.dark.neonPurple, Colors.dark.neonPink].map((c, i) => (
          <View key={i} style={[styles.dot, { backgroundColor: c }]} />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#020208" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20 },
  logoBox: {
    width: 100,
    height: 100,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: Colors.dark.neonCyan,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 24,
    elevation: 20,
  },
  logoText: {
    fontSize: 40,
    fontFamily: "Inter_700Bold",
    color: "#000",
    letterSpacing: 2,
  },
  brandName: {
    fontSize: 38,
    fontFamily: "Inter_700Bold",
    color: Colors.dark.text,
    letterSpacing: 3,
  },
  tagline: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: Colors.dark.textSecondary,
    letterSpacing: 1,
  },
  dotsRow: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingBottom: 60,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
