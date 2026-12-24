import fs from 'fs';

const stream = fs.readFileSync('scripts/pw01r_stream_5.txt', 'latin1');
console.log('Stream 5 length:', stream.length);

// Let's find text operators and their preceding coordinates (cm, Tm, Td, etc.)
const textOps: { text: string; x: number; y: number }[] = [];
// Also check BT ... ET
const btMatches = stream.matchAll(/BT([\s\S]*?)ET/g);
for (const match of btMatches) {
  const block = match[1];
  // Find Tm or Td
  // Tm format: a b c d e f Tm
  const tmMatch = block.match(/([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+Tm/);
  // Tj or TJ
  const tjMatch = block.match(/\(([^)]+)\)\s*Tj/);
  if (tmMatch && tjMatch) {
    textOps.push({
      text: tjMatch[1],
      x: parseFloat(tmMatch[5]),
      y: parseFloat(tmMatch[6]),
    });
  }
}
console.log('Found texts in Stream 5:', textOps.length);
textOps.sort((a, b) => b.y - a.y || a.x - b.x);
for (const t of textOps.slice(0, 100)) {
  console.log(`[X:${t.x.toFixed(1)}, Y:${t.y.toFixed(1)}] "${t.text}"`);
}
