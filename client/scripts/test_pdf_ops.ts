import fs from 'fs';
import * as pdfjs from 'pdfjs-dist/build/pdf.js';

async function pdfToSvg(pdfPath: string, outputSvgPath: string) {
  const data = new Uint8Array(fs.readFileSync(pdfPath));
  const doc = await pdfjs.getDocument({ data }).promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 1.0 });
  console.log('Viewport:', viewport.width, viewport.height);
  const opList = await page.getOperatorList();
  console.log('Operator list count:', opList.fnArray.length);
  // Let's inspect what operators are in opList
  fs.writeFileSync('scripts/pw01r_ops.json', JSON.stringify({
    fnArray: Array.from(opList.fnArray).slice(0, 100),
    argsArray: opList.argsArray.slice(0, 100),
  }, null, 2));
  console.log('Done');
}

pdfToSvg('C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-01(R).pdf', 'scripts/test.svg');
