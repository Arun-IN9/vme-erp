import fs from 'fs';
import path from 'path';
import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.js';

async function main() {
  const pdfPath = 'C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-02(M).pdf';
  console.log('Checking file:', pdfPath);
  if (!fs.existsSync(pdfPath)) {
    console.error('File not found!');
    return;
  }
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data }).promise;
  const page = await doc.getPage(1);
  const scale = 2.0;
  const viewport = page.getViewport({ scale });
  const canvas = createCanvas(viewport.width, viewport.height);
  const context = canvas.getContext('2d');
  await page.render({ canvasContext: context as any, viewport }).promise;

  const brainDir = 'C:\\Users\\Admin\\.gemini\\antigravity-ide\\brain\\81d534ed-2c98-413a-a0d6-f848aa580178';
  if (!fs.existsSync(brainDir)) fs.mkdirSync(brainDir, { recursive: true });

  const outPng = path.join(brainDir, 'pw02m_reference.png');
  fs.writeFileSync(outPng, canvas.toBuffer('image/png'));
  console.log('Saved PNG to:', outPng, `(${viewport.width}x${viewport.height})`);

  const textContent = await page.getTextContent();
  const items = textContent.items.map((it: any) => ({
    str: it.str,
    x: Math.round(it.transform[4]),
    y: Math.round(it.transform[5]),
  })).filter((it: any) => it.str.trim().length > 0);
  items.sort((a: any, b: any) => b.y - a.y || a.x - b.x);

  const outJson = path.join(brainDir, 'pw02m_text.json');
  fs.writeFileSync(outJson, JSON.stringify(items, null, 2));
  console.log('Total text items extracted:', items.length);

  // Print summary of text elements
  console.log('\n--- EXTRACTED TEXT HIGHLIGHTS ---');
  items.forEach((it: any) => {
    if (it.str.length > 2 || /\d/.test(it.str)) {
      console.log(`[${it.x}, ${it.y}]: "${it.str}"`);
    }
  });
}

main().catch(console.error);
