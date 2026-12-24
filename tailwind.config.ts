import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        nothing: {
          red: "#D71921",
          obsidian: "#09090B",
          surface: "#141417",
        },
      },
    },
  },
  plugins: [],
};
export default config;
