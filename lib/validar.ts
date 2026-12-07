export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Telefone brasileiro → E.164 sem "+" (55 + DDD + número), ou null. */
export function telefoneE164(t: unknown): string | null {
  let d = String(t ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!/^55\d{10,11}$/.test(d)) return null;
  return d;
}

export function cnpjValido(c: string) {
  const s = c.toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (!/^[0-9A-Z]{12}\d{2}$/.test(s) || /^(\d)\1{13}$/.test(s)) return false;
  // Dígitos verificadores (válido também para o CNPJ alfanumérico: valor = código ASCII - 48).
  const v = [...s].map((ch) => ch.charCodeAt(0) - 48);
  const dv = (n: number) => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const soma = pesos.reduce((t, p, i) => t + p * v[i], 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === v[12] && dv(13) === v[13];
}

export function cpfValido(c: string) {
  const s = c.replace(/\D/g, "");
  if (s.length !== 11 || /^(\d)\1{10}$/.test(s)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(s[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(s[9]) && dv(10) === Number(s[10]);
}

/** Valida CPF (11) ou CNPJ (14). Vazio é aceito. */
export function documentoValido(doc: unknown) {
  const s = String(doc ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (!s) return true;
  return s.length === 11 ? cpfValido(s) : cnpjValido(s);
}
