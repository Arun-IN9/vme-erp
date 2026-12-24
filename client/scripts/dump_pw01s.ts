import fs from 'fs';
import { PDFParse } from 'pdf-parse';

async function main() {
  const buf = fs.readFileSync('C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-01(S).pdf');
  const parser = new PDFParse({ data: buf });
  const doc = await (parser as any).load();
  const page = await doc.getPage(1);
  const textContent = await page.getTextContent();
  const items = textContent.items.map((it: any) => ({
    str: it.str,
    x: Math.round(it.transform[4]),
    y: Math.round(it.transform[5]),
  })).filter((it: any) => it.str.trim().length > 0);
  items.sort((a: any, b: any) => b.y - a.y || a.x - b.x);
  console.log('=== BBS ROWS FROM PW-01(S) ===');
  items.forEach((it: any) => console.log(`[${it.x}, ${it.y}] "${it.str}"`));
}
main();
