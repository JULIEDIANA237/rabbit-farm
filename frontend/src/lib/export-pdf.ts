/**
 * Télécharge un élément de la page en PDF A4 (sans passer par l'impression).
 *
 * L'élément est rendu en image par le navigateur (html-to-image, qui gère les
 * couleurs oklch de Tailwind 4), puis découpé en pages A4 par jsPDF.
 * Les deux bibliothèques sont chargées à la demande pour ne pas alourdir l'app.
 */
export async function downloadPdf(element: HTMLElement, filename: string) {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);

  const canvas = await toCanvas(element, {
    pixelRatio: 2,
    backgroundColor: '#ffffff',
    // Les boutons (télécharger, fermer…) ne doivent pas apparaître dans le PDF.
    filter: (node) => !(node instanceof HTMLElement && node.dataset.pdfHidden !== undefined),
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const margin = 10;
  const pageWidth = pdf.internal.pageSize.getWidth() - margin * 2;
  const pageHeight = pdf.internal.pageSize.getHeight() - margin * 2;

  // Hauteur (en pixels du canvas) qui tient sur une page.
  const sliceHeight = Math.floor((canvas.width * pageHeight) / pageWidth);
  const slice = document.createElement('canvas');
  slice.width = canvas.width;

  for (let y = 0, page = 0; y < canvas.height; y += sliceHeight, page += 1) {
    const height = Math.min(sliceHeight, canvas.height - y);
    slice.height = height;
    const ctx = slice.getContext('2d');
    if (!ctx) throw new Error('Impossible de préparer le PDF sur cet appareil.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, slice.width, height);
    ctx.drawImage(canvas, 0, y, canvas.width, height, 0, 0, canvas.width, height);

    if (page > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, pageWidth, (height * pageWidth) / canvas.width);
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export type ReportCell = string | number | Date | null | undefined;

export interface ReportTable {
  title: string;
  /** Première ligne = en-têtes. */
  rows: ReportCell[][];
  /** Largeurs relatives des colonnes (comme pour Excel). */
  widths?: number[];
}

/** La police standard du PDF ne connaît que le Latin-1 : on remplace le reste. */
function pdfText(value: ReportCell): string {
  if (value == null || value === '') return '–';
  const text =
    value instanceof Date
      ? value.toLocaleDateString('fr-FR')
      : typeof value === 'number'
        ? value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
        : value;
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[  ]/g, ' ')
    .replace(/[^\x20-\xFF]/g, '');
}

/**
 * Télécharge un rapport PDF propre (titres et tableaux dessinés en texte),
 * au lieu d'une capture d'écran de la page.
 */
export async function downloadReportPdf(filename: string, title: string, subtitle: string, tables: ReportTable[]) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const margin = 14;
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const usable = pageW - margin * 2;
  const lineH = 4.6;
  const padding = 1.6;
  let y = margin;

  const ensure = (height: number) => {
    if (y + height <= pageH - margin - 6) return false;
    pdf.addPage();
    y = margin;
    return true;
  };

  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(pdfText(title), margin, y + 5);
  y += 10;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(71, 85, 105);
  pdf.text(pdfText(subtitle), margin, y);
  y += 4;
  pdf.setDrawColor(5, 150, 105);
  pdf.setLineWidth(0.6);
  pdf.line(margin, y, pageW - margin, y);
  y += 7;

  for (const table of tables) {
    const [header, ...body] = table.rows;
    if (!header) continue;
    const cols = header.length;
    const weights = table.widths?.length === cols ? table.widths : Array.from({ length: cols }, (_, i) => (i === 0 ? 2 : 1));
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / total) * usable);
    const numeric = header.map((_, c) => c > 0 && body.some((r) => typeof r[c] === 'number'));

    const drawRow = (row: ReportCell[], kind: 'head' | 'body', shade: boolean) => {
      pdf.setFont('helvetica', kind === 'head' ? 'bold' : 'normal');
      pdf.setFontSize(9);
      const lines = row.map((cell, c) => pdf.splitTextToSize(pdfText(cell), widths[c] - padding * 2) as string[]);
      const height = Math.max(...lines.map((l) => l.length)) * lineH + padding * 2;
      if (ensure(height) && kind === 'body') {
        drawRow(header, 'head', false);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
      }
      if (kind === 'head') pdf.setFillColor(209, 250, 229);
      else if (shade) pdf.setFillColor(248, 250, 252);
      if (kind === 'head' || shade) pdf.rect(margin, y, usable, height, 'F');
      pdf.setTextColor(15, 23, 42);
      let x = margin;
      lines.forEach((l, c) => {
        const right = numeric[c];
        pdf.text(l, right ? x + widths[c] - padding : x + padding, y + padding + lineH - 1.2, {
          align: right ? 'right' : 'left',
        });
        x += widths[c];
      });
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.2);
      pdf.line(margin, y + height, pageW - margin, y + height);
      y += height;
    };

    ensure(8 + lineH * 3 + padding * 4);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.setTextColor(4, 120, 87);
    pdf.text(pdfText(table.title), margin, y + 4);
    y += 7;
    drawRow(header, 'head', false);
    if (body.length === 0) drawRow([`Aucune donnée sur la période`, ...Array(cols - 1).fill('')], 'body', false);
    body.forEach((row, i) => drawRow(row, 'body', i % 2 === 1));
    y += 8;
  }

  const pages = pdf.getNumberOfPages();
  const stamp = `RabbitFarm - édité le ${new Date().toLocaleDateString('fr-FR')}`;
  for (let p = 1; p <= pages; p += 1) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    pdf.text(pdfText(stamp), margin, pageH - 8);
    pdf.text(`Page ${p} / ${pages}`, pageW - margin, pageH - 8, { align: 'right' });
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
