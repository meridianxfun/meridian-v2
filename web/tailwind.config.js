/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "Inter", "system-ui", "sans-serif"],
        serif: ['"Instrument Serif"', "Georgia", "serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        swiss: {
          bg: "#FAFAF8",
          surface: "#FFFFFF",
          subtle: "#F3F4F6",
          ink: "#0B0D12",
          muted: "#525866",
          emerald: "#059669",
          violet: "#6D28D9",
        },
      },
    },
  },
  plugins: [],
};
