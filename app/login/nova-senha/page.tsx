import AuthShell from "@/components/AuthShell";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { definirNovaSenha } from "../actions";

const ERROS: Record<string, string> = {
  curta: "A senha precisa de pelo menos 12 caracteres.",
  diferentes: "As duas senhas não são iguais.",
  codigo: "Código do autenticador inválido.",
  falhou: "Não foi possível mudar a senha. Peça um novo link.",
};

export default async function NovaSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login?erro=link");

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const temMfa = !!factors?.totp.some((f) => f.status === "verified");

  return (
    <AuthShell>
      <form action={definirNovaSenha} className="card auth-card">
        <h1>Nova senha</h1>
        {erro && <p className="alert">{ERROS[erro] ?? ERROS.falhou}</p>}
        <label>
          Nova senha
          <input
            name="senha"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </label>
        <label>
          Repetir a nova senha
          <input
            name="confirmar"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </label>
        {temMfa && (
          <label>
            Código do app autenticador
            <input
              name="codigo"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
              required
            />
          </label>
        )}
        <button type="submit" className="btn primary">
          Guardar nova senha
        </button>
      </form>
    </AuthShell>
  );
}
