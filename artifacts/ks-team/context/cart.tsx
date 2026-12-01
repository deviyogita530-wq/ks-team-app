import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { showCartNotification } from "@/utils/notifications";
import { webSafeAlert } from "@/utils/alert";
import { API_BASE } from "@/utils/apiBase";

export interface CartProduct {
  id: number;
  name: string;
  description: string;
  price: number;
  discount: number;
  category: string;
}

export interface CartItem {
  id: number;
  userId: number;
  productId: number;
  quantity: number;
  product: CartProduct;
}

interface CartContextValue {
  cartItems: CartItem[];
  cartCount: number;
  totalPrice: number;
  addToCart: (userId: number, product: CartProduct) => Promise<void>;
  removeFromCart: (itemId: number) => Promise<void>;
  updateQuantity: (itemId: number, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  isInCart: (productId: number) => boolean;
  refetchCart: (userId: number) => Promise<void>;
  initCart: (userId: number) => void;
  resetCart: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [initializedFor, setInitializedFor] = useState<number | null>(null);

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = cartItems.reduce((sum, item) => {
    const discountedPrice = item.product.price * (1 - item.product.discount / 100);
    return sum + discountedPrice * item.quantity;
  }, 0);

  const refetchCart = useCallback(async (userId: number) => {
    try {
      const res = await fetch(`${API_BASE}/api/cart?userId=${userId}`);
      if (res.ok) {
        const data = await res.json();
        setCartItems(data);
      } else {
        console.warn("[Cart] Failed to fetch cart:", res.status);
      }
    } catch (e) {
      console.warn("[Cart] Network error fetching cart:", e);
    }
  }, []);

  const initCart = useCallback((userId: number) => {
    if (initializedFor === userId) return;
    setInitializedFor(userId);
    refetchCart(userId);
  }, [initializedFor, refetchCart]);

  const resetCart = useCallback(() => {
    setCartItems([]);
    setInitializedFor(null);
  }, []);

  const addToCart = useCallback(async (userId: number, product: CartProduct) => {
    try {
      const res = await fetch(`${API_BASE}/api/cart`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, productId: product.id, quantity: 1 }),
      });
      if (res.ok) {
        await refetchCart(userId);
        showCartNotification(product.name);
      } else {
        const err = await res.json().catch(() => ({}));
        webSafeAlert("Error", err.message || "Failed to add item to cart");
      }
    } catch (e) {
      webSafeAlert("Error", "Network error. Please check your connection and try again.");
    }
  }, [refetchCart]);

  const removeFromCart = async (itemId: number) => {
    const userId = cartItems.find(i => i.id === itemId)?.userId;
    try {
      await fetch(`${API_BASE}/api/cart/${itemId}`, { method: "DELETE" });
      setCartItems(prev => prev.filter(i => i.id !== itemId));
    } catch (e) {
      webSafeAlert("Error", "Failed to remove item from cart");
    }
  };

  const updateQuantity = async (itemId: number, quantity: number) => {
    if (quantity <= 0) {
      await removeFromCart(itemId);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/cart/${itemId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity }),
      });
      if (res.ok) {
        const updated = await res.json();
        setCartItems(prev => prev.map(i => i.id === itemId ? updated : i));
      } else {
        webSafeAlert("Error", "Failed to update quantity");
      }
    } catch (e) {
      webSafeAlert("Error", "Network error updating cart");
    }
  };

  const clearCart = async () => {
    try {
      for (const item of cartItems) {
        await fetch(`${API_BASE}/api/cart/${item.id}`, { method: "DELETE" });
      }
      setCartItems([]);
    } catch (e) {
      webSafeAlert("Error", "Failed to clear cart");
    }
  };

  const isInCart = useCallback((productId: number) => cartItems.some(i => i.productId === productId), [cartItems]);

  const value = useMemo(() => ({
    cartItems, cartCount, totalPrice, addToCart, removeFromCart, updateQuantity, clearCart, isInCart, refetchCart, initCart, resetCart,
  }), [cartItems, cartCount, totalPrice, addToCart, isInCart, refetchCart, initCart, resetCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
