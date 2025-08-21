// scripts/driver.js
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const pdf = require('pdf-parse');
const { processPropertyDocument } = require('./processDocument');

const PDFs_DIR = path.resolve(__dirname, '../pdfs');
const OUT_DIR = path.resolve(__dirname, '../outputs');
const LOG_FILE = path.resolve(__dirname, '../logs/report.csv');

fs.mkdirSync(PDFs_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });

if (!fs.existsSync(LOG_FILE)) {
  fs.writeFileSync(LOG_FILE, 'file,method,pages,text_length,elapsed_ms\n');
}

// crea imágenes en una carpeta temporal y devuelve array ordenado de rutas
function runPdftoppmToTempDir(pdfPath) {
  // crear tmp dir dentro de OUT_DIR (p. ej. outputs/tmp-XXXXXX)
  const tmpDir = fs.mkdtempSync(path.join(OUT_DIR, 'tmp-'));
  const outPrefix = path.join(tmpDir, 'page'); // pdftoppm generará page-1.png, page-2.png...
  // Ejecutar pdftoppm (usa -r 300 si quieres mayor calidad)
  execFileSync('pdftoppm', [
    '-png', 
    '-cropbox',  // Respeta la orientación original
    '-r', '300', // Mayor resolución para mejor OCR
    pdfPath, 
    outPrefix
  ], { stdio: 'ignore' });

  // Leer imágenes y devolver rutas ordenadas por número de página
  const files = fs.readdirSync(tmpDir)
    .filter(f => f.startsWith('page-') && f.endsWith('.png'))
    .sort((a, b) => {
      const pa = parseInt(a.replace(/[^0-9]/g, ''), 10) || 0;
      const pb = parseInt(b.replace(/[^0-9]/g, ''), 10) || 0;
      return pa - pb;
    })
    .map(f => path.join(tmpDir, f));

  return { tmpDir, images: files };
}

function runTesseractOnImage(imgPath, lang = 'spa') {
  return execFileSync('tesseract', [imgPath, 'stdout', '-l', lang], { encoding: 'utf8' });
}

async function extractWithPdfParse(pdfPath) {
  const buffer = fs.readFileSync(pdfPath);
  const start = Date.now();
  const data = await pdf(buffer);
  const elapsed = Date.now() - start;
  return { text: data.text || '', pages: data.numpages || 0, elapsed };
}

async function ocrPdfWithCli(pdfPath, lang = 'spa') {
  const start = Date.now();
  // crear imágenes en tmp
  const { tmpDir, images } = runPdftoppmToTempDir(pdfPath);

  try {
    let full = '';
    for (const img of images) {
      const pageText = runTesseractOnImage(img, lang);
      full += `\n-- PAGE: ${path.basename(img)} --\n` + pageText;
    }
    const elapsed = Date.now() - start;
    return { text: full, pages: images.length, elapsed, tmpDir };
  } finally {
    // cleanup: eliminar tmpDir (a menos que el usuario requiera conservar imágenes)
    const keep = process.env.KEEP_PDF_IMAGES === '1' || process.env.KEEP_PDF_IMAGES === 'true';
    if (!keep) {
      try {
        // fs.rmSync disponible en Node 14+; usamos force para evitar crashes
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch (err) {
        console.warn('Warning: no se pudo eliminar tmpDir', tmpDir, err.message || err);
      }
    } else {
      console.log('KEEP_PDF_IMAGES active — imágenes guardadas en:', tmpDir);
    }
  }
}

async function processFile(file) {
  const fullPath = path.join(PDFs_DIR, file);
  console.log('Processing', file);

  const p1 = await extractWithPdfParse(fullPath);
  if ((p1.text || '').trim().length > 50) {
    const rawOut = {
      source: file,
      method: 'pdf-parse',
      pages: p1.pages,
      text_length: p1.text.length,
      extracted_text: p1.text,
      timings_ms: p1.elapsed
    };

    // Pasar por el parser de dominio (processPropertyDocument)
    let processed;
    try {
      processed = processPropertyDocument(rawOut);
    } catch (err) {
      console.error('Error parsing document with processPropertyDocument:', err);
      processed = null;
    }

    const finalOut = {
      raw: rawOut,
      parsed: processed && processed.parsed_data ? processed.parsed_data : null
    };

    fs.writeFileSync(path.join(OUT_DIR, `${file}.json`), JSON.stringify(finalOut, null, 2), 'utf8');
    fs.appendFileSync(LOG_FILE, `${file},pdf-parse,${p1.pages},${p1.text.length},${p1.elapsed}\n`);
    console.log(' -> extracted with pdf-parse (and processed)');
    return;
  }

  // 2) Si no hay texto suficiente, fallback OCR con pdftoppm + tesseract
  try {
    const p2 = await ocrPdfWithCli(fullPath);
    const rawOut = {
      source: file,
      method: 'tesseract-cli',
      pages: p2.pages,
      text_length: p2.text.length,
      extracted_text: p2.text,
      timings_ms: p2.elapsed
    };

    // Pasar por el parser de dominio (puede fallar, lo manejamos)
    let processed;
    try {
      processed = processPropertyDocument(rawOut);
    } catch (err) {
      console.error('Error parsing OCR document with processPropertyDocument:', err);
      processed = null;
    }

    const finalOut = {
      raw: rawOut,
      parsed: processed && processed.parsed_data ? processed.parsed_data : null
    };

    fs.writeFileSync(path.join(OUT_DIR, `${file}.ocr.json`), JSON.stringify(finalOut, null, 2), 'utf8');
    fs.appendFileSync(LOG_FILE, `${file},tesseract-cli,${p2.pages},${p2.text.length},${p2.elapsed}\n`);
    console.log(' -> extracted with tesseract-cli (and processed)');
    return;
  } catch (err) {
    console.error('OCR CLI failed for', file, err.message || err);
    fs.appendFileSync(LOG_FILE, `${file},error,0,0,0\n`);
  }
}


async function main() {
  const files = fs.readdirSync(PDFs_DIR).filter(f => f.toLowerCase().endsWith('.pdf'));
  if (files.length === 0) {
    console.log('No PDFs found in', PDFs_DIR);
    return;
  }
  for (const f of files) {
    try { await processFile(f); } catch (e) { console.error('Error processing', f, e); }
  }
  console.log('Done. Outputs in', OUT_DIR, 'report:', LOG_FILE);
}

main();
