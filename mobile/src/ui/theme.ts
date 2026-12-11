/** StudAura's look: deep navy from the logo, a warm amber for highlights, calm paper surfaces. */
export const colors = {
  navy: "#0B1630",
  navy2: "#13294B",
  navySoft: "#1E3A66",
  amber: "#F6B73C",
  amberDeep: "#E08A12",
  amberSoft: "#FFF4DC",
  bg: "#F4F6FB",
  surface: "#FFFFFF",
  line: "#E3E8F2",
  ink: "#0E1A33",
  muted: "#5D6B85",
  faint: "#94A0B8",
  green: "#15936B",
  greenSoft: "#E3F6EF",
  red: "#D2475A",
  redSoft: "#FDEBEE",
  blue: "#3B6FE0",
  blueSoft: "#E8EFFD",
  violet: "#7B5CE0",
  violetSoft: "#EFEAFD",
} as const;

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 } as const;

export const type = {
  hero: { fontSize: 30, fontWeight: "800" as const, letterSpacing: -0.6 },
  title: { fontSize: 26, fontWeight: "800" as const, letterSpacing: -0.5 },
  heading: { fontSize: 18, fontWeight: "700" as const, letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  tiny: { fontSize: 12, fontWeight: "700" as const, letterSpacing: 0.6 },
} as const;

export const shadow = {
  shadowColor: "#0B1630",
  shadowOpacity: 0.08,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
  elevation: 3,
} as const;
