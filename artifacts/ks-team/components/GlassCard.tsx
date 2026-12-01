import React, { ReactNode } from "react";
import { View, StyleSheet, ViewStyle } from "react-native";
import Colors from "@/constants/colors";

interface GlassCardProps {
  children: ReactNode;
  style?: ViewStyle;
  glowColor?: string;
}

export function GlassCard({ children, style, glowColor = Colors.dark.neonCyan }: GlassCardProps) {
  return (
    <View style={[styles.card, { borderColor: glowColor + "30", shadowColor: glowColor }, style]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    elevation: 8,
  },
});
