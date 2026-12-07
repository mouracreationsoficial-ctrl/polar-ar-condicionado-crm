import "server-only";
import {
  PDFDocument,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import type { Supa } from "@/lib/supabase/server";
import { brl, formatDate } from "@/lib/format";

export type Item = {
  tipo: string;
  descricao: string;
  quantidade: number;
  valor_unitario: number;
};
export type Empresa = {
  nome?: string;
  telefone?: string;
  endereco?: string;
  cnpj?: string;
  email?: string;
  cidade?: string;
  logo?: string | null;
};

const NAVY = rgb(11 / 255, 37 / 255, 69 / 255);
const BLUE = rgb(21 / 255, 101 / 255, 192 / 255);
const SKY = rgb(79 / 255, 195 / 255, 247 / 255);
const GRAY = rgb(98 / 255, 125 / 255, 152 / 255);
const LINE = rgb(225 / 255, 232 / 255, 240 / 255);
const TIPO_ITEM: Record<string, string> = {
  equipamento: "Equipamento",
  material: "Material",
  servico: "Serviço",
};

// As fontes padrão do PDF usam WinAnsi: troca o que não existe nela.
export function seguro(t: unknown) {
  return String(t ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/\t/g, " ")
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, "");
}

export function quebrar(
  texto: string,
  fonte: PDFFont,
  tamanho: number,
  largura: number,
) {
  const linhas: string[] = [];
  for (const par of seguro(texto).split(/\r?\n/)) {
    let atual = "";
    for (const palavra of par.split(/\s+/)) {
      const teste = atual ? `${atual} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(teste, tamanho) > largura && atual) {
        linhas.push(atual);
        atual = palavra;
      } else atual = teste;
    }
    linhas.push(atual);
  }
  return linhas;
}

export async function gerarPdfOrcamento(
  supabase: Supa,
  orc: Record<string, unknown>,
  empresa: Empresa,
  rodape?: string,
) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(
    `Orçamento ${orc.numero} - ${empresa.nome ?? "Polar Ar Condicionado"}`,
  );
  pdf.setAuthor(empresa.nome ?? "Polar Ar Condicionado");
  pdf.setCreator("Polar Ar Condicionado CRM");
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const fb = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28,
    H = 841.89,
    M = 42;

  let logo: PDFImage | null = null;
  if (empresa.logo) {
    const { data } = await supabase.storage
      .from("polar")
      .download(empresa.logo);
    if (data) {
      const bytes = new Uint8Array(await data.arrayBuffer());
      try {
        logo =
          data.type === "image/png"
            ? await pdf.embedPng(bytes)
            : await pdf.embedJpg(bytes);
      } catch {
        logo = null;
      }
    }
  }

  let page: PDFPage = pdf.addPage([W, H]);
  let y = H;

  const cabecalho = () => {
    page.drawRectangle({ x: 0, y: H - 96, width: W, height: 96, color: NAVY });
    page.drawRectangle({ x: 0, y: H - 100, width: W, height: 4, color: SKY });
    let xTexto = M;
    if (logo) {
      const esc = Math.min(64 / logo.height, 120 / logo.width);
      page.drawImage(logo, {
        x: M,
        y: H - 80,
        width: logo.width * esc,
        height: logo.height * esc,
      });
      xTexto = M + logo.width * esc + 14;
    }
    page.drawText(
      seguro(empresa.nome ?? "Polar Ar Condicionado").toUpperCase(),
      { x: xTexto, y: H - 44, size: 18, font: fb, color: rgb(1, 1, 1) },
    );
    const contato = [empresa.telefone, empresa.email]
      .filter(Boolean)
      .join("  |  ");
    page.drawText(seguro(contato), {
      x: xTexto,
      y: H - 62,
      size: 9,
      font: f,
      color: rgb(0.85, 0.92, 0.98),
    });
    const linha2 = [
      empresa.cnpj && `CNPJ ${empresa.cnpj}`,
      empresa.endereco,
      empresa.cidade,
    ]
      .filter(Boolean)
      .join("  |  ");
    page.drawText(seguro(linha2).slice(0, 110), {
      x: xTexto,
      y: H - 76,
      size: 8.5,
      font: f,
      color: rgb(0.85, 0.92, 0.98),
    });
    y = H - 128;
  };
  const novaPagina = () => {
    page = pdf.addPage([W, H]);
    cabecalho();
  };
  const espaco = (n: number) => {
    if (y - n < 70) novaPagina();
  };
  const texto = (
    t: string,
    x: number,
    size = 10,
    font = f,
    color = rgb(0.06, 0.16, 0.26),
  ) => page.drawText(seguro(t), { x, y, size, font, color });

  cabecalho();
  texto("ORÇAMENTO", M, 20, fb, NAVY);
  page.drawText(seguro(String(orc.numero)), {
    x: W - M - fb.widthOfTextAtSize(seguro(String(orc.numero)), 14),
    y,
    size: 14,
    font: fb,
    color: BLUE,
  });
  y -= 18;
  texto(
    `Emissão: ${formatDate(orc.data_emissao)}    Validade: ${formatDate(orc.validade)}`,
    M,
    10,
    f,
    GRAY,
  );
  y -= 26;

  // Cliente
  page.drawRectangle({
    x: M,
    y: y - 62,
    width: W - 2 * M,
    height: 74,
    color: rgb(244 / 255, 248 / 255, 252 / 255),
    borderColor: LINE,
    borderWidth: 1,
  });
  texto("CLIENTE", M + 12, 9, fb, BLUE);
  y -= 16;
  texto(String(orc.cliente_nome ?? ""), M + 12, 12, fb);
  y -= 15;
  texto(
    [
      orc.cliente_documento && `CPF/CNPJ: ${orc.cliente_documento}`,
      orc.cliente_telefone && `Telefone: ${orc.cliente_telefone}`,
      orc.cliente_email && `E-mail: ${orc.cliente_email}`,
    ]
      .filter(Boolean)
      .join("    "),
    M + 12,
    9.5,
  );
  y -= 14;
  texto(String(orc.cliente_endereco ?? ""), M + 12, 9.5);
  y -= 34;

  if (orc.descricao_servico) {
    texto("DESCRIÇÃO DO SERVIÇO", M, 9, fb, BLUE);
    y -= 14;
    for (const l of quebrar(String(orc.descricao_servico), f, 10, W - 2 * M)) {
      espaco(14);
      texto(l, M, 10);
      y -= 13;
    }
    y -= 10;
  }

  // Itens
  const cols = [M, M + 70, W - M - 200, W - M - 130, W - M - 60];
  const cabItens = () => {
    page.drawRectangle({
      x: M,
      y: y - 6,
      width: W - 2 * M,
      height: 20,
      color: NAVY,
    });
    const cab = ["Tipo", "Descrição", "Qtd.", "Valor unit.", "Total"];
    cab.forEach((c, i) =>
      page.drawText(seguro(c), {
        x: cols[i] + 6,
        y,
        size: 9,
        font: fb,
        color: rgb(1, 1, 1),
      }),
    );
    y -= 22;
  };
  espaco(60);
  cabItens();
  const itens = (orc.itens as Item[]) ?? [];
  itens.forEach((it, i) => {
    const linhas = quebrar(it.descricao, f, 9.5, cols[2] - cols[1] - 12);
    const alt = Math.max(16, linhas.length * 12 + 4);
    if (y - alt < 70) {
      novaPagina();
      cabItens();
    }
    if (i % 2)
      page.drawRectangle({
        x: M,
        y: y - alt + 12,
        width: W - 2 * M,
        height: alt,
        color: rgb(247 / 255, 250 / 255, 253 / 255),
      });
    page.drawText(seguro(TIPO_ITEM[it.tipo] ?? it.tipo), {
      x: cols[0] + 6,
      y,
      size: 9,
      font: f,
      color: GRAY,
    });
    linhas.forEach((l, k) =>
      page.drawText(l, { x: cols[1] + 6, y: y - k * 12, size: 9.5, font: f }),
    );
    const q = String(it.quantidade).replace(".", ",");
    page.drawText(q, {
      x: cols[3] - 10 - f.widthOfTextAtSize(q, 9.5),
      y,
      size: 9.5,
      font: f,
    });
    const vu = seguro(brl(it.valor_unitario));
    page.drawText(vu, {
      x: cols[4] - 10 - f.widthOfTextAtSize(vu, 9.5),
      y,
      size: 9.5,
      font: f,
    });
    const tot = seguro(
      brl(Math.round(it.quantidade * it.valor_unitario * 100) / 100),
    );
    page.drawText(tot, {
      x: W - M - 6 - fb.widthOfTextAtSize(tot, 9.5),
      y,
      size: 9.5,
      font: fb,
    });
    y -= alt;
  });
  page.drawLine({
    start: { x: M, y: y + 8 },
    end: { x: W - M, y: y + 8 },
    thickness: 1,
    color: LINE,
  });
  y -= 8;

  // Totais
  const linhaTotal = (rotulo: string, valor: string, destaque = false) => {
    espaco(22);
    const size = destaque ? 13 : 10;
    const font = destaque ? fb : f;
    page.drawText(seguro(rotulo), {
      x: W - M - 240,
      y,
      size,
      font,
      color: destaque ? NAVY : GRAY,
    });
    const v = seguro(valor);
    page.drawText(v, {
      x: W - M - 6 - font.widthOfTextAtSize(v, size),
      y,
      size,
      font,
      color: destaque ? BLUE : rgb(0.06, 0.16, 0.26),
    });
    y -= destaque ? 22 : 15;
  };
  linhaTotal("Itens", brl(orc.subtotal_itens));
  if (Number(orc.mao_de_obra)) linhaTotal("Mão de obra", brl(orc.mao_de_obra));
  if (Number(orc.deslocamento))
    linhaTotal("Deslocamento", brl(orc.deslocamento));
  if (Number(orc.desconto)) linhaTotal("Desconto", `- ${brl(orc.desconto)}`);
  y -= 4;
  page.drawRectangle({
    x: W - M - 250,
    y: y - 8,
    width: 250,
    height: 28,
    color: rgb(227 / 255, 244 / 255, 253 / 255),
  });
  y += 2;
  linhaTotal("VALOR TOTAL", brl(orc.total), true);
  y -= 10;

  const bloco = (titulo: string, valor: unknown) => {
    if (!valor) return;
    espaco(36);
    texto(titulo, M, 9, fb, BLUE);
    y -= 13;
    for (const l of quebrar(String(valor), f, 9.5, W - 2 * M)) {
      espaco(13);
      texto(l, M, 9.5);
      y -= 12;
    }
    y -= 8;
  };
  bloco("CONDIÇÕES DE PAGAMENTO", orc.condicoes_pagamento);
  bloco("PRAZO DE EXECUÇÃO", orc.prazo_execucao);
  bloco("OBSERVAÇÕES", orc.observacoes);

  // Rodapé em todas as páginas
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    p.drawLine({
      start: { x: M, y: 48 },
      end: { x: W - M, y: 48 },
      thickness: 0.8,
      color: LINE,
    });
    if (rodape)
      p.drawText(seguro(rodape).slice(0, 130), {
        x: M,
        y: 34,
        size: 7.5,
        font: f,
        color: GRAY,
      });
    const pg = `Página ${i + 1} de ${paginas.length}`;
    p.drawText(pg, {
      x: W - M - f.widthOfTextAtSize(pg, 7.5),
      y: 22,
      size: 7.5,
      font: f,
      color: GRAY,
    });
  });
  return pdf.save();
}
