import fs from 'fs';
import path from 'path';

// Read text chunks or stream objects from PDF directly without external library
function extractTextFromPdfBuffer(buf: Buffer): string[] {
  const content = buf.toString('latin1');
  const textMatches: string[] = [];
  // Look for text inside parenthesis in TJ or Tj operators: (some text) Tj or [(some) (text)] TJ
  const tjRegex = /\(([^)]+)\)\s*Tj/g;
  let match;
  while ((match = tjRegex.exec(content)) !== null) {
    textMatches.push(match[1]);
  }
  // Also look for BT ... ET text blocks
  const btRegex = /BT[\s\S]*?ET/g;
  while ((match = btRegex.exec(content)) !== null) {
    const block = match[0];
    const subMatch = block.match(/\(([^)]+)\)/g);
    if (subMatch) {
      for (const sm of subMatch) {
        textMatches.push(sm.slice(1, -1));
      }
    }
  }
  return textMatches;
}

function analyzeFolder(folderPath: string) {
  if (!fs.existsSync(folderPath)) {
    console.log('Folder does not exist:', folderPath);
    return;
  }
  const files = fs.readdirSync(folderPath);
  console.log(`\n=== FOLDER: ${path.basename(folderPath)} ===`);
  for (const f of files) {
    if (f.endsWith('.pdf') && (f.includes('PW-01') || f.includes('PW-02') || f.includes('PL-01'))) {
      const full = path.join(folderPath, f);
      const buf = fs.readFileSync(full);
      const texts = extractTextFromPdfBuffer(buf);
      console.log(`\n--- FILE: ${f} (Size: ${buf.length} bytes, extracted ${texts.length} tokens) ---`);
      // Filter interesting tokens (numbers > 50, words like LENGTH, GEOMETRY, RECESS, etc.)
      const interesting = texts.filter(t => t.length > 1 && !t.startsWith('/'));
      console.log('Tokens sample:', interesting.slice(0, 50).join(' | '));
    }
  }
}

const base = 'C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank';
const folders = [
  path.join(base, '15 KL Tank'),
  path.join(base, '45 KL Tank'),
  path.join(base, '50 KL Tank'),
  path.join(base, '50 KL Tank HD'),
  path.join(base, 'Unsize', '30 KL Top 25 KL Load Tank'),
];

for (const f of folders) {
  analyzeFolder(f);
}
