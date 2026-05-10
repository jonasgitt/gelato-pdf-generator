import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';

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

async function fetchImage(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch image from ${url}: ${response.status} ${response.statusText}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

function mmToPoints(mm: number): number {
  return mm * MM_TO_POINTS;
}

async function generatePDF(inputPath: string): Promise<void> {
  // Read and parse input JSON
  const inputData: InputData = JSON.parse(readFileSync(inputPath, 'utf-8'));
  const { orderId, pages } = inputData;

  // Sort pages by pageNumber
  pages.sort((a, b) => a.pageNumber - b.pageNumber);

  // Calculate sizes
  const trimWidth = mmToPoints(148);
  const trimHeight = mmToPoints(400);
  const bleed = mmToPoints(4);
  const physicalWidth = trimWidth + 2 * bleed;
  const physicalHeight = trimHeight + 2 * bleed;

  // Content margins: 4mm outer, 8mm binding (left)
  const leftMargin = mmToPoints(8);
  const rightMargin = mmToPoints(4);
  const topMargin = mmToPoints(4);
  const bottomMargin = mmToPoints(4);

  const contentWidth = physicalWidth - leftMargin - rightMargin;
  const contentHeight = physicalHeight - topMargin - bottomMargin;
  const contentX = leftMargin;
  const contentY = bottomMargin;

  // Create PDF
  const pdf = await PDFDocument.create();

  // Set metadata
  pdf.setTitle(orderId);
  pdf.setProducer('gelato-pdf-generator');

  // Embed Helvetica font (even though no text is drawn, per instructions)
  const helveticaFont = await pdf.embedFont(StandardFonts.Helvetica);

  // Process each page
  for (const pageData of pages) {
    const { pageNumber, imageUrl } = pageData;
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

    // Draw image to fill content area, maintaining aspect ratio, centered, no upscale
    const imageWidth = embeddedImage.width;
    const imageHeight = embeddedImage.height;
    const scaleX = contentWidth / imageWidth;
    const scaleY = contentHeight / imageHeight;
    const scale = Math.min(scaleX, scaleY, 1); // No upscale

    const scaledWidth = imageWidth * scale;
    const scaledHeight = imageHeight * scale;
    const x = contentX + (contentWidth - scaledWidth) / 2;
    const y = contentY + (contentHeight - scaledHeight) / 2;

    page.drawImage(embeddedImage, {
      x,
      y,
      width: scaledWidth,
      height: scaledHeight,
    });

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