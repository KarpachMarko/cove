import type { Config } from 'tailwindcss';
import nativewind from 'nativewind/preset';
import { colors } from './src/theme/tokens';
export default {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [nativewind],
  theme: {
    extend: {
      colors,
    },
  },
  plugins: [],
} satisfies Config;
