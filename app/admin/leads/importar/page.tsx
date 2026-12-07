import Link from "next/link";
import { requireMembro } from "@/lib/auth";
import { importarLeads } from "./actions";

export default async function ImportarLeads({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await requireMembro();
  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow"><Link href="/admin/leads">Leads</Link></p>
          <h1>Importação em massa de leads</h1>
          <p className="muted">Planilha CSV (separada por ; ou ,) ou Excel (.xlsx), até 2.000 linhas.</p>
        </div>
      </header>
      {sp.erro && <p className="alert">{sp.erro}</p>}
      {sp.criados && (
        <p className="notice">
          {sp.criados} lead(s) criado(s). {Number(sp.duplicados) > 0 && `${sp.duplicados} já existiam e foram ignorados.`}
        </p>
      )}
      {sp.problemas && <p className="warn">Linhas não importadas: {sp.problemas}</p>}
      <div className="grid-2">
        <form action={importarLeads} className="card form-mini">
          <h2>Enviar arquivo</h2>
          <input type="file" name="arquivo" accept=".csv,.xlsx" required aria-label="Arquivo" />
          <label className="inline small">
            <input type="checkbox" name="consentimento" /> Estes contatos autorizaram receber mensagens da Polar pelo WhatsApp
          </label>
          <button className="btn primary">Importar</button>
        </form>
        <section className="card">
          <h2>Colunas aceitas</h2>
          <p className="small">A primeira linha deve ter os nomes das colunas. Só <strong>nome</strong> (ou <strong>empresa</strong>) é obrigatória.</p>
          <p className="small mono">nome; cnpj; contato; telefone; whatsapp; email; bairro; notas</p>
          <p className="muted small">
            Duplicados são detectados por CNPJ, WhatsApp e e-mail, tanto dentro do arquivo como no CRM. CNPJs são validados pelos dígitos verificadores.
            Para empresas da Receita Federal, use a <Link className="link" href="/admin/prospeccao">Prospecção</Link>.
          </p>
        </section>
      </div>
    </>
  );
}
