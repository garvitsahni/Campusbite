/** @type {import('tailwindcss').Config} */

// Tokens live in src/index.css as --cb-* CSS variables (light + dark).
// Colours are rgb(var(--cb-x-rgb) / alpha) so Tailwind opacity modifiers work.
const token = (name) => `rgb(var(--cb-${name}-rgb) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: token("primary"),
          ink: token("primary-ink"),
        },
        bg: token("bg"),
        surface: token("surface"),
        "surface-2": token("surface-2"),
        text: token("text"),
        muted: token("muted"),
        border: token("border"),
        success: token("success"),
        warning: token("warning"),
        danger: {
          DEFAULT: token("danger"),
          ink: token("danger-ink"),
        },
        veg: token("veg"),
        nonveg: token("nonveg"),
      },
      fontFamily: {
        display: ["Fraunces", "Georgia", "serif"],
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      boxShadow: {
        soft: "var(--cb-shadow)",
      },
      borderRadius: {
        card: "16px",
        input: "10px",
      },
      keyframes: {
        "sheet-in": {
          "0%": { transform: "translateY(24px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
        "fade-in": {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
      },
      animation: {
        "sheet-in": "sheet-in 200ms ease-out",
        "fade-in": "fade-in 150ms ease-out",
      },
    },
  },
  plugins: [],
};
