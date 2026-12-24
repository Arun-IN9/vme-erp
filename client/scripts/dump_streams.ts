import fs from 'fs';
import zlib from 'zlib';

const buf = fs.readFileSync('C:\\Users\\Admin\\Desktop\\VME Drawings\\Tank Drawing\\PT Tank\\45 KL Tank\\PW-01(R).pdf');
const content = buf.toString('latin1');

// Find all streams
const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
let match;
let count = 0;
while ((match = streamRegex.exec(content)) !== null) {
  count++;
  let raw = Buffer.from(match[1], 'latin1');
  try {
    const uncompressed = zlib.inflateSync(raw).toString('latin1');
    console.log(`Stream ${count} (uncompressed ${uncompressed.length} bytes):`);
    // Print first 500 characters
    const lines = uncompressed.split('\n');
    console.log('Sample lines:', lines.slice(0, 30).join('\n'));
    fs.writeFileSync(`scripts/pw01r_stream_${count}.txt`, uncompressed);
  } catch (e) {
    // Might not be deflate compressed
    console.log(`Stream ${count} raw bytes: ${raw.length}`);
  }
}
console.log(`Total streams: ${count}`);
