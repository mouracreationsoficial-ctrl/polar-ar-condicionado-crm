"use client";

// Marca ou desmarca todas as caixas "cnpj" do formulário onde está.
export function SelecionarTodos() {
  return (
    <label className="inline small">
      <input
        type="checkbox"
        onChange={(e) => {
          const form = e.currentTarget.closest("form");
          form?.querySelectorAll<HTMLInputElement>('input[name="cnpj"]').forEach((c) => (c.checked = e.currentTarget.checked));
        }}
      />
      Selecionar todas da página
    </label>
  );
}
