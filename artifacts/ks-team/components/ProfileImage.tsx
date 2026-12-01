import React, { useState, useEffect } from "react";
import { StyleProp, ImageStyle } from "react-native";
import { Image } from "expo-image";
import { resolveStorageUrl, resolveStorageUrlSync } from "@/utils/resolveStorageUrl";

export function useResolvedUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => resolveStorageUrlSync(path ?? null));
  useEffect(() => {
    if (!path) { setUrl(null); return; }
    let cancelled = false;
    setUrl(resolveStorageUrlSync(path));
    resolveStorageUrl(path).then(u => { if (!cancelled && u) setUrl(u); });
    return () => { cancelled = true; };
  }, [path]);
  return url;
}

export function ProfileImage({ uri, size, style }: { uri: string | null | undefined; size: number; style?: StyleProp<ImageStyle> }) {
  const resolved = useResolvedUrl(uri);
  if (!resolved) return null;
  return <Image source={{ uri: resolved }} style={[{ width: size, height: size, borderRadius: size / 2 }, style]} contentFit="cover" />;
}
