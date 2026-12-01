import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { API_BASE } from "@/utils/apiBase";

interface User {
  id: number;
  username: string;
  email: string;
  name: string;
  role: "client" | "admin";
  profilePhoto: string | null;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, name: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (name: string, profilePhoto: string | null, email?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadStoredAuth();
  }, []);

  const loadStoredAuth = async () => {
    try {
      const [storedToken, storedUser] = await Promise.all([
        AsyncStorage.getItem("ksteam_token"),
        AsyncStorage.getItem("ksteam_user"),
      ]);
      if (storedToken && storedUser) {
        setToken(storedToken);
        setUser(JSON.parse(storedUser));
      }
    } catch (e) {
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (username: string, password: string) => {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Login failed");
    const userData: User = {
      id: data.user.id,
      username: data.user.username,
      email: data.user.email,
      name: data.user.name,
      role: data.user.role,
      profilePhoto: data.user.profilePhoto ?? null,
    };
    await AsyncStorage.setItem("ksteam_token", data.token);
    await AsyncStorage.setItem("ksteam_user", JSON.stringify(userData));
    setToken(data.token);
    setUser(userData);
  };

  const register = async (username: string, email: string, password: string, name: string) => {
    const res = await fetch(`${API_BASE}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, email, password, name }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Registration failed");
    const userData: User = {
      id: data.user.id,
      username: data.user.username,
      email: data.user.email,
      name: data.user.name,
      role: data.user.role,
      profilePhoto: data.user.profilePhoto ?? null,
    };
    await AsyncStorage.setItem("ksteam_token", data.token);
    await AsyncStorage.setItem("ksteam_user", JSON.stringify(userData));
    setToken(data.token);
    setUser(userData);
  };

  const logout = async () => {
    await AsyncStorage.multiRemove(["ksteam_token", "ksteam_user"]);
    setToken(null);
    setUser(null);
    router.replace("/(auth)/login");
  };

  const updateProfile = async (name: string, profilePhoto: string | null, email?: string) => {
    if (!user) throw new Error("Not logged in");
    const res = await fetch(`${API_BASE}/api/users/${user.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, profilePhoto, ...(email ? { email } : {}) }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Failed to update profile");
    const updated: User = {
      id: data.id,
      username: data.username,
      email: data.email,
      name: data.name,
      role: data.role,
      profilePhoto: data.profilePhoto ?? null,
    };
    await AsyncStorage.setItem("ksteam_user", JSON.stringify(updated));
    setUser(updated);
  };

  const value = useMemo(
    () => ({ user, token, isLoading, login, register, logout, updateProfile }),
    [user, token, isLoading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
