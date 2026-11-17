/**
 * Privacy-preserving browser image input. No image bytes leave the browser.
 * Normal-text OCR is loaded only after an explicit user action. Mathematical
 * OCR is an optional, locally provided adapter (see README), never a service.
 */

const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const EXTENSIONS = /\.(?:png|jpe?g|webp)$/i;

export function isSupportedImage(file) {
  return Boolean(file) && (TYPES.has(file.type) || (!file.type && EXTENSIONS.test(file.name || '')));
}

export function normaliseCrop(crop, width, height) {
  const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const x = Math.max(0, Math.min(width - 1, Math.floor(number(crop.x, 0))));
  const y = Math.max(0, Math.min(height - 1, Math.floor(number(crop.y, 0))));
  const cropWidth = Math.max(1, Math.min(width - x, Math.floor(number(crop.width, width - x))));
  const cropHeight = Math.max(1, Math.min(height - y, Math.floor(number(crop.height, height - y))));
  return {x, y, width: cropWidth, height: cropHeight};
}

export function cropImageToCanvas(image, crop) {
  const bounds = normaliseCrop(crop, image.naturalWidth || image.width, image.naturalHeight || image.height);
  const canvas = document.createElement('canvas');
  canvas.width = bounds.width; canvas.height = bounds.height;
  canvas.getContext('2d').drawImage(image, bounds.x, bounds.y, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
  return {canvas, bounds};
}

function loadTesseract() {
  if (window.Tesseract?.recognize) return Promise.resolve(window.Tesseract);
  if (window.__automatenlaborTesseract) return window.__automatenlaborTesseract;
  window.__automatenlaborTesseract = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => window.Tesseract?.recognize ? resolve(window.Tesseract) : reject(new Error('Tesseract wurde geladen, ist aber nicht verfügbar.'));
    script.onerror = () => reject(new Error('Tesseract.js konnte nicht geladen werden. Prüfe die Netzwerkverbindung oder nutze die manuelle Übernahme.'));
    document.head.append(script);
  });
  return window.__automatenlaborTesseract;
}

function fileFromClipboard(event) {
  for (const item of event.clipboardData?.items || []) {
    if (item.type.startsWith('image/')) return item.getAsFile();
  }
  return null;
}

/**
 * Wires a file input, drop target and clipboard paste target to a preview.
 * Each callback receives plain values so that this module stays testable and
 * does not decide how recognised text will be interpreted as mathematics.
 */
