import type { SuggestionOption } from "@magicx-eng/ai-autocomplete-vanilla";

const NAMES = [
  "Ana Silva",
  "Bruno Santos",
  "Camila Oliveira",
  "Daniel Costa",
  "Elena Souza",
  "Felipe Pereira",
  "Gabriela Lima",
  "Henrique Almeida",
  "Isabela Ferreira",
  "João Rodrigues",
  "Karla Gomes",
  "Lucas Martins",
  "Mariana Ribeiro",
  "Nicolas Carvalho",
  "Olívia Araújo",
  "Pedro Nascimento",
  "Quésia Barbosa",
  "Rafael Rocha",
  "Sofia Mendes",
  "Thiago Cavalcanti",
  "Ursula Cardoso",
  "Vinícius Correia",
  "Wanda Teixeira",
  "Xavier Dias",
  "Yasmin Monteiro",
  "Arthur Moreira",
  "Beatriz Nunes",
  "Caio Machado",
  "Diana Pinto",
  "Eduardo Lopes",
  "Fernanda Castro",
  "Gustavo Ramos",
  "Helena Gonçalves",
  "Igor Azevedo",
  "Julia Campos",
  "Kauan Freitas",
  "Larissa Vieira",
  "Matheus Rezende",
  "Natália Borges",
  "Otávio Cunha",
  "Patrícia Duarte",
  "Renan Fonseca",
  "Sara Guimarães",
  "Tomás Leite",
  "Valentina Moura",
  "Wagner Pires",
  "Ximena Batista",
  "Yago Sampaio",
  "Zélia Medeiros",
  "Amanda Barros",
  "Bernardo Figueiredo",
  "Cecília Siqueira",
  "Davi Amaral",
  "Elisa Nogueira",
  "Fábio Andrade",
  "Giovanna Brito",
  "Hugo Coelho",
  "Inês Melo",
  "José Vasconcelos",
  "Karina Pacheco",
  "Leonardo Tavares",
  "Milena Paixão",
  "Nando Alencar",
  "Ofélia Rangel",
  "Paulo Coutinho",
  "Renata Dantas",
  "Samuel Brandão",
  "Tatiana Assis",
  "Ulisses Lacerda",
  "Vitória Esteves",
  "Wesley Moraes",
  "Yuri Magalhães",
  "Aline Diniz",
  "Breno Farias",
  "Clara Barreto",
  "Diego Ventura",
  "Eduarda Fontes",
  "Francisco Aguiar",
  "Graziela Marques",
  "Heitor Queiroz",
  "Irene Bittencourt",
  "Joaquim Trindade",
  "Lívia Sales",
  "Marcos Paiva",
  "Nair Chagas",
  "Oscar Cordeiro",
  "Priscila Viana",
  "Roberto Sá",
  "Silvana Leal",
  "Tadeu Prado",
  "Valéria Mendonça",
  "Willian Braga",
  "Zilda Reis",
  "Adriana Franco",
  "César Noreña",
  "Débora Mota",
  "Emerson Scarpa",
  "Flávia Caldas",
  "Guilherme Luz",
  "Hana Rios",
];

const AREA_CODES = [
  "11",
  "21",
  "31",
  "41",
  "51",
  "61",
  "71",
  "81",
  "85",
  "91",
  "19",
  "27",
  "48",
  "62",
  "65",
  "67",
  "68",
  "69",
  "79",
  "84",
];

function nameToEmail(name: string): string {
  const normalized = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, ".");
  return `${normalized}@example.com`;
}

function generatePhone(index: number): string {
  const areaCode = AREA_CODES[index % AREA_CODES.length];
  const num = String(910000000 + index * 73 + ((index * 137) % 90000000)).slice(0, 9);
  return `+55${areaCode}${num}`;
}

// Seeded pseudo-random to deterministically pick ~30% of contacts
function seededRandom(seed: number): number {
  const x = Math.sin(seed + 1) * 10000;
  return x - Math.floor(x);
}

const nameOptions: SuggestionOption[] = NAMES.map((name, i) => {
  const hasMultipleAccounts = seededRandom(i) < 0.3;
  const accountCount = hasMultipleAccounts ? 2 + (i % 4) : undefined;
  return {
    text: name,
    icon: "👤",
    tag: hasMultipleAccounts ? "(multiple accounts)" : undefined,
    is_tappable: true,
    kind: null,
    metadata: accountCount != null ? { contact_account_count: accountCount } : undefined,
  };
});

const emailOptions: SuggestionOption[] = NAMES.map((name) => ({
  text: nameToEmail(name),
  icon: "📧",
  is_tappable: true,
  kind: null,
}));

const phoneOptions: SuggestionOption[] = NAMES.map((_, i) => ({
  text: generatePhone(i),
  icon: "📱",
  is_tappable: true,
  kind: null,
}));

export const PAYMENT_CONTACTS: SuggestionOption[] = [
  ...nameOptions,
  ...emailOptions,
  ...phoneOptions,
];
