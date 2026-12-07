import { Logo } from "@/components/Logo";

// Moldura das páginas de entrada: formulário à esquerda, painel da marca à direita.
export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-hero">
        <Logo grande />
        <div>
          <h2>Clientes, orçamentos e atendimentos num só lugar.</h2>
          <p>
            CRM da Polar Ar Condicionado: prospecção de empresas em Fortaleza, agenda técnica,
            orçamentos automáticos, WhatsApp oficial e controle financeiro.
          </p>
        </div>
        <div className="chips">
          <span>Dados protegidos por RLS</span>
          <span>Verificação em dois passos</span>
          <span>Acesso só da equipe</span>
        </div>
      </section>
      <div className="auth-form">{children}</div>
    </main>
  );
}
