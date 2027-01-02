import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config = {
  darkMode: "class",
  content: [
    './src/pages/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      // Architecture Spine AD-33 (Z-Index Layering Tiers), Rule 1: the four named Overlay/Chrome
      // tiers. The Local tier stays Tailwind's built-in bare scale (z-0/z-10/z-20/z-30) -- no
      // token added for it, per AD-33 Rule 1.
      zIndex: {
        chrome: '40',
        'overlay-sticky': '45',
        'overlay-modal': '50',
        'overlay-blocking': '60',
      },
      // Neobrutalist theme: Space Grotesk for the UI, JetBrains Mono for badges, dates and counters (`font-mono`).
      fontFamily: {
        sans: ['var(--font-space-grotesk)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      // Hard offset shadows in the ink colour (`--ink`, light on the dark theme). They replace Tailwind's soft shadows
      // everywhere (`shadow-sm` 2px, `shadow`/`shadow-md` 4px, `shadow-lg` 6px), so every card, popover and menu follows the theme.
      boxShadow: {
        sm: '2px 2px 0 0 hsl(var(--ink))',
        DEFAULT: '4px 4px 0 0 hsl(var(--ink))',
        md: '4px 4px 0 0 hsl(var(--ink))',
        lg: '6px 6px 0 0 hsl(var(--ink))',
        pressed: '1px 1px 0 0 hsl(var(--ink))',
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        "field-border": "hsl(var(--field-border))",
        ink: "hsl(var(--ink))",
        brand: {
          DEFAULT: "hsl(var(--brand))",
          foreground: "hsl(var(--brand-foreground))",
        },
        highlight: {
          DEFAULT: "hsl(var(--highlight))",
          foreground: "hsl(var(--highlight-foreground))",
        },
        "cta-bar": {
          DEFAULT: "hsl(var(--cta-bar))",
          foreground: "hsl(var(--cta-bar-foreground))",
        },
        pastel: {
          pink: "hsl(var(--pastel-pink))",
          violet: "hsl(var(--pastel-violet))",
          amber: "hsl(var(--pastel-amber))",
          mint: "hsl(var(--pastel-mint))",
          foreground: "hsl(var(--pastel-foreground))",
        },
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
          text: "hsl(var(--destructive-text))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        "wizard-primary": "hsl(var(--wizard-primary))",
        "wizard-secondary": "hsl(var(--wizard-secondary))",
        "nav-active-indicator": "hsl(var(--nav-active-indicator))",
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "heartbeat": {
          "0%, 100%": { transform: "scale(1)" },
          "50%": { transform: "scale(1.15)" },
        },
        // Owner prototype 2026-12-20 (event detail): the call-to-action presses itself like a stamp every few seconds, and wiggles once when scrolling stops.
        "cta-stamp": {
          "0%, 100%": { transform: "translate(0, 0)", boxShadow: "4px 4px 0 0 hsl(var(--ink))" },
          "6%": { transform: "translate(-2px, -2px)", boxShadow: "6px 6px 0 0 hsl(var(--ink))" },
          "12%": { transform: "translate(1px, 1px)", boxShadow: "1px 1px 0 0 hsl(var(--ink))" },
          "18%": { transform: "translate(0, 0)", boxShadow: "4px 4px 0 0 hsl(var(--ink))" },
        },
        // Story 16.11: the bell of a Scout filter rings twice, 3.2 s in all, when it is drawn on (WCAG 2.2.2: not endless; used with `motion-safe:` only).
        "bell-ring": {
          "0%, 100%": { transform: "rotate(0deg)" },
          "15%": { transform: "rotate(14deg)" },
          "30%": { transform: "rotate(-12deg)" },
          "45%": { transform: "rotate(8deg)" },
          "60%": { transform: "rotate(-6deg)" },
          "75%": { transform: "rotate(0deg)" },
        },
        "cta-wiggle": {
          "0%, 100%": { transform: "rotate(0deg) scale(1)" },
          "25%": { transform: "rotate(-2.5deg) scale(1.03)" },
          "50%": { transform: "rotate(2.5deg) scale(1.03)" },
          "75%": { transform: "rotate(-1.5deg) scale(1.01)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "heartbeat": "heartbeat 1.2s ease-in-out infinite",
        "cta-stamp": "cta-stamp 4.2s ease-in-out infinite",
        "cta-wiggle": "cta-wiggle 0.38s ease-in-out",
        "bell-ring": "bell-ring 1.6s ease-in-out 2",
      },
    },
  },
  plugins: [tailwindcssAnimate],
} satisfies Config;

export default config;
