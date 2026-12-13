/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: {
          DEFAULT: '#1C1A17',
          soft: '#2A2723',
          muted: '#4A453E',
        },
        ivory: {
          DEFAULT: '#FAF7F2',
          dark: '#F1EBE1',
        },
        beige: {
          DEFAULT: '#EAE3D8',
          dark: '#D9CEBE',
        },
        bronze: {
          light: '#C9A876',
          DEFAULT: '#A67C52',
          dark: '#8A6440',
        },
        ink: '#33302B',
      },
      fontFamily: {
        serif: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Inter"', 'system-ui', 'sans-serif'],
      },
      letterSpacing: {
        widest2: '0.2em',
      },
      keyframes: {
        fadeUp: {
          '0%': { opacity: '0', transform: 'translateY(24px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
      },
      animation: {
        'fade-up': 'fadeUp 0.7s ease both',
        'fade-in': 'fadeIn 0.5s ease both',
        marquee: 'marquee 30s linear infinite',
      },
    },
  },
  plugins: [],
};
