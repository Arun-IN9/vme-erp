import fs from 'fs';

const items: { str: string; x: number; y: number; h: number }[] = JSON.parse(
  fs.readFileSync('scripts/pw01r_all_texts.json', 'utf8')
);

console.log(`Total items: ${items.length}`);

// Page dimensions in PDF points:
// Usually A3 is 1191 x 842 points (or 842 x 1191)
// Let's check min and max coordinates
const minX = Math.min(...items.map(it => it.x));
const maxX = Math.max(...items.map(it => it.x));
const minY = Math.min(...items.map(it => it.y));
const maxY = Math.max(...items.map(it => it.y));
console.log(`Bounds: X: ${minX} to ${maxX}, Y: ${minY} to ${maxY}`);

// Find title block items (typically on the right: X > 950)
const titleBlockItems = items.filter(it => it.x >= 950);
console.log('\n=== TITLE BLOCK (X >= 950) ===');
titleBlockItems.forEach(it => console.log(`[X:${it.x}, Y:${it.y}] "${it.str}"`));

// Drawing area items (X < 950)
const drawingItems = items.filter(it => it.x < 950);
console.log('\n=== DRAWING AREA ITEMS (X < 950) ===');

// Categorize by Y and X:
// Views identified in previous dump:
// 1. ELEVATION REINF: Y: 290 to 730, X: 100 to 550
// 2. SECTION 1 (Vertical section): Y: 300 to 730, X: 650 to 900
// 3. SECTION 2 (Horizontal section): Y: 60 to 200, X: 100 to 550
// 4. U-BAR DETAIL (View 3): Y: 20 to 180, X: 700 to 920

const elevationItems = drawingItems.filter(it => it.y >= 280 && it.x < 600);
const section1Items = drawingItems.filter(it => it.y >= 280 && it.x >= 600);
const section2Items = drawingItems.filter(it => it.y < 280 && it.x < 650);
const ubarItems = drawingItems.filter(it => it.y < 280 && it.x >= 650);

console.log('\n--- ELEVATION REINF (View A) ---');
elevationItems.sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => console.log(`[X:${it.x}, Y:${it.y}] "${it.str}"`));

console.log('\n--- SECTION 1 (View 1 - Vertical Section) ---');
section1Items.sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => console.log(`[X:${it.x}, Y:${it.y}] "${it.str}"`));

console.log('\n--- SECTION 2 (View 2 - Horizontal Section) ---');
section2Items.sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => console.log(`[X:${it.x}, Y:${it.y}] "${it.str}"`));

console.log('\n--- U-BAR DETAIL (View 3) ---');
ubarItems.sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => console.log(`[X:${it.x}, Y:${it.y}] "${it.str}"`));
