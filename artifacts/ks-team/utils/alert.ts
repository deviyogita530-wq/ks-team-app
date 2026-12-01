import { Alert, Platform } from "react-native";

export function webSafeAlert(title: string, message: string) {
  if (Platform.OS === "web") {
    window.alert(message || title);
  } else {
    Alert.alert(title, message);
  }
}

export function webSafeConfirm(
  title: string,
  message: string,
  onConfirm: () => void | Promise<void>
) {
  if (Platform.OS === "web") {
    if (window.confirm(message || title)) {
      onConfirm();
    }
  } else {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => onConfirm() },
    ]);
  }
}
