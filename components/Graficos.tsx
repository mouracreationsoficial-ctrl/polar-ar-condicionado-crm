import { brl } from "@/lib/format";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

/** Gráfico de barras em SVG (uma ou duas séries), desenhado no servidor. */
export function GraficoBarras({ dados, serie2, titulo, dinheiro = true }: {
  dados: { rotulo: string; valor: number; valor2?: number }[];
  serie2?: string;
  titulo: string;
  dinheiro?: boolean;
}) {
  const W = 720, H = 240, PAD_L = 64, PAD_B = 28, PAD_T = 12;
  const max = Math.max(1, ...dados.map((d) => Math.max(d.valor, d.valor2 ?? 0)));
  const passo = (W - PAD_L) / Math.max(1, dados.length);
  const larg = Math.max(6, passo * (serie2 ? 0.36 : 0.6));
  const y = (v: number) => H - PAD_B - (v / max) * (H - PAD_B - PAD_T);
  const fmt = (v: number) => (dinheiro ? brl(v).replace(/,\d{2}$/, "") : v.toLocaleString("pt-BR"));
  const grades = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="grafico" role="img" aria-label={titulo}>
      {grades.map((g) => (
        <g key={g}>
          <line x1={PAD_L} x2={W} y1={y(g)} y2={y(g)} className="grade" />
          <text x={PAD_L - 6} y={y(g) + 4} textAnchor="end">{fmt(g)}</text>
        </g>
      ))}
      {dados.map((d, i) => {
        const x = PAD_L + i * passo + (passo - larg * (serie2 ? 2 : 1)) / 2;
        return (
          <g key={d.rotulo}>
            <rect className="barra" x={x} y={y(d.valor)} width={larg} height={H - PAD_B - y(d.valor)} rx={3}>
              <title>{`${d.rotulo}: ${fmt(d.valor)}`}</title>
            </rect>
            {serie2 && (
              <rect className="barra-2" x={x + larg} y={y(d.valor2 ?? 0)} width={larg} height={H - PAD_B - y(d.valor2 ?? 0)} rx={3}>
                <title>{`${d.rotulo} (${serie2}): ${fmt(d.valor2 ?? 0)}`}</title>
              </rect>
            )}
            <text x={PAD_L + i * passo + passo / 2} y={H - 8} textAnchor="middle">{d.rotulo}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Barras horizontais simples (ranking). */
export function BarrasH({ itens, dinheiro = false }: { itens: { rotulo: string; valor: number }[]; dinheiro?: boolean }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  if (!itens.length) return <p className="muted small">Sem dados no período.</p>;
  return (
    <div className="barras-h">
      {itens.map((i) => (
        <div key={i.rotulo}>
          <span>{i.rotulo}</span>
          <span className="trilho"><span style={{ width: `${(i.valor / max) * 100}%` }} /></span>
          <strong className="num">{dinheiro ? brl(i.valor) : i.valor.toLocaleString("pt-BR")}</strong>
        </div>
      ))}
    </div>
  );
}
