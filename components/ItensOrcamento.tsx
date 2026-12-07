"use client";

import { useMemo, useState } from "react";

type Linha = { tipo: string; descricao: string; quantidade: string; valor: string };
export type ItemInicial = { tipo: string; descricao: string; quantidade: number; valor_unitario: number };

const num = (s: string) => {
  const t = s.trim().replace(/\s/g, "");
  if (!t) return 0;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : 0;
};
const brl = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
const vazia = (): Linha => ({ tipo: "servico", descricao: "", quantidade: "1", valor: "" });

/** Linhas de itens com totais calculados na hora. O servidor recalcula tudo ao salvar. */
export function ItensOrcamento({ itens, maoDeObra, deslocamento, desconto, bloqueado = false }: {
  itens: ItemInicial[]; maoDeObra: number; deslocamento: number; desconto: number; bloqueado?: boolean;
}) {
  const [linhas, setLinhas] = useState<Linha[]>(
    itens.length ? itens.map((i) => ({ tipo: i.tipo, descricao: i.descricao, quantidade: String(i.quantidade), valor: i.valor_unitario ? String(i.valor_unitario).replace(".", ",") : "" })) : [vazia()],
  );
  const [extras, setExtras] = useState({ mao: maoDeObra ? String(maoDeObra).replace(".", ",") : "", desl: deslocamento ? String(deslocamento).replace(".", ",") : "", desc: desconto ? String(desconto).replace(".", ",") : "" });

  const subtotal = useMemo(() => linhas.reduce((s, l) => s + Math.round(num(l.quantidade) * num(l.valor) * 100) / 100, 0), [linhas]);
  const total = subtotal + num(extras.mao) + num(extras.desl) - num(extras.desc);
  const set = (i: number, k: keyof Linha, v: string) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  return (
    <div className="itens-orc">
      <div className="table-wrap">
        <table className="responsiva">
          <thead><tr><th>Tipo</th><th>Descrição</th><th>Qtd.</th><th>Valor unitário (R$)</th><th>Subtotal</th><th aria-label="Remover" /></tr></thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i}>
                <td data-label="Tipo">
                  <select name="item_tipo" value={l.tipo} onChange={(e) => set(i, "tipo", e.target.value)} disabled={bloqueado} aria-label={`Tipo do item ${i + 1}`}>
                    <option value="equipamento">Equipamento</option>
                    <option value="material">Material</option>
                    <option value="servico">Serviço</option>
                  </select>
                </td>
                <td data-label="Descrição"><input name="item_descricao" value={l.descricao} onChange={(e) => set(i, "descricao", e.target.value)} maxLength={500} disabled={bloqueado} aria-label={`Descrição do item ${i + 1}`} /></td>
                <td data-label="Qtd."><input name="item_quantidade" value={l.quantidade} onChange={(e) => set(i, "quantidade", e.target.value)} inputMode="decimal" className="curto" disabled={bloqueado} aria-label={`Quantidade do item ${i + 1}`} /></td>
                <td data-label="Valor unitário"><input name="item_valor" value={l.valor} onChange={(e) => set(i, "valor", e.target.value)} inputMode="decimal" placeholder="0,00" disabled={bloqueado} aria-label={`Valor unitário do item ${i + 1}`} /></td>
                <td data-label="Subtotal" className="num">{brl(Math.round(num(l.quantidade) * num(l.valor) * 100) / 100)}</td>
                <td>{!bloqueado && <button type="button" className="btn small ghost" onClick={() => setLinhas((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [vazia()]))}>Remover</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!bloqueado && <button type="button" className="btn small" onClick={() => setLinhas((ls) => [...ls, vazia()])}>+ Adicionar item</button>}

      <div className="totais-orc">
        <label>Mão de obra (R$)<input name="mao_de_obra" value={extras.mao} onChange={(e) => setExtras({ ...extras, mao: e.target.value })} inputMode="decimal" placeholder="0,00" disabled={bloqueado} /></label>
        <label>Deslocamento (R$)<input name="deslocamento" value={extras.desl} onChange={(e) => setExtras({ ...extras, desl: e.target.value })} inputMode="decimal" placeholder="0,00" disabled={bloqueado} /></label>
        <label>Desconto (R$)<input name="desconto" value={extras.desc} onChange={(e) => setExtras({ ...extras, desc: e.target.value })} inputMode="decimal" placeholder="0,00" disabled={bloqueado} /></label>
        <div className="total-box">
          <span className="muted small">Itens: {brl(subtotal)}</span>
          <strong>Total: {brl(total)}</strong>
          {total < 0 && <span className="alert small">O desconto é maior que o valor do orçamento.</span>}
        </div>
      </div>
    </div>
  );
}
