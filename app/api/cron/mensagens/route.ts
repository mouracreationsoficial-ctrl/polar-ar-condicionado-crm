import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { enviarTemplate, enviarTexto, garantirConversa, janelaAberta, variantesTelefone, WhatsAppErro } from "@/lib/whatsapp";

// Processa a fila de mensagens programadas e gera lembretes de manutenção.
// Chamado pelo agendador (Vercel Cron, GitHub Actions ou outro) com: Authorization: Bearer CRON_SECRET
export const dynamic = "force-dynamic";

function autorizado(req: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  const h = req.headers.get("authorization") ?? "";
  if (!segredo || segredo.length < 16) return false;
  const a = Buffer.from(h);
  const b = Buffer.from(`Bearer ${segredo}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  return GET(req);
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return new NextResponse("Não autorizado", { status: 401 });
  const db = adminClient();

  const { data: cfg } = await db.from("configuracoes").select("valor").eq("chave", "manutencao").maybeSingle();
  const m = (cfg?.valor ?? {}) as { avisar_dias_antes?: number; hora_envio?: string };
  const { data: lembretes, error: eL } = await db.rpc("gerar_lembretes_manutencao", { p_dias_antes: m.avisar_dias_antes ?? 7, p_hora: m.hora_envio ?? "09:00" });
  if (eL) return NextResponse.json({ erro: eL.message }, { status: 500 });

  const { data: fila, error } = await db.rpc("reservar_mensagens", { p_limite: 25 });
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });

  const resultado = { lembretes_criados: lembretes ?? 0, enviadas: 0, falhas: 0, canceladas: 0 };
  for (const msg of (fila ?? []) as Record<string, unknown>[]) {
    const telefone = String(msg.telefone);
    const variantes = variantesTelefone(telefone);
    const finalizar = (dados: Record<string, unknown>) => db.from("mensagens_programadas").update(dados).eq("id", msg.id);
    try {
      // Respeita o pedido de não receber mensagens.
      const [{ data: conv }, { data: cli }, { data: lead }] = await Promise.all([
        db.from("wa_conversas").select("opt_out, ultima_recebida_em").in("telefone", variantes).order("ultima_recebida_em", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
        db.from("clientes").select("opt_out_whatsapp, consentimento_whatsapp").in("whatsapp", variantes).limit(1).maybeSingle(),
        db.from("leads").select("opt_out_whatsapp").in("whatsapp", variantes).limit(1).maybeSingle(),
      ]);
      if (conv?.opt_out || cli?.opt_out_whatsapp || lead?.opt_out_whatsapp) {
        await finalizar({ status: "cancelada", erro: "Contato pediu para não receber mensagens (opt-out)." });
        resultado.canceladas++;
        continue;
      }
      await garantirConversa(db, telefone, { cliente_id: (msg.cliente_id as string) ?? null, lead_id: (msg.lead_id as string) ?? null });
      const aberta = janelaAberta(conv?.ultima_recebida_em);
      let waId: string;
      let conteudo: string;
      if (aberta && msg.texto) {
        waId = (await enviarTexto(telefone, String(msg.texto))).waId;
        conteudo = String(msg.texto);
      } else if (msg.template_nome) {
        const params = Array.isArray(msg.parametros) ? (msg.parametros as unknown[]).map(String) : [];
        waId = (await enviarTemplate(telefone, String(msg.template_nome), String(msg.template_idioma ?? "pt_BR"), params)).waId;
        conteudo = `[modelo ${msg.template_nome}] ${params.join(" | ")}`;
      } else {
        throw new WhatsAppErro("Fora da janela de 24 h e sem modelo aprovado: configure o nome do template para este tipo de mensagem.");
      }
      const { data: reg } = await db.from("wa_mensagens").insert({
        wa_message_id: waId, telefone, direcao: "enviada", tipo: msg.template_nome && !aberta ? "template" : "text",
        conteudo, template_nome: (msg.template_nome as string) ?? null, status: "enviada", automatica: true,
      }).select("id").single();
      await finalizar({ status: "enviada", enviada_em: new Date().toISOString(), erro: null, wa_mensagem_id: reg?.id ?? null });
      await db.from("wa_conversas").update({ ultima_mensagem_em: new Date().toISOString() }).eq("telefone", telefone);
      resultado.enviadas++;
    } catch (e) {
      const tentativas = Number(msg.tentativas ?? 1);
      const definitivo = e instanceof WhatsAppErro && /configurado|janela|modelo/i.test(e.message);
      await finalizar({
        status: definitivo || tentativas >= 3 ? "falhou" : "agendada",
        agendada_para: definitivo || tentativas >= 3 ? msg.agendada_para : new Date(Date.now() + 15 * 60_000).toISOString(),
        erro: (e as Error).message,
      });
      resultado.falhas++;
    }
  }
  return NextResponse.json(resultado);
}
