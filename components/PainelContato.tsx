import Link from "next/link";
import type { Supa } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/format";
import { agendarVisita, registrarContato } from "@/app/admin/crm-actions";

const TIPO: Record<string, string> = {
  ligacao: "Ligação", whatsapp: "WhatsApp", email: "E-mail", visita: "Visita", reuniao: "Reunião", nota: "Nota",
};

// Histórico de contatos + registro rápido de ligação/mensagem + agendar visita.
export async function PainelContato({ supabase, alvo, id }: { supabase: Supa; alvo: "lead" | "cliente"; id: string }) {
  const [{ data: hist }, { data: tecnicos }] = await Promise.all([
    supabase.from("interacoes").select("id, tipo, direcao, resumo, resultado, data")
      .eq(alvo === "lead" ? "lead_id" : "cliente_id", id).order("data", { ascending: false }).limit(30),
    supabase.from("tecnicos").select("id, nome").eq("ativo", true).order("nome"),
  ]);

  return (
    <div className="grid-2 painel-contato">
      <section className="card">
        <h2>Registrar contato</h2>
        <form action={registrarContato.bind(null, alvo, id)} className="form-mini">
          <div className="linha">
            <select name="tipo" defaultValue="ligacao" aria-label="Tipo de contato">
              {Object.entries(TIPO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select name="direcao" defaultValue="enviada" aria-label="Direção">
              <option value="enviada">Feito por nós</option>
              <option value="recebida">Recebido</option>
            </select>
          </div>
          <textarea name="resumo" rows={3} placeholder="O que foi conversado?" required aria-label="Resumo" />
          <input name="resultado" placeholder="Resultado (ex.: pediu orçamento)" aria-label="Resultado" />
          {alvo === "lead" && (
            <div className="linha">
              <input name="proxima_acao" placeholder="Próxima ação comercial" aria-label="Próxima ação" />
              <input name="proxima_acao_em" type="datetime-local" aria-label="Data da próxima ação" />
            </div>
          )}
          <button className="btn primary">Registrar</button>
        </form>
        <details className="mt">
          <summary>Agendar visita técnica</summary>
          <form action={agendarVisita.bind(null, alvo, id)} className="form-mini">
            <div className="linha">
              <input name="inicio" type="datetime-local" required aria-label="Data e hora da visita" />
              <select name="tecnico_id" defaultValue="" aria-label="Técnico">
                <option value="">Técnico (opcional)</option>
                {(tecnicos ?? []).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </div>
            <input name="servico" placeholder="Visita técnica" aria-label="Serviço" />
            <button className="btn">Agendar visita</button>
          </form>
        </details>
      </section>
      <section className="card">
        <div className="section-head">
          <h2>Histórico de contatos</h2>
          <Link href="/admin/historico" className="small link">Ver todos</Link>
        </div>
        {!hist?.length ? (
          <p className="muted">Nenhum contato registrado ainda.</p>
        ) : (
          <ul className="timeline">
            {hist.map((h) => (
              <li key={h.id}>
                <strong>{TIPO[h.tipo] ?? h.tipo}</strong>
                {h.direcao && <span className="muted small"> · {h.direcao === "enviada" ? "feito por nós" : "recebido"}</span>}
                <span className="muted small"> · {formatDateTime(h.data)}</span>
                <p>{h.resumo}</p>
                {h.resultado && <p className="muted small">Resultado: {h.resultado}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
