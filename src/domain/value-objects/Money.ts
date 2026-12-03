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
      return Money.fromDecimal(raw);
    }
    const cleaned = raw
      .replace(/R\$/g, '')
      .replace(/\s/g, '')
      .replace(/\./g, '')
      .replace(',', '.');
    const parsed = Number.parseFloat(cleaned);
    if (Number.isNaN(parsed)) {
      throw new Error(`Valor monetário inválido: "${raw}"`);
    }
    return Money.fromDecimal(parsed);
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
}
