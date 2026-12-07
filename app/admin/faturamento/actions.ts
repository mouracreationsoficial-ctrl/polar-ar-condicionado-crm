"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePapel } from "@/lib/auth";
import { dbError } from "@/lib/forms";
import { hojeISO } from "@/lib/format";
import { FORMAS_PAGAMENTO } from "@/lib/resources";
import { UUID } from "@/lib/validar";

/** Dá baixa num recebimento (registro gerencial; não emite nota fiscal). */
export async function darBaixa(id: string, form: FormData) {
  if (!UUID.test(id)) throw new Error("id inválido");
  const { supabase } = await requirePapel(["financeiro"]);
  const forma = String(form.get("forma_pagamento") ?? "");
  const data = String(form.get("pago_em") ?? "") || hojeISO();
  if (!FORMAS_PAGAMENTO.some(([v]) => v === forma)) redirect(`/admin/faturamento?erro=${encodeURIComponent("Escolha a forma de pagamento.")}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data > hojeISO()) redirect(`/admin/faturamento?erro=${encodeURIComponent("Data de pagamento inválida.")}`);
  const { error } = await supabase.from("recebimentos").update({ status: "pago", pago_em: data, forma_pagamento: forma }).eq("id", id).eq("status", "pendente");
  if (error) redirect(`/admin/faturamento?erro=${encodeURIComponent(dbError(error.message))}`);
  revalidatePath("/admin/faturamento");
  revalidatePath("/admin");
  redirect("/admin/faturamento?ok=1");
}
