const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');
const { openWorkspaceView } = require('./sidebar-controls.cjs');

const root = path.resolve(__dirname, '..');
const name = 'scanned-notebook.pdf';
const bytes = fs.readFileSync(path.join(__dirname, 'mac-parity', name));
const id = crypto.createHash('sha256').update(bytes).digest('hex');
const colors = [[182, 69, 53], [43, 136, 87], [67, 93, 176]];

async function dropPDF(page, filename, pdf) {
  await page.evaluate(({ filename, data }) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(data)], filename, { type: 'application/pdf' }));
    document.querySelector('.app').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }, { filename, data: [...pdf] });
  await page.getByRole('heading', { name: filename, exact: true }).waitFor();
}

async function scanSwatches(page, filename) {
  await dropPDF(page, filename, fs.readFileSync(path.join(__dirname, 'mac-parity', filename)));
  await openWorkspaceView(page, 'Original');
  await page.locator('.pdf-toolbar').getByText('Exact original PDF · page 1 of 1').waitFor();
  await page.locator('.pdf-page-slot .textLayer[data-page="1"]').waitFor();
  return page.locator('.pdf-page-slot canvas').evaluate(canvas => [36, 96, 156].map(x =>
    Array.from(canvas.getContext('2d').getImageData(Math.floor(x * canvas.width / 192), Math.floor(canvas.height / 2), 1, 1).data).slice(0, 3)));
}

async function visibleEndPages(page) {
  await page.waitForFunction(() => {
    const host = document.querySelector('.pdf-continuous');
    if (!host || host.dataset.pdfZoom !== '50') return false;
    const box = host.getBoundingClientRect();
    const main = host.closest('.main-scroll');
    const viewport = main.getBoundingClientRect();
    if (box.top < viewport.top - 1 || box.bottom > viewport.bottom + 1 || main.scrollHeight > main.clientHeight + 1) return false;
    const slots = [...host.children].filter(slot => {
      const bounds = slot.getBoundingClientRect();
      return Math.min(bounds.bottom, box.bottom) - Math.max(bounds.top, box.top) > 5;
    });
    return slots.length >= 3 && slots.at(-1).dataset.pdfPage === '8' && slots.every(slot => {
      const canvas = slot.querySelector('canvas');
      if (!canvas?.height || !canvas.width) return false;
      const pixel = canvas.getContext('2d').getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
      const number = Number(slot.dataset.pdfPage);
      return Math.abs(pixel[0] - Math.round(number * 25.5)) < 3 && Math.abs(pixel[1] - 51) < 3 && Math.abs(pixel[2] - 179) < 3;
    });
  });
}

async function pageImage(page, number, facsimile = false) {
  const selector = facsimile ? `canvas[aria-label="Original PDF page ${number}"]`
    : `.pdf-page-slot[data-pdf-page="${number}"] canvas`;
  await page.waitForFunction(({ selector, color }) => {
    const canvas = document.querySelector(selector);
    if (!canvas?.width || !canvas.height) return false;
    const pixel = canvas.getContext('2d').getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
    return color.every((v, i) => Math.abs(v - pixel[i]) < 5);
  }, { selector, color: colors[number - 1] });
  const box = await page.locator(selector).boundingBox();
  assert.equal(box.width > box.height, number === 2, 'printed page orientation');
}

