// Professional, muted color palette - no neon/purple AI look
const SLATE_950 = "#020617";
const SLATE_900 = "#0f172a";
const SLATE_800 = "#1e293b";
const SLATE_700 = "#334155";
const SLATE_600 = "#475569";
const SLATE_500 = "#64748b";
const SLATE_400 = "#94a3b8";
const SLATE_300 = "#cbd5e1";
const SLATE_200 = "#e2e8f0";
const SLATE_100 = "#f1f5f9";
const SLATE_50 = "#f8fafc";

const BRAND_BLUE = "#2563eb";
const BRAND_BLUE_HOVER = "#1d4ed8";
const BRAND_BLUE_LIGHT = "#3b82f6";
const BRAND_INDIGO = "#4f46e5";
const BRAND_EMERALD = "#10b981";
const BRAND_RED = "#ef4444";
const BRAND_AMBER = "#f59e0b";

const WHITE = "#ffffff";
const BLACK = "#000000";

export default {
  dark: {
    background: SLATE_950,
    surface: SLATE_900,
    surfaceElevated: SLATE_800,
    card: SLATE_800,
    border: SLATE_700,
    borderBright: SLATE_600,
    text: SLATE_50,
    textSecondary: SLATE_300,
    textMuted: SLATE_500,
    primary: BRAND_BLUE,
    primaryHover: BRAND_BLUE_HOVER,
    secondary: BRAND_INDIGO,
    accent: BRAND_EMERALD,
    success: BRAND_EMERALD,
    error: BRAND_RED,
    warning: BRAND_AMBER,
    tabBar: SLATE_950,
    tabBarBorder: SLATE_700,
    gradientStart: SLATE_950,
    gradientEnd: SLATE_900,
    brandBlue: BRAND_BLUE,
    brandIndigo: BRAND_INDIGO,
    brandEmerald: BRAND_EMERALD,
    brandRed: BRAND_RED,
    brandAmber: BRAND_AMBER,
    glassBackground: "rgba(15, 23, 42, 0.8)",
    glassBorder: "rgba(148, 163, 184, 0.1)",
  },
  light: {
    background: WHITE,
    surface: SLATE_50,
    surfaceElevated: WHITE,
    card: WHITE,
    border: SLATE_200,
    borderBright: SLATE_300,
    text: SLATE_950,
    textSecondary: SLATE_600,
    textMuted: SLATE_400,
    primary: BRAND_BLUE,
    primaryHover: BRAND_BLUE_HOVER,
    secondary: BRAND_INDIGO,
    accent: BRAND_EMERALD,
    success: BRAND_EMERALD,
    error: BRAND_RED,
    warning: BRAND_AMBER,
    tabBar: WHITE,
    tabBarBorder: SLATE_200,
    gradientStart: SLATE_50,
    gradientEnd: WHITE,
    brandBlue: BRAND_BLUE,
    brandIndigo: BRAND_INDIGO,
    brandEmerald: BRAND_EMERALD,
    brandRed: BRAND_RED,
    brandAmber: BRAND_AMBER,
    glassBackground: "rgba(255, 255, 255, 0.8)",
    glassBorder: "rgba(15, 23, 42, 0.08)",
  },
};