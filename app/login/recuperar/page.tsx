import AuthShell from "@/components/AuthShell";
import Link from "next/link";
import { pedirRecuperacao } from "../actions";

export default async function RecuperarPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; enviado?: string }>;
}) {
  const { erro, enviado } = await searchParams;
  return (
    <AuthShell>
      <form action={pedirRecuperacao} className="card auth-card">
        <h1>Recuperar senha</h1>
        {enviado ? (
          <p className="notice" data-testid="recuperar-enviado">
            Se o e-mail pertencer a uma conta, vai receber um link para criar
            uma nova senha. O link é válido durante pouco tempo.
          </p>
        ) : (
          <p className="muted">
            Indique o e-mail da conta. Vai precisar também do seu app
            autenticador.
          </p>
        )}
        {erro && <p className="alert">Indique o e-mail.</p>}
        <label>
          E-mail
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <button type="submit" className="btn primary">
          Enviar link
        </button>
        <Link href="/login" className="small">
          Voltar ao login
        </Link>
      </form>
    </AuthShell>
  );
}
