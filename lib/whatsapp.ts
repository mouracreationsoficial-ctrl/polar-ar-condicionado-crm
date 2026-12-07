import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// =====================================================================
// WhatsApp Business Platform (Cloud API oficial da Meta).
// Credenciais só em variáveis de ambiente do servidor:
//   WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET,
//   WHATSAPP_VERIFY_TOKEN, WHATSAPP_API_VERSION (opcional)
// Sem credenciais, nada é enviado e a tela mostra o que falta.
// =====================================================================

export function whatsappConfig() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN ?? "";
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID ?? "";
  const versao = process.env.WHATSAPP_API_VERSION || "v23.0";
  const base = (
    process.env.WHATSAPP_API_BASE || "https://graph.facebook.com"
  ).replace(/\/$/, "");
  const faltando = [
    !token && "WHATSAPP_ACCESS_TOKEN",
    !phoneId && "WHATSAPP_PHONE_NUMBER_ID",
    !process.env.WHATSAPP_APP_SECRET && "WHATSAPP_APP_SECRET",
    !process.env.WHATSAPP_VERIFY_TOKEN && "WHATSAPP_VERIFY_TOKEN",
  ].filter(Boolean) as string[];
  return {
    token,
    phoneId,
    versao,
    base,
    podeEnviar: Boolean(token && phoneId),
    faltando,
  };
}

export class WhatsAppErro extends Error {}

type Envio = { waId: string };

