/** @type {import('tailwindcss').Config} */
// Colours and type come from the design canvas ("Final" boards). Every text colour
// here passes WCAG AA on ground, panel and raised; `edge` is the lightest border that
// passes 3:1 for inputs and buttons. Signal colours are for icons and dots only.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ground: "#0F1216",  // page
        side:   "#12161B",  // sidebar, source panel, alternate sections
        panel:  "#161B21",  // cards, inputs, trace
        raised: "#1C222A",  // your own messages, selected items
        foot:   "#0B0E11",  // footer
        rule:   "#262D36",  // dividers
        line:   "#2F3743",  // chip and quiet borders
        edge:   "#606C7C",  // input and button outlines (3:1)
        ink:    "#DDE3E9",  // text
        muted:  "#96A1AD",  // secondary text (6.1:1 on raised)
        dim:    "#8792A0",  // captions (5.1:1 on raised)
        brand:  { DEFAULT: "#FF7A3D", hover: "#FF8F5C" },  // actions and citation numbers
        matched: { DEFAULT: "#6CC5B8", soft: "#3E6B66" },  // trace bars: cited / read
        unused: "#3A4350",
        ok:   "#5FC28A",
        wait: "#E5B454",
        bad:  "#F06A5F",
      },
      fontFamily: {
        display: ['"Familjen Grotesk"', "system-ui", "sans-serif"],
        sans:    ["Onest", "system-ui", "sans-serif"],
        serif:   ["Newsreader", "Georgia", "serif"],
        mono:    ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      borderRadius: { DEFAULT: "7px", lg: "10px", xl: "12px" },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "none" } },
        "bar-grow": { from: { transform: "scaleX(0)" }, to: { transform: "scaleX(1)" } },
        sweep: { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(250%)" } },
        "sheet-up": { from: { transform: "translateY(100%)" }, to: { transform: "none" } },
      },
      animation: {
        "fade-up": "fade-up 180ms ease-out both",
        "bar-grow": "bar-grow 420ms cubic-bezier(.2,.7,.2,1) both",
        sweep: "sweep 1.4s ease-in-out infinite",
        "sheet-up": "sheet-up 220ms cubic-bezier(.2,.7,.2,1) both",
      },
    },
  },
  plugins: [],
};
