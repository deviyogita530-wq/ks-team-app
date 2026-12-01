import React, { useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  Linking,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeOutRight } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";

import { useAuth } from "@/context/auth";
import { useCart, CartItem } from "@/context/cart";
import Colors from "@/constants/colors";

function CartItemCard({ item, onRemove, onUpdateQty }: {
  item: CartItem;
  onRemove: () => void;
  onUpdateQty: (q: number) => void;
}) {
  const discounted = item.product.price * (1 - item.product.discount / 100);

  return (
    <Animated.View entering={FadeInDown.springify()} exiting={FadeOutRight} style={styles.cartCard}>
      <LinearGradient
        colors={[Colors.dark.neonCyan + "08", "transparent"]}
        style={StyleSheet.absoluteFill}
        borderRadius={20}
      />
      <View style={styles.cartCardHeader}>
        <View style={styles.productIconWrapper}>
          <LinearGradient
            colors={[Colors.dark.neonCyan + "40", Colors.dark.neonPurple + "20"]}
            style={styles.productIconGrad}
          >
            <Feather name="package" size={20} color={Colors.dark.neonCyan} />
          </LinearGradient>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cartItemName} numberOfLines={2}>{item.product.name}</Text>
          <Text style={styles.cartItemCategory}>{item.product.category}</Text>
        </View>
        <Pressable style={styles.removeBtn} onPress={onRemove}>
          <Feather name="trash-2" size={16} color={Colors.dark.error} />
        </Pressable>
      </View>

      <View style={styles.cartCardFooter}>
        <View>
          <Text style={styles.cartItemPrice}>₹{(discounted * item.quantity).toFixed(0)}</Text>
          {item.product.discount > 0 && (
            <Text style={styles.cartItemOriginal}>₹{(item.product.price * item.quantity).toFixed(0)} original</Text>
          )}
        </View>
        <View style={styles.qtyControls}>
          <Pressable
            style={styles.qtyBtn}
            onPress={() => onUpdateQty(item.quantity - 1)}
          >
            <Feather name="minus" size={14} color={Colors.dark.text} />
          </Pressable>
          <Text style={styles.qtyText}>{item.quantity}</Text>
          <Pressable
            style={styles.qtyBtn}
            onPress={() => onUpdateQty(item.quantity + 1)}
          >
            <Feather name="plus" size={14} color={Colors.dark.text} />
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { cartItems, totalPrice, removeFromCart, updateQuantity, refetchCart } = useCart();

  useEffect(() => {
    if (user) refetchCart(user.id);
  }, [user?.id]);

  const handleCheckout = () => {
    if (!cartItems.length) return;
    const itemsList = cartItems.map(item => {
      const discounted = item.product.price * (1 - item.product.discount / 100);
      return `• ${item.product.name} x${item.quantity} = ₹${(discounted * item.quantity).toFixed(0)}`;
    }).join("\n");

    const msg = encodeURIComponent(
      `Hi! I want to buy these items from KS Team:\n\n${itemsList}\n\nTotal: ₹${totalPrice.toFixed(0)}\n\nPlease share payment details.`
    );
    Linking.openURL(`https://wa.me/916367689041?text=${msg}`);
  };

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[Colors.dark.background, Colors.dark.gradientEnd, Colors.dark.background]}
        style={StyleSheet.absoluteFill}
      />

      <FlatList
        data={cartItems}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: Platform.OS === "web" ? 16 : insets.top + 16,
            paddingBottom: Platform.OS === "web" ? 20 + 64 + 100 : insets.bottom + 180,
          },
        ]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.pageHeader}>
            <Text style={styles.pageTitle}>Cart</Text>
            <Text style={styles.pageSubtitle}>{cartItems.length} items</Text>
          </View>
        }
        renderItem={({ item }) => (
          <CartItemCard
            item={item}
            onRemove={() => removeFromCart(item.id)}
            onUpdateQty={(q) => updateQuantity(item.id, q)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Feather name="shopping-cart" size={40} color={Colors.dark.textMuted} />
            </View>
            <Text style={styles.emptyTitle}>Your cart is empty</Text>
            <Text style={styles.emptyDesc}>Add products from the store to get started</Text>
          </View>
        }
      />

      {cartItems.length > 0 && (
        <Animated.View
          entering={FadeInDown.springify()}
          style={[
            styles.checkoutBar,
            { paddingBottom: Platform.OS === "web" ? 20 + 64 : insets.bottom + 84 },
          ]}
        >
          <LinearGradient
            colors={[Colors.dark.background + "F0", Colors.dark.background]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalAmount}>₹{totalPrice.toFixed(0)}</Text>
          </View>
          <Pressable style={({ pressed }) => [styles.checkoutBtn, { opacity: pressed ? 0.8 : 1 }]} onPress={handleCheckout}>
            <LinearGradient
              colors={[Colors.dark.neonCyan, "#0080FF"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.checkoutBtnGrad}
            >
              <MaterialCommunityIcons name="whatsapp" size={20} color="#000" />
              <Text style={styles.checkoutBtnText}>Checkout via WhatsApp</Text>
            </LinearGradient>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.dark.background },
  listContent: { paddingHorizontal: 20 },
  pageHeader: { marginBottom: 20 },
  pageTitle: { fontSize: 28, fontFamily: "Inter_700Bold", color: Colors.dark.text },
  pageSubtitle: { fontSize: 13, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", marginTop: 2 },
  cartCard: {
    backgroundColor: Colors.dark.glassBackground,
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.dark.glassBorder,
    overflow: "hidden",
    gap: 14,
  },
  cartCardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  productIconWrapper: {},
  productIconGrad: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  cartItemName: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: Colors.dark.text, flex: 1 },
  cartItemCategory: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", marginTop: 2 },
  removeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.dark.error + "15",
    alignItems: "center",
    justifyContent: "center",
  },
  cartCardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cartItemPrice: { fontSize: 20, fontFamily: "Inter_700Bold", color: Colors.dark.neonCyan },
  cartItemOriginal: { fontSize: 12, color: Colors.dark.textMuted, fontFamily: "Inter_400Regular", textDecorationLine: "line-through" },
  qtyControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: Colors.dark.surfaceElevated,
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  qtyBtn: { padding: 2 },
  qtyText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: Colors.dark.text, minWidth: 24, textAlign: "center" },
  empty: { alignItems: "center", paddingTop: 100, gap: 12 },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: Colors.dark.surfaceElevated,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: Colors.dark.border,
  },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold", color: Colors.dark.text },
  emptyDesc: { fontSize: 14, color: Colors.dark.textSecondary, fontFamily: "Inter_400Regular", textAlign: "center" },
  checkoutBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 16,
    paddingHorizontal: 20,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.dark.border,
  },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { fontSize: 16, color: Colors.dark.textSecondary, fontFamily: "Inter_500Medium" },
  totalAmount: { fontSize: 24, fontFamily: "Inter_700Bold", color: Colors.dark.neonCyan },
  checkoutBtn: { borderRadius: 16, overflow: "hidden" },
  checkoutBtnGrad: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 16,
  },
  checkoutBtnText: { fontSize: 16, fontFamily: "Inter_700Bold", color: "#000" },
});
