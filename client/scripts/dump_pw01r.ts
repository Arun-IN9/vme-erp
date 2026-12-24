import fs from 'fs';
import path from 'path';
import { PDFParse } from 'pdf-parse';

async function main() {
  const filePath = 'C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-01(R).pdf';
  if (!fs.existsSync(filePath)) {
    console.error('File not found:', filePath);
    return;
  }
  const buf = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: buf });
  const doc = await (parser as any).load();
  const numPages = doc.numPages;
  console.log('Pages:', numPages);
  for (let p = 1; p <= numPages; p++) {
    const page = await doc.getPage(p);
    const textContent = await page.getTextContent();
    console.log('=== PAGE ' + p + ' ===');
    const items = textContent.items.map((it: any) => ({
      str: it.str,
      x: Math.round(it.transform[4]),
      y: Math.round(it.transform[5]),
      h: Math.round(it.height || it.transform[0]),
    })).filter((it: any) => it.str.trim().length > 0);
    items.sort((a: any, b: any) => b.y - a.y || a.x - b.x);
    for (const it of items) {
      console.log(`[X:${it.x}, Y:${it.y}, H:${it.h}] "${it.str}"`);
    }
  }
}
main();