export function installImageImporter({
  fileInput, dropTarget, preview, pasteTarget = document,
  kindInput, cropInputs, cropButton, ocrButton, mathOcrButton,
  onStatus = () => {}, onImage = () => {}, onRawOcr = () => {}, onMathOcr = () => {}
}) {
  let objectUrl = null;
  let image = null;

  const cropValues = () => ({
    x: cropInputs.x.value, y: cropInputs.y.value,
    width: cropInputs.width.value, height: cropInputs.height.value
  });
  const setCrop = ({x, y, width, height}) => {
    cropInputs.x.value = x; cropInputs.y.value = y;
    cropInputs.width.value = width; cropInputs.height.value = height;
  };
  const currentCanvas = () => {
    if (!image) throw new Error('Bitte zuerst ein Bild auswählen.');
    return cropImageToCanvas(image, cropValues()).canvas;
  };
  const setPreview = canvas => {
    preview.src = canvas.toDataURL('image/png');
    preview.classList.remove('hidden');
  };
  const load = file => {
    if (!isSupportedImage(file)) {
      onStatus('Unterstützt werden nur PNG, JPG/JPEG und WebP. Das Bild wurde nicht verarbeitet.', 'error');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      onStatus('Das Bild ist größer als 15 MB. Bitte zuerst lokal verkleinern.', 'error');
      return;
    }
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = URL.createObjectURL(file);
    const next = new Image();
    next.onload = () => {
      image = next;
      setCrop({x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight});
      preview.src = objectUrl; preview.classList.remove('hidden');
      onImage({name: file.name || 'Zwischenablagebild', width: image.naturalWidth, height: image.naturalHeight});
      onStatus('Bild lokal geladen. Wähle den Bildinhalt, prüfe den Zuschnitt und bestätige jede Texterkennung manuell.', 'neutral');
    };
    next.onerror = () => onStatus('Das Bild konnte nicht dekodiert werden.', 'error');
    next.src = objectUrl;
  };
  const guardFormula = () => {
    if (kindInput.value === 'diagram') {
      onStatus('Dieses Bild ist als Zustandsdiagramm markiert. Es wird bewusst nicht als Sprachformel OCR-analysiert.', 'neutral');
      return false;
    }
    if (kindInput.value !== 'formula') {
      onStatus('Bitte bestätige zuerst, ob das Bild Text bzw. eine Sprachformel enthält. Bei Unsicherheit wird keine Formel geraten.', 'neutral');
      return false;
    }
    return true;
  };
  fileInput.addEventListener('change', () => load(fileInput.files?.[0]));
  dropTarget.addEventListener('dragover', event => { event.preventDefault(); dropTarget.classList.add('is-dragging'); });
  dropTarget.addEventListener('dragleave', () => dropTarget.classList.remove('is-dragging'));
  dropTarget.addEventListener('drop', event => {
    event.preventDefault(); dropTarget.classList.remove('is-dragging'); load(event.dataTransfer?.files?.[0]);
  });
  pasteTarget.addEventListener('paste', event => {
    const file = fileFromClipboard(event);
    if (!file) return;
    event.preventDefault(); load(file);
  });
  cropButton.addEventListener('click', () => {
    try { setPreview(currentCanvas()); onStatus('Der ausgewählte Ausschnitt wird lokal für die Erkennung verwendet.', 'success'); }
    catch (cause) { onStatus(cause.message, 'error'); }
  });
  ocrButton.addEventListener('click', async () => {
    try {
      if (!guardFormula()) return;
      const canvas = currentCanvas();
      onStatus('Lokale Text-OCR wird vorbereitet. Dazu werden nur Bibliotheksdateien nachgeladen; Bilddaten bleiben im Browser.', 'neutral');
      const tesseract = await loadTesseract();
      const result = await tesseract.recognize(canvas, 'deu+eng', {logger: update => {
        if (update.status === 'recognizing text' && Number.isFinite(update.progress)) onStatus(`Lokale Text-OCR: ${Math.round(update.progress * 100)} %.`, 'neutral');
      }});
      onRawOcr(result.data.text || '');
      onStatus('Text lokal erkannt. Komplexe Mathematik wurde nicht stillschweigend in LaTeX umgewandelt: prüfe und bestätige den Text.', 'success');
    } catch (cause) { onStatus(cause.message || String(cause), 'error'); }
  });
  mathOcrButton.addEventListener('click', async () => {
    try {
      if (!guardFormula()) return;
      const adapter = window.AutomatenlaborMathOcr;
      if (!adapter || typeof adapter.recognize !== 'function') {
        throw new Error('Keine lokale mathematische OCR-Komponente installiert. Normale Tesseract-OCR kann Formeln nicht zuverlässig erkennen; nutze die manuelle LaTeX-Korrektur.');
      }
      const result = await adapter.recognize(currentCanvas());
      if (!result || typeof result.latex !== 'string') throw new Error('Die lokale mathematische OCR-Komponente lieferte keinen LaTeX-Text.');
      onMathOcr({latex: result.latex, warnings: Array.isArray(result.warnings) ? result.warnings : []});
      onStatus('Optionale lokale mathematische OCR fertig. Bitte jedes Symbol prüfen, bevor die Konstruktion gestartet wird.', 'success');
    } catch (cause) { onStatus(cause.message || String(cause), 'error'); }
  });
  return {load, crop: () => currentCanvas(), dispose: () => { if (objectUrl) URL.revokeObjectURL(objectUrl); }};
}
