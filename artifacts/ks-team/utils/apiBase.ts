import { Platform } from "react-native";

function getApiBase(): string {
  const envDomain = process.env.EXPO_PUBLIC_DOMAIN;

  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.origin) {
    if (envDomain) {
      const envUrl = `https://${envDomain}`;
      try {
        const envHost = new URL(envUrl).hostname;
        const currentHost = window.location.hostname;
        if (envHost === currentHost) {
          return envUrl;
        }
      } catch {}
    }
    return window.location.origin;
  }

  if (envDomain) {
    return `https://${envDomain}`;
  }

  return "";
}

export const API_BASE = getApiBase();
