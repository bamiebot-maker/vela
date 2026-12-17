/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      colors: {
        vela: {
          bg: '#F6F7FC',
          indigo: '#5B67F1',
          indigoDark: '#4F46E5',
          soft: '#EEF0FF',
        },
      },
    },
  },
  plugins: [],
};
