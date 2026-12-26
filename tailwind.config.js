/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx}',
    './hooks/**/*.{js,ts,jsx,tsx}',
    // SidebarContext builds the main-area offsets (lg:pl-[5rem], lg:pl-[calc(5rem+20rem)]).
    './contexts/**/*.{js,ts,jsx,tsx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Brand accent: light neon purple. Use primary-* for every accent (buttons,
        // selected tabs, focus rings, links, highlights); never a raw sky/blue/indigo/violet.
        // Contrast: white text needs 600 or darker (600 on white is 4.9:1); text on a dark
        // surface uses 300-400; text on a light surface uses 600-700.
        primary: {
          50: '#faf5ff',
          100: '#f3e8ff',
          200: '#e6d3ff',
          300: '#d4b3ff',
          400: '#bf8cff',
          500: '#a866ff',
          600: '#8f45f0',
          700: '#7630d0',
          800: '#5f25a6',
          900: '#4b1d82',
          950: '#2e0f55',
        },
      },
    },
  },
  plugins: [],
}

