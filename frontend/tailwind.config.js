/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],

  // Dark mode is the app's only theme, applied via a `dark` class on <html>
  // in index.html. Declaring the strategy explicitly (rather than relying on
  // the OS preference) keeps the palette deterministic across machines.
  darkMode: "class",

  theme: {
    extend: {
      colors: {
        // Surface ramp, dark to light. Named by role rather than by shade so
        // components read as intent ("surface-raised") instead of as a value.
        base: "#0a0d14",
        surface: {
          DEFAULT: "#121722",
          raised: "#1a2030",
          overlay: "#232b3d",
        },
        edge: {
          DEFAULT: "#2a3243",
          strong: "#3a4459",
        },
        content: {
          DEFAULT: "#e8edf7",
          muted: "#98a3b8",
          faint: "#6b7688",
        },
        brand: {
          DEFAULT: "#4f8cff",
          hover: "#6b9dff",
          muted: "#1e3a6b",
        },
        success: {
          DEFAULT: "#3ecf7e",
          muted: "#15361f",
        },
        danger: {
          DEFAULT: "#ff5c5c",
          muted: "#3d1717",
        },
        warn: {
          DEFAULT: "#f5b544",
          muted: "#3a2a10",
        },
      },

      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },

      borderRadius: {
        card: "0.875rem",
      },

      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(-6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          from: { opacity: "0", transform: "translateX(16px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
      },

      animation: {
        "fade-in": "fade-in 0.2s ease-out",
        "slide-in": "slide-in 0.25s ease-out",
        shimmer: "shimmer 1.6s infinite",
      },
    },
  },

  plugins: [],
};
