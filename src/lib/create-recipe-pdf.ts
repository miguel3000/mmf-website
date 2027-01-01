import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_LEFT = 31.2;
const MARGIN_RIGHT = 564.0;
const TEXT_WIDTH = MARGIN_RIGHT - MARGIN_LEFT;
const STEP_INDENT = 59.5;

const COLOR_TITLE = rgb(0x4a / 255, 0x37 / 255, 0x28 / 255);
const COLOR_SECTION = rgb(0x6b / 255, 0x4e / 255, 0x37 / 255);
const COLOR_STEP_NUM = rgb(0x8b / 255, 0x73 / 255, 0x55 / 255);
const COLOR_BODY = rgb(0x2c / 255, 0x2c / 255, 0x2c / 255);
const COLOR_META = rgb(0x64 / 255, 0x64 / 255, 0x64 / 255);
const COLOR_LINE = rgb(0x6b / 255, 0x4e / 255, 0x37 / 255);

const FONT_TITLE_SIZE = 20.0;
const FONT_SECTION_SIZE = 14.0;
const FONT_BODY_SIZE = 10.0;
const FONT_META_SIZE = 9.0;
const LINE_HEIGHT = 15.6;
const ING_LINE_H = 16.0;

export interface RecipeData {
  title: string;
  portions: number;
  prepTime: number;
  cookTime: number;
  ingredients: string[];
  steps: string[];
  cuisine?: string;
  notes?: string;
}

function splitIngredients(items: string[]): [string[], string[]] {
  const groups: string[][] = [];
  let current: string[] = [];
  for (const item of items) {
    if (item.startsWith("---") && current.length > 0) {
      groups.push(current);
      current = [item];
    } else {
      current.push(item);
    }
  }
  if (current.length > 0) groups.push(current);

  const half = items.length / 2;
  const col1: string[] = [];
  for (const g of groups) {
    if (col1.length + g.length <= half + 1 || col1.length === 0) {
      col1.push(...g);
    } else {
      break;
    }
  }
  return [col1, items.slice(col1.length)];
}

