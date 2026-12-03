import {
  Category,
  CategoryRule,
  DraftTransaction,
  TransactionType
} from '../entities/Transaction';

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const KEYWORD_CATEGORY_MAP: ReadonlyArray<{
  categoryName: string;
  keywords: readonly string[];
}> = [
  {
    categoryName: 'Energia / Água / Gás',
    keywords: [
      'saneago',
      'chesp',
      'enel',
      'cemig',
      'copel',
      'celesc',
      'sabesp',
      'sanepar',
      'equatorial',
      'neoenergia',
      'energisa',
      'cpfl',
      'comgas',
      'ultragaz',
      'supergasbras',
      'hidroeletrica'
    ]
  },
  {
    categoryName: 'Internet / Celular',
    keywords: [
      'internet',
      'fibra',
      'claro',
      'vivo',
      'tim ',
      'algar',
      'starlink',
      'telefonia'
    ]
  },
  {
    categoryName: 'Assinaturas',
    keywords: [
      'netflix',
      'spotify',
      'amazon prime',
      'prime video',
      'disney',
      'hbo',
      'apple.com',
      'google one',
      'youtube',
      'chatgpt',
      'openai',
      'icloud'
    ]
  },
  {
    categoryName: 'Educação',
    keywords: [
      'uniao dos discentes',
      'faculdade',
      'universidade',
      'escola',
      'colegio',
      'udemy',
      'alura',
      'coursera',
      'mensalidade escolar'
    ]
  },
  {
    categoryName: 'Seguro / Impostos',
    keywords: [
      'tokio marine',
      'porto seguro',
      'azul seguros',
      'bradesco seguros',
      'allianz',
      'iof ',
      'ipva',
      'iptu',
      'darf',
      'detran',
      'departamento estadual de transito'
    ]
  },
  {
    categoryName: 'Supermercado',
    keywords: [
      'supermercado',
      'atacadao',
      'assai',
      'carrefour',
      'pao de acucar',
      'bretas',
      'tatico',
      'hortifruti',
      'sacolao'
    ]
  },
  {
    categoryName: 'Alimentação / Delivery',
    keywords: [
      'ifood',
      'rappi',
      'uber eats',
      'ze delivery',
      'panificadora',
      'padaria',
      'lanchonete',
      'restaurante',
      'pizzaria',
      'hamburgueria',
      'mcdonald',
      'burger king',
      'subway',
      'cafeteria'
    ]
  },
  {
    categoryName: 'Transporte / Combustível',
    keywords: [
      'auto posto',
      'posto ',
      'shell',
      'ipiranga',
      'petrobras',
      'combustivel',
      'uber ',
      '99app',
      '99 pop',
      'estacionamento',
      'pedagio',
      'sem parar',
      'veloe'
    ]
  },
  {
    categoryName: 'Saúde / Farmácia',
    keywords: [
      'farmacia',
      'drogaria',
      'droga ',
      'raia',
      'drogasil',
      'pacheco',
      'hospital',
      'clinica',
      'laboratorio',
      'unimed',
      'odonto'
    ]
  },
  {
    categoryName: 'Casa / Decoração',
    keywords: [
      'construtora',
      'parafusos',
      'leroy merlin',
      'telhanorte',
      'material de construcao',
      'sistemas de seguranca'
    ]
  },
  {
    categoryName: 'Lazer / Viagens',
    keywords: [
      'ingresso.com',
      'cinema',
      'cinemark',
      'teatro',
      'airbnb',
      'booking',
      'decolar',
      'latam',
      'azul linhas',
      'gol linhas'
    ]
  },
  {
    categoryName: 'Aporte / Reserva',
    keywords: ['fundo de investimento', 'tesouro direto', 'equilibrio entre contas']
  }
];

const BANK_CATEGORY_ALIAS_MAP: Record<string, string> = {
  salario: 'Salário',
  supermercado: 'Supermercado',
  alimentacao: 'Alimentação / Delivery',
  transporte: 'Transporte / Combustível',
  saude: 'Saúde / Farmácia',
  casa: 'Casa / Decoração',
  seguro: 'Seguro / Impostos',
  'impostos e tributos': 'Seguro / Impostos',
  tarifas: 'Seguro / Impostos',
  'lazer e entretenimento': 'Lazer / Viagens',
  investimentos: 'Aporte / Reserva',
  educacao: 'Educação',
  beneficios: 'Renda Extra / Bônus',
  reembolso: 'Renda Extra / Bônus',
  doacoes: 'Outros',
  'credito e financiamento': 'Outros',
  contas: 'Outros',
  transferencia: 'Outros',
  'outra categoria': 'Outros'
};

