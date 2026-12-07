import AuthShell from "@/components/AuthShell";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { sair, verificarMfa } from "../actions";

export default async function MfaPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");

  const { data: aal } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect("/admin");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verificado = factors?.totp.find((f) => f.status === "verified");

  let factorId = verificado?.id;
  let qr: string | null = null;
  let segredo: string | null = null;

  if (!verificado) {
    // Primeiro acesso: limpa tentativas antigas não concluídas e cria um novo QR code.
    for (const f of factors?.all ?? []) {
      if (f.status !== "verified")
        await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data: novo, error } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "App autenticador",
    });
    if (error || !novo) {
      return (
        <AuthShell>
          <div className="card auth-card">
            <p className="alert">
              Não foi possível iniciar o MFA: {error?.message}
            </p>
          </div>
        </AuthShell>
      );
    }
    factorId = novo.id;
    qr = novo.totp.qr_code;
    segredo = novo.totp.secret;
  }

  return (
    <AuthShell>
      <form action={verificarMfa} className="card auth-card">
        <h1>Verificação em dois passos</h1>
        {qr ? (
          <>
            <p className="muted">
              Leia este QR code no seu app autenticador e digite o código de 6
              dígitos.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qr}
              alt="QR code do autenticador"
              width={180}
              height={180}
              className="qr"
            />
            <p className="muted small">
              Ou digite a chave:{" "}
              <code data-testid="totp-secret">{segredo}</code>
            </p>
          </>
        ) : (
          <p className="muted">
            Digite o código de 6 dígitos do seu app autenticador.
          </p>
        )}
        {erro && <p className="alert">Código inválido. Tente de novo.</p>}
        <input type="hidden" name="factorId" value={factorId} />
        <label>
          Código
          <input
            name="codigo"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            autoComplete="one-time-code"
            required
          />
        </label>
        <button type="submit" className="btn primary">
          Confirmar
        </button>
        <button formAction={sair} formNoValidate className="btn ghost">
          Sair
        </button>
      </form>
    </AuthShell>
  );
}
