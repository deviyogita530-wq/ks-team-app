import { Platform } from "react-native";

let notificationPermission: NotificationPermission = "default";

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== "web") return false;
  if (!("Notification" in window)) return false;

  if (Notification.permission === "granted") {
    notificationPermission = "granted";
    return true;
  }

  if (Notification.permission === "denied") {
    notificationPermission = "denied";
    return false;
  }

  const result = await Notification.requestPermission();
  notificationPermission = result;
  return result === "granted";
}

export function getNotificationPermission(): string {
  if (Platform.OS !== "web") return "unsupported";
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export function showNotification(title: string, options?: { body?: string; icon?: string }) {
  if (Platform.OS !== "web") return;
  if (!("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  try {
    new Notification(title, {
      body: options?.body,
      icon: options?.icon || "/favicon.ico",
      badge: "/favicon.ico",
      silent: false,
    });
  } catch (e) {
    console.warn("Notification failed:", e);
  }
}

export function showWelcomeNotification() {
  showNotification("Welcome to KS Team!", {
    body: "Browse our digital marketplace for premium products.",
  });
}

export function showCartNotification(productName: string) {
  showNotification("Added to Cart", {
    body: `${productName} has been added to your cart.`,
  });
}
