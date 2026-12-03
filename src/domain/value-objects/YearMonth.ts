const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
] as const;

export class YearMonth {
  private constructor(
    public readonly year: number,
    public readonly month: number // 1..12
  ) {}

  static fromString(ym: string): YearMonth {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym.trim());
    if (!match) {
      throw new Error(`YearMonth inválido: "${ym}". Esperado YYYY-MM.`);
    }
    return new YearMonth(Number(match[1]), Number(match[2]));
  }

  static fromISODate(isoDate: string): YearMonth {
    return YearMonth.fromString(isoDate.slice(0, 7));
  }

  static fromPortugueseHeader(raw: string): YearMonth {
    // Ex.: "Dezembro/2026" ou "Dez/26"
    const normalized = raw.trim().toLowerCase();
    const parts = normalized.split('/');
    if (parts.length !== 2) {
      throw new Error(`Competência inválida: "${raw}"`);
    }
    const monthPart = parts[0]!.trim();
    const yearPart = parts[1]!.trim();
    const monthIdx = MONTH_NAMES_PT.findIndex((m) =>
      m.toLowerCase().startsWith(monthPart.slice(0, 3))
    );
    if (monthIdx === -1) {
      throw new Error(`Mês não reconhecido: "${raw}"`);
    }
    const year = yearPart.length === 2 ? 2000 + Number(yearPart) : Number(yearPart);
    return new YearMonth(year, monthIdx + 1);
  }

  static current(now: Date = new Date()): YearMonth {
    return new YearMonth(now.getFullYear(), now.getMonth() + 1);
  }

  toString(): string {
    return `${this.year}-${String(this.month).padStart(2, '0')}`;
  }

  firstDayISO(): string {
    return `${this.toString()}-01`;
  }

  lastDayOfMonth(): number {
    return new Date(Date.UTC(this.year, this.month, 0)).getUTCDate();
  }

  dateWithClampedDay(day: number): string {
    const clamped = Math.min(Math.max(1, day), this.lastDayOfMonth());
    return `${this.toString()}-${String(clamped).padStart(2, '0')}`;
  }

  addMonths(delta: number): YearMonth {
    const total = this.year * 12 + (this.month - 1) + delta;
    const newYear = Math.floor(total / 12);
    const newMonth = (total % 12) + 1;
    return new YearMonth(newYear, newMonth);
  }

  labelPT(): string {
    return `${MONTH_NAMES_PT[this.month - 1]} ${this.year}`;
  }

  shortLabelPT(): string {
    return `${MONTH_NAMES_PT[this.month - 1]!.slice(0, 3)}/${String(this.year).slice(2)}`;
  }
}
