import ExcelJS from "exceljs";

/** Lê CSV (separado por ; ou ,) ou XLSX e devolve linhas como objetos com cabeçalhos normalizados. */
export async function lerPlanilha(file: File): Promise<Record<string, string>[]> {
  const nome = file.name.toLowerCase();
  if (nome.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) return [];
    const linhas: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = (row.values as unknown[]).slice(1).map((v) => celula(v));
      linhas.push(vals);
    });
    return objetos(linhas);
  }
  let texto = new TextDecoder("utf-8").decode(await file.arrayBuffer());
  if (texto.includes("�")) texto = new TextDecoder("latin1").decode(await file.arrayBuffer());
  texto = texto.replace(/^﻿/, "");
  const primeira = texto.split(/\r?\n/, 1)[0] ?? "";
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ";" : ",";
  return objetos(csv(texto, sep));
}

function celula(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object" && v && "text" in v) return String((v as { text: unknown }).text);
  if (typeof v === "object" && v && "result" in v) return String((v as { result: unknown }).result ?? "");
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v);
}

export function csv(texto: string, sep = ";"): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let atual = "";
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"') { if (texto[i + 1] === '"') { atual += '"'; i++; } else aspas = false; }
      else atual += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(atual); atual = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(atual); atual = "";
      if (linha.some((x) => x.trim())) linhas.push(linha);
      linha = [];
    } else atual += c;
  }
  linha.push(atual);
  if (linha.some((x) => x.trim())) linhas.push(linha);
  return linhas;
}

const chave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_");

function objetos(linhas: string[][]) {
  const [cab, ...resto] = linhas;
  if (!cab) return [];
  const k = cab.map(chave);
  return resto.map((l) => Object.fromEntries(k.map((h, i) => [h, (l[i] ?? "").trim()])));
}

/** Gera CSV (separador ;, com BOM para o Excel abrir acentos corretamente). */
export function gerarCSV(cab: string[], linhas: unknown[][]) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // Evita injeção de fórmulas ao abrir no Excel.
    const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[;"\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
  };
  return "﻿" + [cab, ...linhas].map((l) => l.map(esc).join(";")).join("\r\n") + "\r\n";
}

export async function gerarXLSX(titulo: string, cab: string[], linhas: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Polar Ar Condicionado CRM";
  const ws = wb.addWorksheet(titulo.slice(0, 31));
  ws.addRow(cab);
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B2545" } };
  for (const l of linhas) ws.addRow(l.map((v) => (typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : v ?? "")));
  ws.columns.forEach((c) => { c.width = Math.min(50, Math.max(12, ...(c.values ?? []).map((v) => String(v ?? "").length + 2))); });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
