import React, { ReactNode } from "react";
import { Pressable, Text, StyleSheet, ViewStyle, ActivityIndicator } from "react-native";
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from "react-native-reanimated";
import Colors from "@/constants/colors";

interface ButtonProps {
  onPress: () => void;
  children: string | ReactNode;
  color?: string;
  style?: ViewStyle;
  disabled?: boolean;
  loading?: boolean;
  variant?: "solid" | "outline" | "ghost";
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function Button({
  onPress,
  children,
  color = Colors.dark.primary,
  style,
  disabled,
  loading,
  variant = "solid",
}: ButtonProps) {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const isSolid = variant === "solid";
  const isOutline = variant === "outline";

  return (
    <AnimatedPressable
      onPressIn={() => { scale.value = withSpring(0.97); }}
      onPressOut={() => { scale.value = withSpring(1); }}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        animStyle,
        styles.base,
        isSolid && { backgroundColor: color, borderColor: color },
        isOutline && { backgroundColor: "transparent", borderColor: color },
        variant === "ghost" && { backgroundColor: "transparent", borderColor: "transparent" },
        (disabled || loading) && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isSolid ? WHITE : color} size="small" />
      ) : typeof children === "string" ? (
        <Text style={[styles.text, { color: isSolid ? WHITE : color }]}>{children}</Text>
      ) : children}
    </AnimatedPressable>
  );
}

const WHITE = "#ffffff";

const styles = StyleSheet.create({
  base: {
    borderRadius: 12,
    borderWidth: 1.5,
    paddingVertical: 14,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  text: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.3,
  },
  disabled: {
    opacity: 0.5,
  },
});
