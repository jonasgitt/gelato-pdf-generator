import { PDFDocument, rgb, StandardFonts, PDFPage } from 'pdf-lib';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { FONTS, FONT_SIZES, COLORS } from './config';

interface PageData {
  pageNumber: number;
  type: string;
  imageUrl: string;
  month?: string;
  year?: number;
  monthIndex?: number;
}

interface InputData {
  orderId: string;
  format: string;
  startMonth: number;
  startYear: number;
  pages: PageData[];
}

const MM_TO_POINTS = 2.8346;

const MONTH_NAMES = [
  "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
  "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
];

const DAY_LABELS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

function mmToPoints(v: number): number {
  return v * MM_TO_POINTS;
}

function parseNumber(value: string | number | null | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

function getFirstDayMon0(year: number, monthIndex0: number): number {
  const d = new Date(year, monthIndex0, 1).getDay();
  return d === 0 ? 6 : d - 1;
}

function buildGrid(year: number, monthIndex0: number): { day: number; muted: boolean }[] {
  const total = getDaysInMonth(year, monthIndex0);
  const firstCol = getFirstDayMon0(year, monthIndex0);
  const prevMonthDays = getDaysInMonth(year, monthIndex0 - 1);
  const cells: { day: number; muted: boolean }[] = [];

  for (let i = 0; i < firstCol; i++) {
    const day = prevMonthDays - firstCol + 1 + i;
    cells.push({ day, muted: true });
  }

  for (let d = 1; d <= total; d++) {
    cells.push({ day: d, muted: false });
  }

  let next = 1;
  while (cells.length < 42) {
    cells.push({ day: next++, muted: true });
  }

  return cells;
}

function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

async function fetchImage(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch image from ${url}: ${response.status} ${response.statusText}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

function drawCalendarGrid(
  page: PDFPage,
  pageWidth: number,
  pageHeight: number,
  year: number,
  monthIndex0: number,
  fontRegular: any,
  fontBold: any,
  fontLight: any
): void {
  const PAGE_W = pageWidth;
  const PAGE_H = pageHeight;

  const blockX = mmToPoints(8);
  const blockW = PAGE_W - mmToPoints(16);
  const titleY = PAGE_H / 2 - mmToPoints(20);
  const yearStr = String(year);
  const yearWidth = fontRegular.widthOfTextAtSize(yearStr, FONT_SIZES.year);

  // Title and year
  page.drawText(MONTH_NAMES[monthIndex0], {
    x: blockX,
    y: titleY,
    size: FONT_SIZES.title,
    font: fontRegular,
    color: COLORS.title,
  });
  page.drawText(yearStr, {
    x: blockX + blockW - yearWidth,
    y: titleY,
    size: FONT_SIZES.year,
    font: fontRegular,
    color: COLORS.year,
  });

  // Day labels header
  const cols = 7;
  const colW = blockW / cols;
  const headerY = titleY - mmToPoints(10);

  DAY_LABELS.forEach((label, idx) => {
    const labelWidth = fontRegular.widthOfTextAtSize(label, FONT_SIZES.dayLabel);
    page.drawText(label, {
      x: blockX + colW * idx + (colW - labelWidth) / 2,
      y: headerY,
      size: FONT_SIZES.dayLabel,
      font: fontRegular,
      color: idx === 6 ? COLORS.dayLabelSunday : COLORS.dayLabel,
    });
  });

  // Grid
  const grid = buildGrid(year, monthIndex0);
  const rowH = mmToPoints(18);
  const gridTop = headerY - mmToPoints(6);
  const firstColOffset = getFirstDayMon0(year, monthIndex0);

  for (let r = 0; r < 6; r++) {
    const rowY = gridTop - rowH * r;
    page.drawLine({
      start: { x: blockX + mmToPoints(2), y: rowY },
      end: { x: blockX + blockW - mmToPoints(2), y: rowY },
      thickness: 0.5,
      color: COLORS.gridLine,
    });

    const dayInMonth = r * 7 - firstColOffset + 1;
    const refDate = new Date(year, monthIndex0, dayInMonth);
    page.drawText(String(isoWeek(refDate)), {
      x: blockX - mmToPoints(4),
      y: rowY - mmToPoints(7),
      size: FONT_SIZES.weekNumber,
      font: fontLight,
      color: COLORS.weekNumber,
    });

    for (let c = 0; c < cols; c++) {
      const cell = grid[r * 7 + c];
      if (!cell) continue;

      const dayStr = String(cell.day);
      const textWidth = fontBold.widthOfTextAtSize(dayStr, FONT_SIZES.day);
      const color = cell.muted
        ? COLORS.dayMuted
        : c === 6
          ? COLORS.daySunday
          : COLORS.day;

      page.drawText(dayStr, {
        x: blockX + colW * c + (colW - textWidth) / 2,
        y: rowY - mmToPoints(8),
        size: FONT_SIZES.day,
        font: cell.muted ? fontLight : fontBold,
        color,
      });
    }
  }
}

async function generatePDF(inputPath: string): Promise<void> {
  // Read and parse input JSON
  const inputData: InputData = JSON.parse(readFileSync(inputPath, 'utf-8'));
  const { orderId, pages, startYear } = inputData;

  // Sort pages by pageNumber
  pages.sort((a, b) => a.pageNumber - b.pageNumber);

  // Calculate sizes
  const trimWidth = mmToPoints(148);
  const trimHeight = mmToPoints(400);
  const bleed = mmToPoints(4);
  const physicalWidth = trimWidth + 2 * bleed;
  const physicalHeight = trimHeight + 2 * bleed;

  // Create PDF
  const pdf = await PDFDocument.create();

  // Set metadata
  pdf.setTitle(orderId);
  pdf.setProducer('gelato-pdf-generator');

  // Embed fonts
  const fontRegular = await pdf.embedFont(FONTS.regular);
  const fontBold = await pdf.embedFont(FONTS.bold);
  const fontLight = await pdf.embedFont(FONTS.light);

  // Process each page
  for (const pageData of pages) {
    const { pageNumber, imageUrl, type, month, year, monthIndex } = pageData;
    console.log(`Processing page ${pageNumber}...`);

    const page = pdf.addPage([physicalWidth, physicalHeight]);

    // Set BleedBox and TrimBox
    page.setBleedBox(0, 0, physicalWidth, physicalHeight);
    page.setTrimBox(bleed, bleed, trimWidth, trimHeight);

    // Check if page should be blank
    const isBlankPage = pageNumber === 2 || pageNumber === pages.length;
    if (isBlankPage) {
      console.log(`Page ${pageNumber} is blank (endpaper).`);
      continue;
    }

    // Fetch and embed image
    console.log(`Fetching image for page ${pageNumber}...`);
    const imageBytes = await fetchImage(imageUrl);

    let embeddedImage;
    try {
      embeddedImage = await pdf.embedJpg(imageBytes);
      console.log(`Embedded as JPG for page ${pageNumber}.`);
    } catch {
      try {
        embeddedImage = await pdf.embedPng(imageBytes);
        console.log(`Embedded as PNG for page ${pageNumber}.`);
      } catch (error) {
        throw new Error(`Failed to embed image for page ${pageNumber} (${imageUrl}): ${error}`);
      }
    }

    // For month pages with calendar grid, image goes in upper half
    if (type === 'month') {
      const imgArea = {
        x: mmToPoints(8),
        y: physicalHeight / 2,
        w: physicalWidth - mmToPoints(16),
        h: physicalHeight / 2 - mmToPoints(8),
      };

      const ratio = Math.min(imgArea.w / embeddedImage.width, imgArea.h / embeddedImage.height);
      const width = embeddedImage.width * ratio;
      const height = embeddedImage.height * ratio;

      page.drawImage(embeddedImage, {
        x: imgArea.x + (imgArea.w - width) / 2,
        y: imgArea.y + (imgArea.h - height),
        width,
        height,
      });

      // Draw calendar grid in lower half
      if (year !== undefined && monthIndex !== undefined) {
        drawCalendarGrid(page, physicalWidth, physicalHeight, year, monthIndex, fontRegular, fontBold, fontLight);
      }
    } else {
      // For cover pages, image in upper part, year below
      const imageHeight = physicalHeight * 0.8;
      const imageY = physicalHeight - imageHeight;
      const margin = mmToPoints(8);
      const maxW = physicalWidth - 2 * margin;
      const maxH = imageHeight - 2 * margin;
      const ratio = Math.min(maxW / embeddedImage.width, maxH / embeddedImage.height);
      const width = embeddedImage.width * ratio;
      const height = embeddedImage.height * ratio;

      page.drawImage(embeddedImage, {
        x: (physicalWidth - width) / 2,
        y: imageY + (imageHeight - height) / 2,
        width,
        height,
      });

      // Draw year below the image
      const yearStr = String(startYear);
      const yearWidth = fontRegular.widthOfTextAtSize(yearStr, FONT_SIZES.coverYear);
      page.drawText(yearStr, {
        x: (physicalWidth - yearWidth) / 2,
        y: imageY - mmToPoints(20), // 20mm below image
        size: FONT_SIZES.coverYear,
        font: fontRegular,
        color: COLORS.coverYear,
      });
    }

    console.log(`Page ${pageNumber} written.`);
  }

  // Save PDF
  const pdfBytes = await pdf.save({ useObjectStreams: false });

  // Ensure output directory exists
  const outputDir = './output';
  mkdirSync(outputDir, { recursive: true });

  // Write to file
  const outputPath = join(outputDir, `${orderId}.pdf`);
  writeFileSync(outputPath, pdfBytes);

  console.log(`PDF generated: ${outputPath}`);
}

async function main() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: npx tsx generate.ts <path-to-json>');
    process.exit(1);
  }

  try {
    await generatePDF(inputPath);
  } catch (error) {
    console.error('Error generating PDF:', error);
    process.exit(1);
  }
}

main();