function findCategoryByName(
  categories: readonly Category[],
  targetName: string,
  allowedTypes?: readonly TransactionType[]
): Category | undefined {
  const normTarget = normalizeText(targetName);
  const candidates = allowedTypes
    ? categories.filter((c) => c.active && allowedTypes.includes(c.defaultType))
    : categories.filter((c) => c.active);

  return (
    candidates.find((c) => normalizeText(c.name) === normTarget) ??
    candidates.find((c) => normalizeText(c.name).includes(normTarget))
  );
}

function isExpenseType(type: TransactionType): boolean {
  return type === 'Despesa Fixa' || type === 'Despesa Variável';
}

export class CategoryMatcher {
  static resolve(
    item: DraftTransaction,
    categories: readonly Category[],
    sortedRules: readonly CategoryRule[]
  ): { categoryId: string | null; type: TransactionType } {
    const descNorm = normalizeText(item.description);

    // 1. Regras personalizadas do usuário têm prioridade máxima
    const matchedRule = sortedRules.find((r) => descNorm.includes(normalizeText(r.keyword)));
    if (matchedRule) {
      const ruleCat = categories.find((c) => c.id === matchedRule.categoryId);
      const nextType =
        matchedRule.overrideType ??
        (isExpenseType(item.type) && ruleCat && isExpenseType(ruleCat.defaultType)
          ? ruleCat.defaultType
          : item.type);
      return {
        categoryId: matchedRule.categoryId,
        type: nextType
      };
    }

    if (item.categoryId || item.kind === 'transfer' || categories.length === 0) {
      return { categoryId: item.categoryId, type: item.type };
    }

    // 2. Entradas e Investimentos devem receber categorias do mesmo grupo (para bater no Resumo Anual)
    if (item.type === 'Entrada') {
      const suggestedNorm = item.suggestedCategoryName
        ? normalizeText(item.suggestedCategoryName)
        : '';
      const targetName =
        suggestedNorm === 'salario' || descNorm.includes('salario')
          ? 'Salário'
          : descNorm.includes('vale alimentacao') || descNorm.includes('vale refeicao')
            ? 'Vale Alimentação / Refeição'
            : 'Renda Extra / Bônus';
      const cat =
        findCategoryByName(categories, targetName, ['Entrada']) ??
        categories.find((c) => c.active && c.defaultType === 'Entrada');
      return { categoryId: cat?.id ?? null, type: item.type };
    }

    if (item.type === 'Investimento / Aporte') {
      const cat =
        findCategoryByName(categories, 'Aporte / Reserva', ['Investimento / Aporte']) ??
        categories.find((c) => c.active && c.defaultType === 'Investimento / Aporte');
      return { categoryId: cat?.id ?? null, type: item.type };
    }

    // 3. Despesas: primeiro palavras-chave de estabelecimentos/concessionárias conhecidas
    const expenseTypes: TransactionType[] = ['Despesa Fixa', 'Despesa Variável'];
    for (const entry of KEYWORD_CATEGORY_MAP) {
      if (entry.keywords.some((kw) => descNorm.includes(kw))) {
        const cat = findCategoryByName(categories, entry.categoryName, expenseTypes);
        if (cat) {
          return { categoryId: cat.id, type: cat.defaultType };
        }
      }
    }

    // 4. Categoria fornecida pelo próprio extrato do banco (ex.: coluna Categoria do BTG)
    if (item.suggestedCategoryName) {
      const suggestedNorm = normalizeText(item.suggestedCategoryName);
      const mappedName = BANK_CATEGORY_ALIAS_MAP[suggestedNorm] ?? item.suggestedCategoryName;
      const cat = findCategoryByName(categories, mappedName, expenseTypes);
      if (cat) {
        return { categoryId: cat.id, type: cat.defaultType };
      }
    }

    // 5. Fallback para 'Outros' em despesas
    const fallbackCat = findCategoryByName(categories, 'Outros', expenseTypes);
    return {
      categoryId: fallbackCat?.id ?? null,
      type: item.type
    };
  }
}