function wrapText(
  text: string,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  fontSize: number,
  maxWidth: number,
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(test, fontSize) <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function createRecipePdf(recipe: RecipeData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - 27.0;

  function ensureSpace(needed: number) {
    if (y - needed < 40) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - 30;
    }
  }

  // Title (centered, bold)
  const titleW = fontBold.widthOfTextAtSize(recipe.title, FONT_TITLE_SIZE);
  const titleX = (PAGE_W - titleW) / 2;
  page.drawText(recipe.title, {
    x: titleX,
    y: y - FONT_TITLE_SIZE,
    size: FONT_TITLE_SIZE,
    font: fontBold,
    color: COLOR_TITLE,
  });
  y -= FONT_TITLE_SIZE + 15;

  // Brown divider line
  page.drawLine({
    start: { x: 70.87, y },
    end: { x: 524.41, y },
    thickness: 1.5,
    color: COLOR_LINE,
  });
  y -= 20;

  // Meta info (centered)
  const totalTime = recipe.prepTime + recipe.cookTime;
  const metaParts: string[] = [];
  if (recipe.portions) metaParts.push(`Porties: ${recipe.portions}`);
  metaParts.push(`Voorbereiding: ${recipe.prepTime}`);
  metaParts.push(`Bereiding: ${recipe.cookTime}`);
  metaParts.push(`Totale tijd: ${totalTime}`);
  const metaText = metaParts.join("    ");
  const metaW = fontReg.widthOfTextAtSize(metaText, FONT_META_SIZE);
  page.drawText(metaText, {
    x: (PAGE_W - metaW) / 2,
    y: y - FONT_META_SIZE,
    size: FONT_META_SIZE,
    font: fontReg,
    color: COLOR_META,
  });
  y -= 25;

  if (recipe.cuisine) {
    const cuisineText = `Keuken: ${recipe.cuisine}`;
    const cuisineW = fontReg.widthOfTextAtSize(cuisineText, FONT_META_SIZE);
    page.drawText(cuisineText, {
      x: (PAGE_W - cuisineW) / 2,
      y: y - FONT_META_SIZE,
      size: FONT_META_SIZE,
      font: fontReg,
      color: COLOR_META,
    });
    y -= 20;
  }

  y -= 15;

  // Ingredienten header
  page.drawText("Ingredienten", {
    x: MARGIN_LEFT,
    y: y - FONT_SECTION_SIZE,
    size: FONT_SECTION_SIZE,
    font: fontBold,
    color: COLOR_SECTION,
  });
  y -= FONT_SECTION_SIZE + 4;

  // Underline
  page.drawLine({
    start: { x: MARGIN_LEFT, y: y - 8 },
    end: { x: MARGIN_RIGHT, y: y - 8 },
    thickness: 0.5,
    color: COLOR_LINE,
  });
  y -= 18;

  // Ingredient list (2 columns)
  const COL_GAP = 14;
  const COL_W = (TEXT_WIDTH - COL_GAP) / 2;
  const COL1_X = MARGIN_LEFT;
  const COL2_X = MARGIN_LEFT + COL_W + COL_GAP;
  const BULLET_OFFSET = 17.0;

  const [col1Items, col2Items] = splitIngredients(recipe.ingredients);
  const ingYStart = y;

  let col1EndY = ingYStart;
  let col2EndY = ingYStart;

  for (const [colX, colItems, isCol1] of [
    [COL1_X, col1Items, true],
    [COL2_X, col2Items, false],
  ] as [number, string[], boolean][]) {
    let cy = ingYStart;
    for (const ing of colItems) {
      if (cy < 50) {
        page = doc.addPage([PAGE_W, PAGE_H]);
        cy = PAGE_H - 30;
      }
      if (ing.startsWith("---") && ing.endsWith("---")) {
        const header = ing.replace(/^-+\s*/, "").replace(/\s*-+$/, "");
        cy -= 4;
        page.drawText(header, {
          x: colX,
          y: cy - FONT_BODY_SIZE,
          size: FONT_BODY_SIZE,
          font: fontBold,
          color: COLOR_SECTION,
        });
        cy -= ING_LINE_H;
      } else {
        page.drawText("-  ", {
          x: colX,
          y: cy - FONT_BODY_SIZE,
          size: FONT_BODY_SIZE,
          font: fontReg,
          color: COLOR_BODY,
        });
        page.drawText(ing, {
          x: colX + BULLET_OFFSET,
          y: cy - FONT_BODY_SIZE,
          size: FONT_BODY_SIZE,
          font: fontReg,
          color: COLOR_BODY,
        });
        cy -= ING_LINE_H;
      }
    }
    if (isCol1) col1EndY = cy;
    else col2EndY = cy;
  }

  y = Math.min(col1EndY, col2EndY) - 8;

  // Bereiding header
  ensureSpace(80);
  page.drawText("Bereiding", {
    x: MARGIN_LEFT,
    y: y - FONT_SECTION_SIZE,
    size: FONT_SECTION_SIZE,
    font: fontBold,
    color: COLOR_SECTION,
  });
  y -= FONT_SECTION_SIZE + 4;

  page.drawLine({
    start: { x: MARGIN_LEFT, y: y - 8 },
    end: { x: 283.46, y: y - 8 },
    thickness: 0.5,
    color: COLOR_LINE,
  });
  y -= 18;

  // Steps
  const stepTextWidth = MARGIN_RIGHT - STEP_INDENT;
  for (let i = 0; i < recipe.steps.length; i++) {
    const step = recipe.steps[i];
    const lines = wrapText(step, fontReg, FONT_BODY_SIZE, stepTextWidth);
    const needed = lines.length * LINE_HEIGHT + 2;

    ensureSpace(needed + 20);

    page.drawText(`${i + 1}.`, {
      x: MARGIN_LEFT,
      y: y - FONT_BODY_SIZE,
      size: FONT_BODY_SIZE,
      font: fontBold,
      color: COLOR_STEP_NUM,
    });

    for (const line of lines) {
      page.drawText(line, {
        x: STEP_INDENT,
        y: y - FONT_BODY_SIZE,
        size: FONT_BODY_SIZE,
        font: fontReg,
        color: COLOR_BODY,
      });
      y -= LINE_HEIGHT;
    }
    y -= 2;
  }

  // Notes
  if (recipe.notes) {
    y -= 6;
    ensureSpace(80);
    page.drawText("Notes", {
      x: MARGIN_LEFT,
      y: y - FONT_SECTION_SIZE,
      size: FONT_SECTION_SIZE,
      font: fontBold,
      color: COLOR_SECTION,
    });
    y -= FONT_SECTION_SIZE + 14;

    const noteLines = wrapText(recipe.notes, fontReg, FONT_BODY_SIZE, TEXT_WIDTH);
    for (const line of noteLines) {
      page.drawText(line, {
        x: MARGIN_LEFT,
        y: y - FONT_BODY_SIZE,
        size: FONT_BODY_SIZE,
        font: fontReg,
        color: COLOR_BODY,
      });
      y -= LINE_HEIGHT;
    }
  }

  return doc.save();
}
