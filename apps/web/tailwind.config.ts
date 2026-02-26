import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#eef4ff",
          100: "#d9e5ff",
          200: "#b6ceff",
          300: "#85acff",
          400: "#5b87f7",
          500: "#3f67db",
          600: "#2f4fb8",
          700: "#274093",
          800: "#243876",
          900: "#1f315f",
        },
        accent: {
          50: "#ebfbf9",
          100: "#d1f5f0",
          200: "#a4eadf",
          300: "#72d8c9",
          400: "#40b7a8",
          500: "#2f9b8f",
          600: "#257c74",
          700: "#225f5a",
          800: "#214c49",
          900: "#1f3f3d",
        },
      },
      boxShadow: {
        panel: "0 16px 40px -24px rgba(15, 23, 42, 0.35)",
      },
      fontFamily: {
        sans: ["IBM Plex Sans", "Avenir Next", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
