"use client";

// Atalhos de respostas frequentes: um clique insere o texto na caixa de mensagem.
export function RespostasRapidas({ respostas }: { respostas: { atalho: string; titulo: string; texto: string }[] }) {
  if (!respostas.length) return null;
  return (
    <div className="linha" aria-label="Respostas rápidas">
      {respostas.map((r) => (
        <button
          key={r.atalho}
          type="button"
          className="btn small"
          title={r.texto}
          onClick={() => {
            const t = document.getElementById("wa-texto") as HTMLTextAreaElement | null;
            if (t && !t.disabled) { t.value = t.value ? `${t.value}\n${r.texto}` : r.texto; t.focus(); }
          }}
        >
          {r.atalho}
        </button>
      ))}
    </div>
  );
}
