import { NextResponse, type NextRequest } from "next/server";
import { requireMembro } from "@/lib/auth";
import { hojeISO } from "@/lib/format";
import { gerarCSV, gerarXLSX } from "@/lib/planilha";
import { linhasRelatorio, periodo, type Relatorio } from "@/lib/relatorio";
import { gerarPdfRelatorio } from "@/lib/relatorio-pdf";

// Exporta o relatório do período em PDF, Excel ou CSV (respeita o papel de quem pede).
export async function GET(req: NextRequest) {
  const sp = Object.fromEntries(req.nextUrl.searchParams);
  const { supabase } = await requireMembro();
  const { inicio, fim } = periodo(sp, hojeISO());
  const [{ data, error }, { data: emp }] = await Promise.all([
    supabase.rpc("relatorio", { p_inicio: inicio, p_fim: fim }),
    supabase.from("configuracoes").select("valor").eq("chave", "empresa").maybeSingle(),
  ]);
  if (error || !data) return NextResponse.json({ erro: error?.message ?? "Sem dados" }, { status: 400 });
  const linhas = linhasRelatorio(data as Relatorio);
  const nome = `polar-relatorio-${inicio}-a-${fim}`;
  if (sp.formato === "pdf") {
    const empresa = String((emp?.valor as { nome?: string } | null)?.nome ?? "Polar Ar Condicionado");
    const bytes = await gerarPdfRelatorio(empresa, inicio, fim, linhas);
    return new NextResponse(new Uint8Array(bytes), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"`, "Cache-Control": "no-store" } });
  }
  const cab = ["Seção", "Item", "Valor"];
  if (sp.formato === "xlsx") {
    const buf = await gerarXLSX("Relatório", cab, linhas);
    return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nome}.xlsx"` } });
  }
  return new NextResponse(gerarCSV(cab, linhas), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"` } });
}
