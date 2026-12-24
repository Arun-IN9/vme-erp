import fs from 'fs';
import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.js';

async function renderPdfToPng(pdfPath: string, outputPath: string) {
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data }).promise;
  const page = await doc.getPage(1);
  const scale = 2.0; // High resolution
  const viewport = page.getViewport({ scale });
  
  const canvas = createCanvas(viewport.width, viewport.height);
  const context = canvas.getContext('2d');
  
  await page.render({
    canvasContext: context as any,
    viewport,
  }).promise;
  
  const buffer = canvas.toBuffer('image/png');
  fs.writeFileSync(outputPath, buffer);
  console.log(`Rendered ${pdfPath} to ${outputPath} (${viewport.width}x${viewport.height}, ${buffer.length} bytes)`);
}

const inputPdf = 'C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-01(R).pdf';
const outputPng = 'C:\\Users\\Admin\\.gemini\\antigravity-ide\\brain\\3eb8e75e-2d7d-484f-869c-7a4977ba6b6a\\pw01r_reference.png';
renderPdfToPng(inputPdf, outputPng);
