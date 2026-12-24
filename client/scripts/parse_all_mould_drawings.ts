import fs from 'fs';
import path from 'path';
import { PDFParse } from 'pdf-parse';

async function parsePdf(filePath: string) {
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: buf });
  const textObj = await parser.getText();
  return textObj.text;
}

async function main() {
  const basePath = 'C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank';
  const files = [
    path.join(basePath, '15 KL Tank', 'PW-01(M).pdf'),
    path.join(basePath, '15 KL Tank', 'PW-02(M).pdf'),
    path.join(basePath, '45 KL Tank', 'PW-01(M).pdf'),
    path.join(basePath, '45 KL Tank', 'PW-02(M).pdf'),
    path.join(basePath, '50 KL Tank', 'PW-01(M).pdf'),
    path.join(basePath, '50 KL Tank', 'PW-02(M1).pdf'),
    path.join(basePath, 'Unsize', '30 KL Top 25 KL Load Tank', '30KLD-PW-01(M).pdf'),
    path.join(basePath, 'Unsize', '30 KL Top 25 KL Load Tank', '30KLD-PW-02(M) (1).pdf'),
  ];

  for (const f of files) {
    console.log('\n======================================================');
    console.log('FILE:', path.basename(f), 'in', path.dirname(f).split('\\').pop());
    const txt = await parsePdf(f);
    if (!txt) {
      console.log('NOT FOUND');
      continue;
    }
    // Print all lines that have dimensions, schedules, or titles
    const lines = txt.split('\n').map(l => l.trim()).filter(Boolean);
    console.log('TOTAL EXTRACTED LINES:', lines.length);
    console.log('PREVIEW (first 60 lines):');
    console.log(lines.slice(0, 60).join('\n'));
  }
}

main();
