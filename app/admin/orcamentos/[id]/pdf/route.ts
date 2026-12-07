import { NextResponse, type NextRequest } from "next/server";
import { requireMembro } from "@/lib/auth";
import { gerarPdfOrcamento, type Empresa } from "@/lib/orcamento-pdf";
import { UUID } from "@/lib/validar";

// PDF do orçamento com a identidade visual da Polar (gerado na hora).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse("Não encontrado", { status: 404 });
  const { supabase } = await requireMembro();
  const [{ data: o }, { data: cfg }] = await Promise.all([
    supabase.from("orcamentos").select("*").eq("id", id).maybeSingle(),
    supabase.from("configuracoes").select("chave, valor").in("chave", ["empresa", "orcamento"]),
  ]);
  if (!o) return new NextResponse("Não encontrado", { status: 404 });
  const m = Object.fromEntries((cfg ?? []).map((c) => [c.chave, c.valor as Record<string, unknown>]));
  const bytes = await gerarPdfOrcamento(supabase, o, (m.empresa ?? {}) as Empresa, String(m.orcamento?.rodape ?? ""));
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${req.nextUrl.searchParams.get("download") ? "attachment" : "inline"}; filename="${o.numero}.pdf"`, "Cache-Control": "no-store" },
  });
}