async function chamarApi(corpo: Record<string, unknown>): Promise<Envio> {
  const c = whatsappConfig();
  if (!c.podeEnviar)
    throw new WhatsAppErro(
      `WhatsApp não configurado: faltam ${c.faltando.filter((f) => f.startsWith("WHATSAPP_ACCESS") || f.startsWith("WHATSAPP_PHONE")).join(", ")}.`,
    );
  const res = await fetch(`${c.base}/${c.versao}/${c.phoneId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${c.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...corpo,
    }),
    signal: AbortSignal.timeout(15000),
  }).catch((e) => {
    throw new WhatsAppErro(
      `Falha de rede ao chamar a API do WhatsApp: ${e.message}`,
    );
  });
  const json = (await res.json().catch(() => ({}))) as {
    messages?: { id: string }[];
    error?: { message?: string; code?: number };
  };
  if (!res.ok || !json.messages?.[0]?.id) {
    const msg = json.error?.message ?? `HTTP ${res.status}`;
    if (json.error?.code === 131047)
      throw new WhatsAppErro(
        "Fora da janela de 24 h: use um modelo (template) aprovado pela Meta.",
      );
    throw new WhatsAppErro(`A Meta recusou o envio: ${msg}`);
  }
  return { waId: json.messages[0].id };
}

export const enviarTexto = (para: string, texto: string) =>
  chamarApi({
    to: para,
    type: "text",
    text: { preview_url: false, body: texto.slice(0, 4096) },
  });

export const enviarTemplate = (
  para: string,
  nome: string,
  idioma: string,
  parametros: string[],
  documento?: { link: string; nome: string },
) =>
  chamarApi({
    to: para,
    type: "template",
    template: {
      name: nome,
      language: { code: idioma || "pt_BR" },
      components: [
        ...(documento
          ? [
              {
                type: "header",
                parameters: [
                  {
                    type: "document",
                    document: {
                      link: documento.link,
                      filename: documento.nome,
                    },
                  },
                ],
              },
            ]
          : []),
        ...(parametros.length
          ? [
              {
                type: "body",
                parameters: parametros.map((p) => ({
                  type: "text",
                  text: String(p).slice(0, 1000),
                })),
              },
            ]
          : []),
      ],
    },
  });

export const enviarDocumento = (
  para: string,
  link: string,
  nome: string,
  legenda: string,
) =>
  chamarApi({
    to: para,
    type: "document",
    document: { link, filename: nome, caption: legenda.slice(0, 1024) },
  });

/** Assinatura X-Hub-Signature-256 do webhook (HMAC-SHA256 do corpo com o App Secret). */
export function assinaturaValida(
  corpo: string,
  cabecalho: string | null,
  segredo: string | undefined,
) {
  if (!segredo || !cabecalho?.startsWith("sha256=")) return false;
  const esperado = Buffer.from(
    createHmac("sha256", segredo).update(corpo, "utf8").digest("hex"),
  );
  const recebido = Buffer.from(cabecalho.slice(7));
  return (
    esperado.length === recebido.length && timingSafeEqual(esperado, recebido)
  );
}

/** Números brasileiros: a Meta pode entregar o wa_id sem o nono dígito. */
export function variantesTelefone(t: string) {
  const v = new Set([t]);
  const m = /^55(\d{2})(\d{8})$/.exec(t);
  if (m && /^[6-9]/.test(m[2])) v.add(`55${m[1]}9${m[2]}`);
  const m2 = /^55(\d{2})9(\d{8})$/.exec(t);
  if (m2) v.add(`55${m2[1]}${m2[2]}`);
  return [...v];
}

/** Janela de 24 h aberta (o cliente escreveu nas últimas 24 h)? */
export function janelaAberta(ultimaRecebida: string | null | undefined) {
  return Boolean(
    ultimaRecebida &&
    Date.now() - new Date(ultimaRecebida).getTime() < 24 * 3600_000,
  );
}

type ConfigWa = {
  boas_vindas_ativa?: boolean;
  boas_vindas_texto?: string;
  fora_horario_ativo?: boolean;
  fora_horario_texto?: string;
  horario?: {
    dias_uteis?: number[];
    inicio?: string;
    fim?: string;
    sabado_fim?: string;
  };
  palavras_humano?: string[];
  palavras_sair?: string[];
};

export function dentroDoHorario(cfg: ConfigWa, agora = new Date()) {
  const h = cfg.horario ?? {};
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Fortaleza",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(agora);
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    partes.find((p) => p.type === "weekday")!.value,
  );
  const hm = `${partes.find((p) => p.type === "hour")!.value}:${partes.find((p) => p.type === "minute")!.value}`;
  const inicio = h.inicio ?? "08:00";
  if ((h.dias_uteis ?? [1, 2, 3, 4, 5]).includes(dia))
    return hm >= inicio && hm < (h.fim ?? "18:00");
  if (dia === 6 && h.sabado_fim) return hm >= inicio && hm < h.sabado_fim;
  return false;
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

type MsgEntrada = {
  from: string;
  id: string;
  timestamp?: string;
  type: string;
  text?: { body: string };
  button?: { text: string };
  interactive?: {
    button_reply?: { title: string };
    list_reply?: { title: string };
  };
  caption?: string;
};
type Payload = {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: {
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: MsgEntrada[];
        statuses?: {
          id: string;
          status: string;
          errors?: { title?: string; message?: string }[];
        }[];
      };
    }[];
  }[];
};

export type RespostaAutomatica = {
  telefone: string;
  texto: string;
  motivo: string;
};

/**
 * Processa o webhook da Meta: grava mensagens recebidas, liga a conversa ao cliente/lead,
 * trata SAIR/ATENDENTE e atualiza status de entrega. Devolve as respostas automáticas a enviar.
 */
export async function processarWebhook(
  db: SupabaseClient,
  payload: Payload,
  agora = new Date(),
) {
  const respostas: RespostaAutomatica[] = [];
  if (payload.object !== "whatsapp_business_account") return respostas;
  const { data: cfgRow } = await db
    .from("configuracoes")
    .select("valor")
    .eq("chave", "whatsapp")
    .maybeSingle();
  const cfg = (cfgRow?.valor ?? {}) as ConfigWa;
  const sair = (cfg.palavras_sair ?? ["sair", "parar"]).map(norm);
  const humano = (cfg.palavras_humano ?? ["atendente"]).map(norm);

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      if (!v) continue;

      for (const st of v.statuses ?? []) {
        const mapa: Record<string, string> = {
          sent: "enviada",
          delivered: "entregue",
          read: "lida",
          failed: "falhou",
        };
        const status = mapa[st.status];
        if (!status) continue;
        await db
          .from("wa_mensagens")
          .update({
            status,
            erro: st.errors?.[0]?.message ?? st.errors?.[0]?.title ?? null,
          })
          .eq("wa_message_id", st.id);
        if (status === "falhou") {
          await db
            .from("mensagens_programadas")
            .update({
              status: "falhou",
              erro: st.errors?.[0]?.title ?? "Falha informada pela Meta",
            })
            .in(
              "wa_mensagem_id",
              (
                await db
                  .from("wa_mensagens")
                  .select("id")
                  .eq("wa_message_id", st.id)
              ).data?.map((m) => m.id) ?? [],
            );
        }
      }

      for (const m of v.messages ?? []) {
        const tel = m.from.replace(/\D/g, "");
        if (!/^\d{10,15}$/.test(tel)) continue;
        const nomePerfil =
          v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name ?? null;
        const texto =
          m.text?.body ??
          m.button?.text ??
          m.interactive?.button_reply?.title ??
          m.interactive?.list_reply?.title ??
          m.caption ??
          `[${m.type}]`;
        const quando = m.timestamp
          ? new Date(Number(m.timestamp) * 1000).toISOString()
          : agora.toISOString();

        // Já processada? (a Meta reenvia webhooks)
        const { data: dup } = await db
          .from("wa_mensagens")
          .select("id")
          .eq("wa_message_id", m.id)
          .maybeSingle();
        if (dup) continue;

        const { data: conversa } = await db
          .from("wa_conversas")
          .select("*")
          .eq("telefone", tel)
          .maybeSingle();
        const variantes = variantesTelefone(tel);
        let clienteId = conversa?.cliente_id ?? null;
        let leadId = conversa?.lead_id ?? null;
        if (!clienteId)
          clienteId =
            (
              await db
                .from("clientes")
                .select("id")
                .in("whatsapp", variantes)
                .limit(1)
                .maybeSingle()
            ).data?.id ?? null;
        if (!clienteId && !leadId)
          leadId =
            (
              await db
                .from("leads")
                .select("id")
                .in("whatsapp", variantes)
                .limit(1)
                .maybeSingle()
            ).data?.id ?? null;

        const novo = !conversa;
        const t = norm(texto);
        const pediuSair = sair.includes(t);
        const pediuHumano = humano.some((p) => t === p || t.includes(p));

        const { error: e1 } = await db.from("wa_conversas").upsert(
          {
            telefone: tel,
            nome_perfil: nomePerfil ?? conversa?.nome_perfil ?? null,
            cliente_id: clienteId,
            lead_id: leadId,
            ultima_mensagem_em: quando,
            ultima_recebida_em: quando,
            nao_lidas: (conversa?.nao_lidas ?? 0) + 1,
            atendimento_humano: conversa?.atendimento_humano || pediuHumano,
            opt_out: pediuSair ? true : (conversa?.opt_out ?? false),
          },
          { onConflict: "telefone" },
        );
        if (e1) throw e1;
        const { error: e2 } = await db
          .from("wa_mensagens")
          .insert({
            wa_message_id: m.id,
            telefone: tel,
            direcao: "recebida",
            tipo: m.type,
            conteudo: texto,
            status: "recebida",
            criado_em: quando,
          });
        if (e2 && !e2.message.includes("duplicate")) throw e2;

        if (clienteId)
          await db
            .from("interacoes")
            .insert({
              cliente_id: clienteId,
              tipo: "whatsapp",
              direcao: "recebida",
              resumo: texto.slice(0, 4000),
              data: quando,
              autor_id: null,
            });
        else if (leadId)
          await db
            .from("interacoes")
            .insert({
              lead_id: leadId,
              tipo: "whatsapp",
              direcao: "recebida",
              resumo: texto.slice(0, 4000),
              data: quando,
              autor_id: null,
            });

        if (pediuSair) {
          if (clienteId)
            await db
              .from("clientes")
              .update({ opt_out_whatsapp: true })
              .eq("id", clienteId);
          if (leadId)
            await db
              .from("leads")
              .update({ opt_out_whatsapp: true })
              .eq("id", leadId);
          await db
            .from("mensagens_programadas")
            .update({
              status: "cancelada",
              erro: "Contato pediu para não receber mensagens",
            })
            .in("telefone", variantes)
            .eq("status", "agendada");
          respostas.push({
            telefone: tel,
            texto:
              "Pronto. Você não receberá mais mensagens automáticas da Polar Ar Condicionado. Se precisar, é só escrever.",
            motivo: "opt_out",
          });
          continue;
        }
        if (pediuHumano) {
          await db
            .from("notificacoes")
            .insert({
              tipo: "atendimento_humano",
              titulo: `${nomePerfil ?? tel} pediu atendimento humano`,
              link: `/admin/whatsapp/${tel}`,
            });
          respostas.push({
            telefone: tel,
            texto:
              "Certo! Um atendente da Polar vai continuar a conversa em instantes.",
            motivo: "humano",
          });
          continue;
        }
        if (novo) {
          await db
            .from("notificacoes")
            .insert({
              tipo: "novo_contato",
              titulo: `Novo contato no WhatsApp: ${nomePerfil ?? tel}`,
              link: `/admin/whatsapp/${tel}`,
            });
          if (cfg.boas_vindas_ativa && cfg.boas_vindas_texto) {
            respostas.push({
              telefone: tel,
              texto: cfg.boas_vindas_texto,
              motivo: "boas_vindas",
            });
            await db
              .from("wa_conversas")
              .update({ boas_vindas_em: agora.toISOString() })
              .eq("telefone", tel);
            continue;
          }
        }
        if (
          cfg.fora_horario_ativo &&
          cfg.fora_horario_texto &&
          !dentroDoHorario(cfg, agora) &&
          !conversa?.atendimento_humano
        ) {
          // No máximo uma resposta de fora do horário a cada 12 h por conversa.
          const { data: ultimaAuto } = await db
            .from("wa_mensagens")
            .select("criado_em")
            .eq("telefone", tel)
            .eq("automatica", true)
            .order("criado_em", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (
            !ultimaAuto ||
            agora.getTime() - new Date(ultimaAuto.criado_em).getTime() >
              12 * 3600_000
          )
            respostas.push({
              telefone: tel,
              texto: cfg.fora_horario_texto,
              motivo: "fora_horario",
            });
        }
      }
    }
  }
  return respostas;
}

/** Envia texto livre e registra a mensagem (para respostas automáticas e envio manual). */
export async function enviarERegistrar(
  db: SupabaseClient,
  telefone: string,
  texto: string,
  opts: { automatica?: boolean; userId?: string | null } = {},
) {
  const { data: msg, error } = await db
    .from("wa_mensagens")
    .insert({
      telefone,
      direcao: "enviada",
      tipo: "text",
      conteudo: texto,
      status: "pendente",
      automatica: opts.automatica ?? false,
      enviada_por: opts.userId ?? null,
    })
    .select("id")
    .single();
  if (error) throw error;
  try {
    const r = await enviarTexto(telefone, texto);
    await db
      .from("wa_mensagens")
      .update({ wa_message_id: r.waId, status: "enviada" })
      .eq("id", msg.id);
    await db
      .from("wa_conversas")
      .update({ ultima_mensagem_em: new Date().toISOString() })
      .eq("telefone", telefone);
    return { id: msg.id as string, waId: r.waId };
  } catch (e) {
    await db
      .from("wa_mensagens")
      .update({ status: "falhou", erro: (e as Error).message })
      .eq("id", msg.id);
    throw e;
  }
}

export async function garantirConversa(db: SupabaseClient, telefone: string, ligacao: { cliente_id?: string | null; lead_id?: string | null } = {}) {
  const { error } = await db.from("wa_conversas").upsert({ telefone, ...ligacao }, { onConflict: "telefone", ignoreDuplicates: true });
  if (error) throw error;
}
