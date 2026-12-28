import type { Config } from "tailwindcss";

const config: Config = {
    content: ["./src/**/*.{ts,tsx}"],
    theme: {
        extend: {
            colors: {
                navy: {
                    950: "#f4f6f9", 900: "#ffffff", 800: "#f4f6f9", 700: "#eef2f6", 600: "#e0e5ec", 500: "#cbd5e1",
                },
                indigo: {
                    50: "#eff5ff", 100: "#dce9ff", 200: "#bfd5fb",
                    300: "#8eb5f3", 400: "#638fe8", 500: "#4275dd",
                    600: "#2861d5", 700: "#214fb8", 800: "#1e4396", 900: "#1d3877", 950: "#13234b",
                },
                border: "hsl(var(--border))",
                input: "hsl(var(--input))",
                ring: "hsl(var(--ring))",
                background: "hsl(var(--background))",
                foreground: "hsl(var(--foreground))",
                primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
                secondary: { DEFAULT: "hsl(var(--secondary))", foreground: "hsl(var(--secondary-foreground))" },
                muted: { DEFAULT: "hsl(var(--muted))", foreground: "hsl(var(--muted-foreground))" },
                accent: { DEFAULT: "hsl(var(--accent))", foreground: "hsl(var(--accent-foreground))" },
                destructive: { DEFAULT: "hsl(var(--destructive))", foreground: "hsl(var(--destructive-foreground))" },
                card: { DEFAULT: "hsl(var(--card))", foreground: "hsl(var(--card-foreground))" },
                popover: { DEFAULT: "hsl(var(--popover))", foreground: "hsl(var(--popover-foreground))" },
                success: { DEFAULT: "hsl(var(--success))", foreground: "hsl(var(--success-foreground))" },
                warning: { DEFAULT: "hsl(var(--warning))", foreground: "hsl(var(--warning-foreground))" },
                info: { DEFAULT: "hsl(var(--info))", foreground: "hsl(var(--info-foreground))" },
            },
            fontFamily: {
                sans: ["var(--font-sans)", "Inter", "ui-sans-serif", "system-ui"],
                mono: ["var(--font-mono)", "JetBrains Mono", "ui-monospace", "monospace"],
            },
            fontSize: {
                xs: ["0.875rem", { lineHeight: "1.375rem" }],
                "2xs": ["0.75rem", { lineHeight: "1rem" }],
            },
            borderRadius: { lg: "var(--radius)", md: "calc(var(--radius) - 2px)", sm: "calc(var(--radius) - 4px)", xl: "12px" },
            boxShadow: {
                card: "0 1px 2px rgba(23,36,58,.035), 0 3px 10px rgba(23,36,58,.025)",
                elevated: "0 14px 44px -12px rgba(15,23,42,.20)",
            },
            animation: { "fade-in": "fade-in-up .2s ease-out", "slide-up": "fade-in-up .2s cubic-bezier(.16,1,.3,1)" },
            keyframes: { "fade-in-up": { "0%": { opacity: "0", transform: "translateY(4px)" }, "100%": { opacity: "1", transform: "translateY(0)" } } },
        },
    },
    plugins: [],
};

export default config;
