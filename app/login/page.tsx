import AuthShell from "@/components/AuthShell";
import Link from "next/link";
import { entrar } from "./actions";

const ERROS: Record<string, string> = {
  campos: "Preencha e-mail e senha.",
  credenciais: "E-mail ou senha incorretos.",
  acesso: "Esta conta não faz parte da equipe ou está desativada.",
  link: "O link expirou ou já foi usado. Peça um novo.",
};

const AVISOS: Record<string, string> = {
  senha: "Senha alterada. Entre com a nova senha.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; ok?: string }>;
}) {
  const { erro, ok } = await searchParams;
  return (
    <AuthShell>
      <form action={entrar} className="card auth-card">
        <h1>Entrar</h1>
        <p className="muted">Acesso da equipe Polar Ar Condicionado</p>
        {ok && AVISOS[ok] && <p className="notice">{AVISOS[ok]}</p>}
        {erro && (
          <p className="alert">{ERROS[erro] ?? "Não foi possível entrar."}</p>
        )}
        <label>
          E-mail
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Senha
          <input
            name="senha"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button type="submit" className="btn primary">
          Entrar
        </button>
        <Link href="/login/recuperar" className="small">
          Esqueci a senha
        </Link>
      </form>
    </AuthShell>
  );
}
