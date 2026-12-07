"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/Icon";

// Link do menu lateral que se marca como ativo na página atual e fecha o menu no celular.
export default function NavLink({ href, icon, badge = 0, children }: { href: string; icon: string; badge?: number; children: React.ReactNode }) {
  const atual = usePathname();
  const ativo = href === "/admin" ? atual === "/admin" : atual === href || atual.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={ativo ? "page" : undefined}
      onClick={() => {
        const t = document.getElementById("menu-toggle") as HTMLInputElement | null;
        if (t) t.checked = false;
      }}
    >
      <Icon name={icon} />
      <span>{children}</span>
      {badge > 0 && <span className="nav-badge" aria-label={`${badge} conversas não lidas`}>{badge}</span>}
    </Link>
  );
}
