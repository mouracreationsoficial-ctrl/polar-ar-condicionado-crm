import "server-only";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { quebrar, seguro } from "@/lib/orcamento-pdf";
import { formatDate, formatDateTime } from "@/lib/format";

const NAVY = rgb(11 / 255, 37 / 255, 69 / 255);
const BLUE = rgb(21 / 255, 101 / 255, 192 / 255);
const GRAY = rgb(98 / 255, 125 / 255, 152 / 255);
const LINE = rgb(225 / 255, 232 / 255, 240 / 255);

/** PDF do relatório (seção, item, valor) com cabeçalho da Polar. */
export async function gerarPdfRelatorio(empresa: string, inicio: string, fim: string, linhas: [string, string, string][]) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Relatório ${empresa} ${inicio} a ${fim}`);
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const neg = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 40;
  let page = pdf.addPage([W, H]);
  let y = H;

  const cabecalho = () => {
    page.drawRectangle({ x: 0, y: H - 70, width: W, height: 70, color: NAVY });
    page.drawText(seguro(empresa), { x: M, y: H - 34, size: 16, font: neg, color: rgb(1, 1, 1) });
    page.drawText(seguro(`Relatório gerencial · ${formatDate(inicio)} a ${formatDate(fim)}`), { x: M, y: H - 54, size: 10, font: reg, color: rgb(0.85, 0.92, 1) });
    y = H - 96;
  };
  cabecalho();

  let secao = "";
  for (const [s, item, valor] of linhas) {
    const itemL = quebrar(item, reg, 9.5, 300);
    const valorL = quebrar(valor, neg, 9.5, W - M * 2 - 320);
    const alt = Math.max(itemL.length, valorL.length) * 12 + 6 + (s !== secao ? 26 : 0);
    if (y - alt < 50) { page = pdf.addPage([W, H]); cabecalho(); secao = ""; }
    if (s !== secao) {
      y -= 8;
      page.drawText(seguro(s), { x: M, y, size: 11.5, font: neg, color: BLUE });
      y -= 18;
      secao = s;
    }
    itemL.forEach((l, i) => page.drawText(l, { x: M + 6, y: y - i * 12, size: 9.5, font: reg, color: NAVY }));
    valorL.forEach((l, i) => page.drawText(l, { x: M + 320, y: y - i * 12, size: 9.5, font: neg, color: NAVY }));
    y -= Math.max(itemL.length, valorL.length) * 12;
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.5, color: LINE });
    y -= 6;
  }

  const paginas = pdf.getPages();
  const gerado = seguro(`Gerado em ${formatDateTime(new Date().toISOString())} · dados do CRM · valores gerenciais, sem valor fiscal`);
  paginas.forEach((p, i) => {
    p.drawText(gerado, { x: M, y: 24, size: 8, font: reg, color: GRAY });
    p.drawText(`${i + 1}/${paginas.length}`, { x: W - M - 20, y: 24, size: 8, font: reg, color: GRAY });
  });
  return pdf.save();
}
