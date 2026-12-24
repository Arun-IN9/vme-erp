import fs from 'fs';
import path from 'path';
import { PDFParse } from 'pdf-parse';

async function dumpPdfTextWithCoords(filePath: string) {
  const buf = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: buf });
  const doc = await parser.load();
  const page = await doc.getPage(1);
  const textContent = await page.getTextContent();
  console.log(`=== TEXT ITEMS FOR ${path.basename(filePath)} ===`);
  const items = textContent.items.map((it: any) => ({
    str: it.str,
    x: Math.round(it.transform[4]),
    y: Math.round(it.transform[5]),
    h: Math.round(it.height || it.transform[0]),
  })).filter((it: any) => it.str.trim().length > 0);
  
  // Sort top to bottom, left to right
  items.sort((a: any, b: any) => b.y - a.y || a.x - b.x);
  for (const it of items) {
    console.log(`[X:${it.x}, Y:${it.y}, H:${it.h}] "${it.str}"`);
  }
}

const f = 'C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-01(M).pdf';
dumpPdfTextWithCoords(f);