async function run() {
  const artifacts = path.join(root, 'test-artifacts');
  fs.mkdirSync(artifacts, { recursive: true });
  const dir = fs.mkdtempSync(path.join(artifacts, 'scanned-original-'));
  const settings = { onboardingCompletedVersion: 1, autoCheckUpdates: false, pdfExtractionMode: 'pdfOnly',
    mineruExecutable: path.join(dir, 'absent', 'mineru.exe'), ollamaBaseURL: 'http://127.0.0.1:9' };
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(settings));
  const executablePath = process.env.PAPERBRIDGE_TEST_EXECUTABLE;
  const launch = () => electron.launch({ executablePath,
    args: [...(executablePath ? [] : ['.']), '--user-data-dir=' + path.join(dir, 'profile')], cwd: root,
    env: { ...process.env, NODE_ENV: 'production', PAPERBRIDGE_WORKSPACE: dir, PAPERBRIDGE_TOOLS_ROOT: path.join(dir, 'tools') } });
  let app = await launch();
  const result = {};
  try {
    let page = await app.firstWindow();
    await page.locator('.welcome').waitFor();
    await dropPDF(page, name, bytes);
    await page.locator('.scan-notice').getByText('No selectable text in this PDF').waitFor();
    await pageImage(page, 1, true);
    result.canTranslate = await page.getByRole('button', { name: 'Translate Paper', exact: true }).isEnabled();
    await openWorkspaceView(page, 'Overview');
    result.canSummarize = await page.getByRole('button', { name: 'Generate summary', exact: true }).isEnabled();
    await openWorkspaceView(page, 'Full Translation');
    result.canTranslateFull = await page.getByRole('button', { name: 'Translate full paper', exact: true }).isEnabled();
    await openWorkspaceView(page, 'Paper');
    await page.getByLabel('Paper display mode').selectOption('source');
    for (const number of [1, 2, 3]) {
      if (number > 1) await page.getByRole('button', { name: 'Next page' }).click();
      await page.locator('.pdf-toolbar').getByText('Exact original PDF · page ' + number + ' of 3').waitFor();
      await pageImage(page, number);
    }
    await page.getByRole('button', { name: 'Previous page' }).click();
    await pageImage(page, 2);
    await page.getByRole('button', { name: 'Zoom in PDF' }).click();
    await page.getByLabel('PDF zoom level').getByText('125%').waitFor();
    const target = 55;
    await page.locator('.pdf-continuous').evaluate((host, offset) => {
      host.scrollTop = host.querySelector('[data-pdf-page="2"]').offsetTop + offset;
    }, target);
    const file = path.join(dir, 'papers', id + '.json');
    const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !(read().position.page === 2 && read().position.scrollByTab?.['Pdf:paperPdf:2'] > 40)) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const paper = read();
    result.paragraphs = paper.blocks.length;
    assert.ok(Math.abs(paper.position.scrollByTab['Pdf:paperPdf:2'] * 1.25 - target) < 2);
    result.originalSHA256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, 'pdfs', id + '.pdf'))).digest('hex');
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await page.locator('.pdf-toolbar').getByText('Exact original PDF · page 2 of 3').waitFor();
    await pageImage(page, 2);
    await page.waitForFunction(target => {
      const host = document.querySelector('.pdf-continuous');
      return host?.dataset.pdfZoom === '125' && Math.abs(host.scrollTop - host.querySelector('[data-pdf-page="2"]').offsetTop - target) < 2;
    }, target);
    // A late PDF.js resize of a preceding canvas cannot move the restored
    // anchor before React has committed the corresponding page dimensions.
    const shift = await page.locator('.pdf-continuous').evaluate(host => {
      const canvas = host.children[0].querySelector('canvas');
      const current = host.children[1];
      const before = current.offsetTop;
      const oldHeight = canvas.style.height;
      try {
        canvas.style.height = (canvas.clientHeight + 120) + 'px';
        return current.offsetTop - before;
      } finally {
        canvas.style.height = oldHeight;
      }
    });
    assert.equal(shift, 0, 'a pending bitmap size must not change the current PDF page');
    result.restoredPage = 2;
    await app.evaluate(({ dialog, shell }, destination) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [destination] });
      shell.showItemInFolder = () => {};
    }, dir);
    await page.getByRole('button', { name: 'More ···', exact: true }).click();
    await page.locator('.modal').getByRole('button', { name: 'Export Markdown Bundle', exact: true }).click();
    await page.getByText(/Exported .*original PDF to /).waitFor();
    const folder = path.join(dir, 'scanned-notebook_PaperBridge');
    assert.deepEqual(fs.readFileSync(path.join(folder, 'original.pdf')), bytes);
    function needsOCR(prefix) {
      const filename = fs.readdirSync(folder).find(name => name.startsWith(prefix) && name.endsWith('.md'));
      const markdown = fs.readFileSync(path.join(folder, filename), 'utf8');
      assert.equal((markdown.match(/!\[Original PDF page \d+\]/g) || []).length, 3);
      return /^> No selectable text was found\..*OCR/m.test(markdown);
    }
    result.translationNeedsOCR = needsOCR('paper_translation');
    result.bilingualNeedsOCR = needsOCR('paper_bilingual');
    assert.deepEqual(result, { canTranslate: false, canSummarize: false, canTranslateFull: false,
      paragraphs: 0, originalSHA256: id, restoredPage: 2, translationNeedsOCR: true, bilingualNeedsOCR: true });
    if (process.env.PAPERBRIDGE_MAC_REFERENCE) {
      const native = JSON.parse(fs.readFileSync(process.env.PAPERBRIDGE_MAC_REFERENCE, 'utf8'));
      assert.deepEqual(result, native.scannedNotebook, 'scanned paper and restored page match the Mac reader');
    }
    const slides = 'landscape-swatches.pdf';
    await dropPDF(page, slides, fs.readFileSync(path.join(__dirname, 'mac-parity', slides)));
    // Leave room for the inspector, OCR prompt and Paper controls. Count only
    // pages inside the actual reading area before and after the short-window resize.
    const tallViewport = { width: 1250, height: 1470 };
    await page.setViewportSize(tallViewport);
    for (const tab of ['Original', 'Paper']) {
      await openWorkspaceView(page, tab);
      if (tab === 'Paper') await page.getByLabel('Paper display mode').selectOption('source');
      await page.locator('.pdf-continuous canvas').first().waitFor();
      const zoomOut = page.getByRole('button', { name: 'Zoom out PDF' });
      await zoomOut.click();
      await zoomOut.click();
      await page.getByLabel('PDF zoom level').getByText('50%').waitFor();
      await page.locator('.pdf-continuous').evaluate(host => { host.scrollTop = host.scrollHeight; });
      await page.locator('.pdf-toolbar').getByText(/page 8 of 8/).waitFor();
      await page.locator('.pdf-panel > .scan-notice').waitFor();
      await visibleEndPages(page);
      await page.setViewportSize({ width: 1250, height: 970 });
      await page.waitForFunction(() => {
        const main = document.querySelector('.main-scroll');
        const host = main.querySelector('.pdf-continuous');
        return main.scrollHeight <= main.clientHeight + 1 && host.clientHeight >= 100;
      });
      await page.setViewportSize({ width: 1250, height: 650 });
      await page.locator('.pdf-continuous').evaluate(host => { host.scrollTop = host.scrollHeight; });
      await page.setViewportSize(tallViewport);
      await visibleEndPages(page);
    }
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await page.setViewportSize(tallViewport);
    await page.locator('.pdf-toolbar').getByText(/page 8 of 8/).waitFor();
    await visibleEndPages(page);
    const control = await scanSwatches(page, 'rgb-panel-control.pdf');
    const panel = await scanSwatches(page, 'jpx-panel.pdf');
    const fax = await scanSwatches(page, 'fax-calibration.pdf');
    assert.deepEqual(fax, [[0, 0, 0], [255, 255, 255], [255, 255, 255]], 'Group 4 scan ink and paper');
    assert.deepEqual(panel, control, 'JPEG 2000 and Flate carry the same unprofiled pixels');
    console.log(JSON.stringify({ jpeg2000: panel, flate: control, group4: fax }));
    const expected = [[192, 47, 40], [37, 162, 71], [48, 81, 205]];
    assert.deepEqual(panel, expected, 'Original PDF should render all three lossless JPEG 2000 swatches');
    if (process.env.PAPERBRIDGE_MAC_REFERENCE) {
      const mac = JSON.parse(fs.readFileSync(process.env.PAPERBRIDGE_MAC_REFERENCE, 'utf8'));
      assert.deepEqual(mac.jpxPanel, mac.rgbPanelControl, 'PDFKit reproduces its lossless control under its own DeviceRGB profile');
      assert.deepEqual(fax, mac.faxCalibration, 'Group 4 ink and paper match PDFKit');
      for (const [i, rgb] of mac.jpxPanel.entries()) {
        const others = rgb.filter((_, channel) => channel !== i);
        assert.ok(rgb[i] > Math.max(...others) + 40, 'PDFKit printed each distinct color');
      }
    }
    await page.context().setOffline(true);
    await page.waitForFunction(() => !navigator.onLine);
    const srgb = await scanSwatches(page, 'calibration-srgb.pdf');
    const linearFile = path.join(__dirname, 'mac-parity', 'calibration-linear.pdf');
    const checksum = crypto.createHash('sha256').update(fs.readFileSync(linearFile)).digest('hex');
    const legacy = process.env.PAPERBRIDGE_LEGACY_COLOR_CACHE;
    if (legacy) {
      const version = 'pdfjs-png-v3-' + require('pdfjs-dist/package.json').version;
      const cache = path.join(dir, 'pdf-page-cache', version, checksum);
      fs.mkdirSync(path.dirname(cache), { recursive: true });
      fs.cpSync(path.join(legacy, version, checksum), cache, { recursive: true });
    }
    const linear = await scanSwatches(page, 'calibration-linear.pdf');
    const expectedLevels = [120, 177, 225]; // LittleCMS conversion from linear sRGB 48, 112, 192.
    for (const [index, level] of expectedLevels.entries()) {
      for (const pixels of [srgb, linear]) {
        assert.ok(pixels[index].every(channel => Math.abs(channel - level) <= 2), 'Profiled scale step ' + index);
      }
    }
    if (process.env.PAPERBRIDGE_MAC_REFERENCE) {
      const ref = JSON.parse(fs.readFileSync(process.env.PAPERBRIDGE_MAC_REFERENCE, 'utf8'));
      assert.deepEqual(ref.linearCalibration, ref.srgbCalibration, 'PDFKit thumbnails of the two encodings agree');
      for (const [pixels, native] of [[linear, ref.linearSRGBSurface], [srgb, ref.encodedSRGBSurface]]) {
        pixels.forEach((rgb, i) => assert.ok(rgb.every((v, j) => Math.abs(v - native[i][j]) <= 2), 'ICC scale matches PDFKit'));
      }
    }
    await app.evaluate(({ dialog, shell }, destination) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [destination] });
      shell.showItemInFolder = () => {};
    }, dir);
    await page.getByRole('button', { name: 'More ···', exact: true }).click();
    await page.locator('.modal').getByRole('button', { name: 'Export Markdown Bundle', exact: true }).click();
    await page.getByText(/Exported .*original PDF to /).waitFor();
    const linearExport = path.join(dir, 'calibration-linear_PaperBridge');
    assert.deepEqual(fs.readFileSync(path.join(linearExport, 'original.pdf')), fs.readFileSync(linearFile));
    const files = fs.readdirSync(path.join(linearExport, 'pages'));
    assert.equal(files.length, 1);
    const exported = await app.evaluate(({ nativeImage }, file) => {
      const png = nativeImage.createFromPath(file);
      const { width, height } = png.getSize();
      const bytes = png.toBitmap();
      return [36, 96, 156].map(x => {
        const offset = 4 * (Math.floor(height / 2) * width + Math.floor(width * x / 192));
        return [bytes[offset + 2], bytes[offset + 1], bytes[offset]];
      });
    }, path.join(linearExport, 'pages', files[0]));
    assert.deepEqual(exported, linear, 'The exported page must preserve the displayed scale');
    console.log(JSON.stringify({ dir, result, visibleLandscapePagesRestored: true, linear, srgb, exported, legacy: Boolean(legacy) }));
  } finally { await app.close(); }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
