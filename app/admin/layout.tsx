import Link from "next/link";
import { sair } from "@/app/login/actions";
import { pode, requireMembro, type Papel } from "@/lib/auth";
import NavLink from "@/components/NavLink";
import { Logo } from "@/components/Logo";

const MENU: { href: string; icon: string; label: string; papeis?: Papel[] }[] = [
  { href: "/admin", icon: "dashboard", label: "Dashboard" },
  { href: "/admin/prospeccao", icon: "prospeccao", label: "Prospecção de empresas" },
  { href: "/admin/leads", icon: "leads", label: "Leads" },
  { href: "/admin/clientes", icon: "clientes", label: "Clientes" },
  { href: "/admin/whatsapp", icon: "whatsapp", label: "WhatsApp" },
  { href: "/admin/agenda", icon: "agenda", label: "Agenda de atendimentos" },
  { href: "/admin/servicos", icon: "servicos", label: "Serviços" },
  { href: "/admin/orcamentos", icon: "orcamentos", label: "Orçamentos" },
  { href: "/admin/faturamento", icon: "faturamento", label: "Faturamento", papeis: ["financeiro"] },
  { href: "/admin/despesas", icon: "despesas", label: "Despesas", papeis: ["financeiro"] },
  { href: "/admin/relatorios", icon: "relatorios", label: "Relatórios" },
  { href: "/admin/ia", icon: "ia", label: "Inteligência Artificial" },
  { href: "/admin/configuracoes", icon: "configuracoes", label: "Configurações" },
];

const PAPEL: Record<Papel, string> = { admin: "Administrador", comercial: "Comercial", tecnico: "Técnico", financeiro: "Financeiro" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, papel } = await requireMembro();
  const { count: naoLidas } = await supabase.from("wa_conversas").select("telefone", { count: "exact", head: true }).gt("nao_lidas", 0);

  return (
    <div className="shell">
      <input type="checkbox" id="menu-toggle" className="menu-toggle" aria-label="Abrir menu" />
      <header className="topbar">
        <label htmlFor="menu-toggle" className="menu-btn" aria-hidden="true"><span /><span /><span /></label>
        <Logo />
      </header>
      <aside className="sidebar">
        <Link href="/admin" className="brand-link"><Logo /></Link>
        <nav aria-label="Menu principal">
          {MENU.filter((m) => !m.papeis || pode(papel, m.papeis)).map((m) => (
            <NavLink key={m.href} href={m.href} icon={m.icon} badge={m.href === "/admin/whatsapp" ? naoLidas ?? 0 : 0}>
              {m.label}
            </NavLink>
          ))}
        </nav>
        <form action={sair} className="sidebar-foot">
          <span className="small user-email">{user.email}</span>
          <span className="small papel">{PAPEL[papel]}</span>
          <button className="btn ghost small">Sair</button>
        </form>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
