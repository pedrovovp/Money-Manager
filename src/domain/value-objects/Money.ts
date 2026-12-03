export class Money {
  private constructor(public readonly cents: number) {
    if (!Number.isInteger(cents)) {
      throw new Error(`Money exige inteiro em centavos, recebido: ${cents}`);
    }
  }

  static fromCents(cents: number): Money {
    return new Money(Math.round(cents));
  }

  static fromDecimal(value: number): Money {
    return new Money(Math.round((value + Number.EPSILON) * 100));
  }

  static parseBRL(raw: string | number): Money {
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) {
        throw new Error(`Valor monetário inválido: "${raw}"`);
      }
      return Money.fromDecimal(raw);
    }

    const stripped = raw.replace(/R\$/gi, '').replace(/\s/g, '').trim();
    if (!stripped) {
      throw new Error(`Valor monetário inválido: "${raw}"`);
    }

    let normalized = stripped;
    if (stripped.includes(',')) {
      normalized = stripped.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d+\.\d{1,2}$/.test(stripped)) {
      normalized = stripped;
    } else {
      normalized = stripped.replace(/\./g, '');
    }

    if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
      throw new Error(`Valor monetário inválido: "${raw}"`);
    }

    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Valor monetário inválido: "${raw}"`);
    }
    return Money.fromDecimal(parsed);
  }

  static tryParseBRL(raw: string | number): Money | null {
    try {
      return Money.parseBRL(raw);
    } catch {
      return null;
    }
  }

  static zero(): Money {
    return new Money(0);
  }

  abs(): Money {
    return new Money(Math.abs(this.cents));
  }

  add(other: Money): Money {
    return new Money(this.cents + other.cents);
  }

  subtract(other: Money): Money {
    return new Money(this.cents - other.cents);
  }

  toDecimal(): number {
    return this.cents / 100;
  }

  formatBRL(): string {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(this.toDecimal());
  }

  formatInputBRL(): string {
    return new Intl.NumberFormat('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(this.toDecimal());
  }
}
