"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { pode, requireMembro } from "@/lib/auth";
import { dbError, FormError, readForm } from "@/lib/forms";
import { getResource, type Resource } from "@/lib/resources";
import { documentoValido, telefoneE164, UUID } from "@/lib/validar";

function back(path: string, erro: string): never {
  redirect(`${path}?erro=${encodeURIComponent(erro)}`);
}

async function contexto(slug: string) {
  const resource = getResource(slug);
  if (!resource) throw new Error("Recurso desconhecido");
  const ctx = await requireMembro();
  if (resource.papeis && !pode(ctx.papel, resource.papeis))
    throw new Error("Sem permissão");
  return { resource, ...ctx };
}

/** Regras de negócio além do que o banco já valida. */
function validar(resource: Resource, row: Record<string, unknown>) {
  if ("documento" in row && !documentoValido(row.documento))
    throw new FormError("CPF ou CNPJ inválido.");
  for (const campo of ["whatsapp", "telefone"] as const) {
    if (
      resource.slug === "programadas" &&
      campo === "telefone" &&
      !telefoneE164(row.telefone)
    )
      throw new FormError(
        "WhatsApp inválido. Use DDD + número, ex.: (85) 98901-6850.",
      );
    if (campo === "whatsapp" && row.whatsapp && !telefoneE164(row.whatsapp))
      throw new FormError(
        "WhatsApp inválido. Use DDD + número, ex.: (85) 98901-6850.",
      );
  }
  if (resource.slug === "recebimentos") {
    if (row.status === "pago" && !row.pago_em)
      throw new FormError("Informe a data de pagamento.");
    if (row.status === "pago" && !row.forma_pagamento)
      throw new FormError("Informe a forma de pagamento.");
  }
  if (resource.slug === "servicos" && row.status === "agendado" && !row.inicio)
    throw new FormError("Informe a data e o horário do atendimento agendado.");
}

export async function salvar(slug: string, id: string | null, form: FormData) {
  const { resource, supabase } = await contexto(slug);
  if (id && !UUID.test(id)) throw new Error("id inválido");
  if (!id && resource.canCreate === false)
    throw new Error("Criação não permitida");
  const formPath = id ? `/admin/${slug}/${id}` : `/admin/${slug}/novo`;

  let row: Record<string, unknown>;
  try {
    row = readForm(resource, form);
    validar(resource, row);
  } catch (e) {
    if (e instanceof FormError) back(formPath, e.message);
    throw e;
  }

  let savedId = id;
  if (id) {
    const { error } = await supabase
      .from(resource.table)
      .update(row)
      .eq("id", id);
    if (error) back(formPath, dbError(error.message));
  } else {
    const { data, error } = await supabase
      .from(resource.table)
      .insert(row)
      .select("id")
      .single();
    if (error) back(formPath, dbError(error.message));
    savedId = data.id;
  }

  revalidatePath(`/admin/${slug}`);
  revalidatePath("/admin");
  const volta = String(form.get("__voltar") ?? "");
  if (volta.startsWith("/admin/") && !volta.includes("//"))
    redirect(`${volta}${volta.includes("?") ? "&" : "?"}ok=1`);
  redirect(`/admin/${slug}/${savedId}?ok=1`);
}

export async function apagar(slug: string, id: string) {
  const { resource, supabase } = await contexto(slug);
  if (!UUID.test(id) || resource.canDelete === false)
    throw new Error("Operação inválida");
  const { data, error } = await supabase
    .from(resource.table)
    .delete()
    .eq("id", id)
    .select("id");
  if (error) back(`/admin/${slug}/${id}`, dbError(error.message));
  if (!data?.length)
    back(`/admin/${slug}/${id}`, "Sem permissão para apagar este registro.");
  revalidatePath(`/admin/${slug}`);
  revalidatePath("/admin");
  redirect(`/admin/${slug}?ok=apagado`);
}

/** Quadro kanban: muda um cartão de coluna. Devolve um erro em texto, ou null. */
export async function moverQuadro(
  slug: string,
  id: string,
  valor: string,
): Promise<string | null> {
  const resource = getResource(slug);
  const campo = resource?.board?.field;
  const field = resource?.fields.find((f) => f.name === campo);
  if (
    !resource ||
    !campo ||
    !UUID.test(id) ||
    !field?.options?.some(([o]) => o === valor)
  )
    return "Operação inválida.";
  const { supabase } = await requireMembro();
  const { data, error } = await supabase
    .from(resource.table)
    .update({ [campo]: valor })
    .eq("id", id)
    .select("id");
  if (error) return dbError(error.message);
  if (!data?.length) return "Sem permissão.";
  revalidatePath(`/admin/${slug}`);
  revalidatePath("/admin");
  return null;
}
