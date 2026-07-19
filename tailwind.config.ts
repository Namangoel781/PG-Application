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
        bg: "var(--bg)",
        surface: "var(--surface)",
        ink: "var(--ink)",
        "ink-2": "var(--ink-2)",
        "ink-3": "var(--ink-3)",
        line: "var(--line)",
        "good-bg": "#e2f5e2",
        "good-text": "#0a6b0a",
        "warn-bg": "#fdf0d2",
        "warn-text": "#8a5b00",
        "crit-bg": "#fbe3e3",
        "crit-text": "#a32222",
        "neutral-bg": "#eef0f4",
        "neutral-text": "#5b6372",
        "vacant-bg": "#eafaf0",
        "vacant-text": "#0a7d3c",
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
