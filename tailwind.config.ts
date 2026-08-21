import type { Config } from "tailwindcss";

// Design tokens from the UI spec §2. Colours reference CSS custom properties
// (defined in tokens.css) so the org accent can be swapped at runtime.
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        accent: "var(--accent)",
        "accent-soft": "var(--accent-soft)",
        "accent-deep": "var(--accent-deep)",
        "accent-glow": "var(--accent-glow)",
        bg: "var(--bg)",
        surface: "var(--surface)",
        "surface-hover": "var(--surface-hover)",
        ink: "var(--ink)",
        "ink-2": "var(--ink-2)",
        "ink-3": "var(--ink-3)",
        line: "var(--line)",
        "line-strong": "var(--line-strong)",
        "wa-green": "var(--wa-green)",
        "wa-green-soft": "var(--wa-green-soft)",
        "wa-green-deep": "var(--wa-green-deep)",
        "good-bg": "#ecfdf5",
        "good-text": "#047857",
        "warn-bg": "#fffbeb",
        "warn-text": "#b45309",
        "crit-bg": "#fef2f2",
        "crit-text": "#b91c1c",
        "neutral-bg": "#f1f5f9",
        "neutral-text": "#475569",
        "vacant-bg": "#f0fdf4",
        "vacant-text": "#15803d",
      },
      boxShadow: {
        card: "0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.05)",
        "card-hover": "0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 8px 10px -6px rgba(15, 23, 42, 0.04)",
        glow: "0 0 20px -3px var(--accent-glow)",
      },
      fontFamily: {
        sans: ["'Plus Jakarta Sans'", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      borderColor: { DEFAULT: "var(--line)" },
    },
  },
  plugins: [],
};

export default config;
