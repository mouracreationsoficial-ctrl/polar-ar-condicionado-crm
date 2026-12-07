import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

// Destino dos links enviados por e-mail (recuperação de senha).
// Aceita o fluxo PKCE (?code=) e o link com token (?token_hash=&type=).
const DESTINOS = ["/login/nova-senha"];

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = url.searchParams.get("next") ?? "";
  const destino = DESTINOS.includes(next) ? next : "/login";
  const supabase = await createClient();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type === "recovery") {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type }))
      .error;
  }

  const alvo = url.clone();
  alvo.search = "";
  alvo.pathname = ok ? destino : "/login";
  if (!ok) alvo.searchParams.set("erro", "link");
  return NextResponse.redirect(alvo);
}
