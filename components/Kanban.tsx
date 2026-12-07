"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

export type KanbanCard = {
  id: string;
  title: string;
  col: string;
  detail: string[];
  valor?: number;
};

type Props = {
  slug: string;
  columns: { value: string; label: string }[];
  cards: KanbanCard[];
  moeda?: string;
  mover: (slug: string, id: string, valor: string) => Promise<string | null>;
};

// Quadro com uma coluna por etapa. Arraste os cartões, ou use o seletor do cartão
// (funciona também com teclado e no telemóvel).
export default function Kanban({ slug, columns, cards, moeda, mover }: Props) {
  const [lista, setLista] = useState(cards);
  const [arrastado, setArrastado] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const dinheiro = (v: number) =>
    new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: moeda ?? "BRL",
      maximumFractionDigits: 0,
    }).format(v);

  function mudar(id: string, col: string) {
    const antes = lista;
    const card = antes.find((c) => c.id === id);
    if (!card || card.col === col) return;
    setErro(null);
    setLista(antes.map((c) => (c.id === id ? { ...c, col } : c)));
    startTransition(async () => {
      const e = await mover(slug, id, col);
      if (e) {
        setLista(antes);
        setErro(e);
      }
    });
  }

  return (
    <>
      {erro && <p className="alert">{erro}</p>}
      <div className="kanban">
        {columns.map((col) => {
          const doCol = lista.filter((c) => c.col === col.value);
          const soma = doCol.reduce((t, c) => t + (c.valor ?? 0), 0);
          return (
            <section
              key={col.value}
              className={`kanban-col${alvo === col.value ? " alvo" : ""}`}
              aria-label={col.label}
              onDragOver={(e) => {
                e.preventDefault();
                setAlvo(col.value);
              }}
              onDragLeave={() => setAlvo((a) => (a === col.value ? null : a))}
              onDrop={(e) => {
                e.preventDefault();
                setAlvo(null);
                if (arrastado) mudar(arrastado, col.value);
                setArrastado(null);
              }}
            >
              <header className="kanban-head">
                <span className={`dot d-${col.value}`} aria-hidden="true" />
                <h2>{col.label}</h2>
                <span className="kanban-count">{doCol.length}</span>
                {soma > 0 && <span className="kanban-sum">{dinheiro(soma)}</span>}
              </header>
              <div className="kanban-cards">
                {doCol.length === 0 && (
                  <p className="kanban-empty">Arraste um cartão para cá</p>
                )}
                {doCol.map((c) => (
                  <article
                    key={c.id}
                    className={`kanban-card${arrastado === c.id ? " arrastando" : ""}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      setArrastado(c.id);
                    }}
                    onDragEnd={() => {
                      setArrastado(null);
                      setAlvo(null);
                    }}
                  >
                    <Link href={`/admin/${slug}/${c.id}`} className="kanban-title">
                      {c.title}
                    </Link>
                    {c.detail.length > 0 && (
                      <p className="kanban-detail">{c.detail.join(" · ")}</p>
                    )}
                    <label className="kanban-move">
                      <span className="sr-only">Mover {c.title} para</span>
                      <select
                        value={c.col}
                        onChange={(e) => mudar(c.id, e.target.value)}
                      >
                        {columns.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
