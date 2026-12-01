import React, { useEffect } from "react";
import { View, StyleSheet } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
} from "react-native-reanimated";

interface ShimmerLoaderProps {
  width?: number | string;
  height?: number | string;
  borderRadius?: number;
  style?: any;
}

export default function ShimmerLoader({ width = "100%", height = "100%", borderRadius = 0, style }: ShimmerLoaderProps) {
  const shimmerPos = useSharedValue(0);

  useEffect(() => {
    shimmerPos.value = withRepeat(
      withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
  }, []);

  const animStyle = useAnimatedStyle(() => ({
    opacity: 0.3 + shimmerPos.value * 0.4,
  }));

  return (
    <View style={[styles.container, { width: width as any, height: height as any, borderRadius }, style]}>
      <Animated.View style={[styles.shimmer, animStyle, { borderRadius }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#1a1a2e",
    overflow: "hidden",
  },
  shimmer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#2a2a4e",
  },
});
