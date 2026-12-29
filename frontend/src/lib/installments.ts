/** Mesma regra do servidor: parcelas iguais e os centavos que sobram na primeira. */
export function splitAmount(total: string, parts: number): { first: number; others: number } | null {
  const cents = Math.round(Number(total) * 100)
  if (!Number.isInteger(parts) || parts < 1 || cents < parts) return null
  const base = Math.floor(cents / parts)
  return { first: (base + (cents % parts)) / 100, others: base / 100 }
}

/** Soma valores "123.45" em centavos, sem os erros de arredondamento de ponto flutuante. */
export const sumMoney = (values: string[]) => values.reduce((acc, v) => acc + Math.round(Number(v) * 100), 0) / 100

/** Avança meses mantendo o dia; dia 31 vira o último dia nos meses mais curtos. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const index = m - 1 + months
  const year = y + Math.floor(index / 12)
  const month = index % 12
  const last = new Date(year, month + 1, 0).getDate()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${year}-${p(month + 1)}-${p(Math.min(d, last))}`
}
