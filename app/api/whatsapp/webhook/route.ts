import { NextResponse, type NextRequest } from "next/server";
import { adminClient } from "@/lib/supabase/admin";
import { assinaturaValida, enviarERegistrar, processarWebhook } from "@/lib/whatsapp";

// Webhook oficial da Meta (WhatsApp Cloud API).
// GET: verificação do endereço (hub.challenge). POST: mensagens e status, com assinatura validada.

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === token) {
    return new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("Proibido", { status: 403 });
}

export async function POST(req: NextRequest) {
  const corpo = await req.text();
  if (!assinaturaValida(corpo, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET)) {
    return new NextResponse("Assinatura inválida", { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(corpo);
  } catch {
    return new NextResponse("JSON inválido", { status: 400 });
  }
  const db = adminClient();
  try {
    const respostas = await processarWebhook(db, payload as Parameters<typeof processarWebhook>[1]);
    for (const r of respostas) {
      try {
        await enviarERegistrar(db, r.telefone, r.texto, { automatica: true });
      } catch (e) {
        console.error(`[whatsapp] resposta automática (${r.motivo}) não enviada:`, (e as Error).message);
      }
    }
  } catch (e) {
    console.error("[whatsapp] erro ao processar webhook:", (e as Error).message);
    return new NextResponse("Erro", { status: 500 }); // a Meta tenta de novo
  }
  return NextResponse.json({ ok: true });
}
