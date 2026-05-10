import { StandardFonts, rgb } from 'pdf-lib';

export const FONTS = {
  regular: StandardFonts.Helvetica,
  bold: StandardFonts.HelveticaBold,
  light: StandardFonts.HelveticaOblique,
};

export const FONT_SIZES = {
  title: 22,
  year: 22,
  coverYear: 48,
  dayLabel: 7,
  weekNumber: 5,
  day: 11,
};

export const COLORS = {
  title: rgb(0.15, 0.15, 0.15),
  year: rgb(0.15, 0.15, 0.15),
  coverYear: rgb(0.15, 0.15, 0.15),
  dayLabel: rgb(0.4, 0.4, 0.4),
  dayLabelSunday: rgb(0.85, 0.2, 0.2),
  weekNumber: rgb(0.6, 0.6, 0.6),
  day: rgb(0.15, 0.15, 0.15),
  dayMuted: rgb(0.78, 0.78, 0.78),
  daySunday: rgb(0.85, 0.2, 0.2),
  gridLine: rgb(0.75, 0.75, 0.75),
};