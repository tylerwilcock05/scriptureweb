function scheduleRevokeObjectUrl(url: string): void {
  // Delay revocation slightly so Safari/WebKit finishes reading the Blob URL after click()
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Trigger a client-side file download from a text or XML payload. */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  scheduleRevokeObjectUrl(url);
}

/** Sanitize a dynamic title or word for use inside a downloaded filename. */
export function slugifyFilename(value: string, fallback = 'export'): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

/** Copy text to the clipboard with a textarea fallback for non-clipboard contexts. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  try {
    const prevFocus = document.activeElement as HTMLElement | null;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    if (prevFocus && prevFocus.isConnected && document.activeElement !== prevFocus) {
      prevFocus.focus();
    }
    return ok;
  } catch {
    return false;
  }
}

/** Serialize an SVG element with warm parchment background to SVG string. */
export function serializeSvgWithBackdrop(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  includeDotGrid = true
): string {
  const svgNs = 'http://www.w3.org/2000/svg';
  const serializer = new XMLSerializer();
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', svgNs);
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.style.fontFamily =
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  const defs =
    clone.querySelector('defs') ??
    clone.insertBefore(document.createElementNS(svgNs, 'defs'), clone.firstChild);

  const bgRect = document.createElementNS(svgNs, 'rect');
  bgRect.setAttribute('width', '100%');
  bgRect.setAttribute('height', '100%');
  bgRect.setAttribute('fill', '#FAF7F2');

  const firstContent = clone.querySelector('g');
  const insertBgBefore = (node: Element) => {
    if (firstContent) clone.insertBefore(node, firstContent);
    else clone.prepend(node);
  };

  if (includeDotGrid) {
    const pattern = document.createElementNS(svgNs, 'pattern');
    pattern.setAttribute('id', 'export-dot-grid');
    pattern.setAttribute('width', '24');
    pattern.setAttribute('height', '24');
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    const dot = document.createElementNS(svgNs, 'circle');
    dot.setAttribute('cx', '1');
    dot.setAttribute('cy', '1');
    dot.setAttribute('r', '1');
    dot.setAttribute('fill', '#D9CFC1');
    pattern.appendChild(dot);
    defs.appendChild(pattern);

    const gridRect = document.createElementNS(svgNs, 'rect');
    gridRect.setAttribute('width', '100%');
    gridRect.setAttribute('height', '100%');
    gridRect.setAttribute('fill', 'url(#export-dot-grid)');

    insertBgBefore(bgRect);
    insertBgBefore(gridRect);
  } else {
    insertBgBefore(bgRect);
  }

  return serializer.serializeToString(clone);
}

/** Export an SVG element either as `.svg` or 2x rasterized `.png`. */
export function exportSvgDiagram(
  svgEl: SVGSVGElement | null,
  width: number,
  height: number,
  filenameBase: string,
  format: 'svg' | 'png',
  includeDotGrid = true
): void {
  if (!svgEl) return;
  const source = serializeSvgWithBackdrop(svgEl, width, height, includeDotGrid);
  if (format === 'svg') {
    downloadTextFile(`${filenameBase}.svg`, source, 'image/svg+xml;charset=utf-8');
    return;
  }

  const svgBlob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    try {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FAF7F2';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) return;
          const pngUrl = URL.createObjectURL(pngBlob);
          const link = document.createElement('a');
          link.href = pngUrl;
          link.download = `${filenameBase}.png`;
          link.click();
          scheduleRevokeObjectUrl(pngUrl);
        }, 'image/png');
      }
    } finally {
      URL.revokeObjectURL(svgUrl);
    }
  };
  img.onerror = () => {
    URL.revokeObjectURL(svgUrl);
  };
  img.src = svgUrl;
}

/** Keeps keyboard Tab navigation cycling strictly inside an open modal dialog. */
export function trapFocusInDialog(e: KeyboardEvent, container: HTMLElement | null): void {
  if (e.key !== 'Tab' || !container) return;
  const focusable = Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => {
    const style = window.getComputedStyle(el);
    return (
      style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      !el.hasAttribute('hidden') &&
      el.getAttribute('aria-hidden') !== 'true'
    );
  });
  if (focusable.length === 0) {
    e.preventDefault();
    container.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (!active || !container.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
    return;
  }
  if (e.shiftKey && (active === first || active === container)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}
