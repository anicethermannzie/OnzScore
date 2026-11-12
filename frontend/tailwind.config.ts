import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class'],
  content: [
    './src/pages/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
    './src/app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '1.5rem',
      screens: { '2xl': '1440px' },
    },
    extend: {
      colors: {
        border:     'hsl(var(--border))',
        input:      'hsl(var(--input))',
        ring:       'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT:    'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT:    'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT:    'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT:    'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT:    'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT:    'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT:    'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },

        // ── Market signal colours ──────────────────────────────────────────
        // Used only where colour carries data meaning: price up / down / hold,
        // home / away / draw, value / no-value. Never decorative.
        up:   { DEFAULT: 'hsl(var(--up))',   soft: 'hsl(var(--up) / 0.12)' },
        down: { DEFAULT: 'hsl(var(--down))', soft: 'hsl(var(--down) / 0.12)' },
        hold: { DEFAULT: 'hsl(var(--hold))', soft: 'hsl(var(--hold) / 0.12)' },
        // ── Reward / VIP gold ──────────────────────────────────────────────
        // Rule: green = analysis, gold = what pays or is earned (VIP, upgrade
        // buttons, locks, referral rewards). Never use gold for model data.
        vip: { DEFAULT: '#C99A2E', foreground: '#271A04' },
        // ── OnzScore brand palette (see DESIGN.md) ─────────────────────────
        // `muted` is taken by shadcn (fills, with muted-foreground as secondary
        // text), so the brand secondary text colour is `ink-muted`
        // (== --muted-foreground). Values are mirrored in globals.css and
        // checked by src/styles/tokens.test.ts.
        ink:       { DEFAULT: '#10231C', muted: '#54645E' },
        chalk:     '#CFDCD4',   // Sauge hairline (was #E3ECE7)
        pitch:     { DEFAULT: '#0A4F3A', 2: '#0C5A43' },
        mint:      '#12C892',
        // Gold is VIP only. `gold` is for fills and borders (2.6:1 on white,
        // never for text); text uses `gold-text`, tint uses `gold-bg`.
        gold:      { DEFAULT: '#C99A2E', text: '#85601C', bg: '#FBF4E2' },
        loss:      '#E4A29C',
        // v3 shell surfaces (DESIGN.md, "Shell"): page field, quiet green tint
        // (icon tiles, active tab, strongest figure), side-menu surface.
        field:     '#E4ECE7',   // Sauge canvas (was #F3F6F4)
        tint:      { DEFAULT: '#E7F0EC', strong: '#E7F4EE' },
        menu:      '#F7F9F8',
        // "Sauge" surfaces of the public page: a soft sage canvas, an off-white that does not glare,
        // a deeper sage for quiet panels, and the hairline between them (DESIGN.md, "Public page").
        canvas:    '#E4ECE7',
        surface:   '#F6F9F7',
        sage:      '#D9E6DE',
        edge:      '#CFDCD4',
        panel: {
          DEFAULT: 'hsl(var(--panel))',
          raised:  'hsl(var(--panel-raised))',
        },
      },
      borderRadius: {
        lg: 'var(--radius)',                       // 4px — data panels
        md: 'calc(var(--radius) - 1px)',           // 3px
        sm: 'calc(var(--radius) - 2px)',           // 2px — chips, ticks
        hero:  '24px',                             // hero blocks, pitch
        block: '20px',                             // content blocks
        btn:   '14px',                             // buttons
        card:  '16px',                             // v3 white blocks on the field
        bar:   '32px',                             // v3 floating bottom bar
      },
      boxShadow: {
        hero: '0 22px 44px -28px rgba(10,79,58,.6)',
        gold: '0 20px 40px -26px rgba(133,96,28,.7)',
        bar:  '0 16px 36px -14px rgba(10,79,58,.38), 0 2px 6px -2px rgba(10,79,58,.12)',
        menu: '18px 0 44px -22px rgba(16,35,28,.55)',
        // Premium depth: a hairline contact shadow plus a long soft one, tinted with the ink, never grey.
        block: '0 1px 2px rgba(16,35,28,.05), 0 12px 28px -18px rgba(16,35,28,.22)',
        btn:   '0 1px 2px rgba(10,79,58,.28), 0 10px 20px -12px rgba(10,79,58,.6)',
        phone: '0 2px 4px rgba(16,35,28,.12), 0 34px 60px -30px rgba(10,79,58,.6)',
        top:   '0 10px 22px -16px rgba(5,40,29,.7)',
      },
      // Weights stop at 700: the heavier utilities are pinned to it.
      fontWeight: { extrabold: '700', black: '700' },
      fontFamily: {
        // Plus Jakarta Sans for text, Fraunces for titles (see app/layout.tsx). There is no
        // monospace face in the interface: `font-mono` is kept so existing markup still
        // compiles, but it resolves to the sans stack (figures stay aligned through
        // font-variant-numeric: tabular-nums, see globals.css).
        sans:    ['var(--font-body)', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', '"Times New Roman"', 'serif'],
        mono:    ['var(--font-body)', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
      },
      letterSpacing: {
        label: '0.18em',   // uppercase micro-labels
        snug: '-0.01em',   // titles inside lists and blocks
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
        'live-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
        'flash-up': {
          '0%':   { backgroundColor: 'hsl(var(--up) / 0.28)' },
          '100%': { backgroundColor: 'transparent' },
        },
        'flash-down': {
          '0%':   { backgroundColor: 'hsl(var(--down) / 0.28)' },
          '100%': { backgroundColor: 'transparent' },
        },
        'ticker': {
          from: { transform: 'translateX(0)' },
          to:   { transform: 'translateX(-50%)' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up':   'accordion-up 0.2s ease-out',
        'live-pulse':     'live-pulse 1.4s steps(2, jump-none) infinite',
        'flash-up':       'flash-up 0.9s ease-out',
        'flash-down':     'flash-down 0.9s ease-out',
        'ticker':         'ticker 40s linear infinite',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};

export default config;
