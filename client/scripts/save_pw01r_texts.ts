import fs from 'fs';
import { PDFParse } from 'pdf-parse';

async function main() {
  const buf = fs.readFileSync('C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-01(R).pdf');
  const parser = new PDFParse({ data: buf });
  const doc = await (parser as any).load();
  const page = await doc.getPage(1);
  const textContent = await page.getTextContent();
  const items = textContent.items.map((it: any) => ({
    str: it.str,
    x: Math.round(it.transform[4]),
    y: Math.round(it.transform[5]),
    h: Math.round(it.height || it.transform[0]),
  })).filter((it: any) => it.str.trim().length > 0);
  items.sort((a: any, b: any) => b.y - a.y || a.x - b.x);
  fs.writeFileSync('scripts/pw01r_all_texts.json', JSON.stringify(items, null, 2));
  console.log('Saved', items.length, 'text items');
}
main();
