import { aparar } from '../common/texto'
import { PotencialPoluidor } from '../database/enums'

/**
 * Perguntas do plano de negócio, na ordem e com os textos do formulário que
 * o PampaTec usa hoje ("Formulário de envio de Plano de Negócio para
 * Incubadora PampaTec"). Duas perguntas vêm da documentação do projeto e não
 * do formulário: o resumo executivo e a classificação de potencial poluidor
 * (RN12).
 *
 * Telefone, e-mail e CNPJ do formulário original não se repetem aqui: ficam
 * no cadastro do usuário e do empreendedor.
 */
export type TipoDeCampo = 'curto' | 'longo' | 'escolha'

export interface CampoDoFormulario {
  id: string
  rotulo: string
  ajuda?: string
  tipo: TipoDeCampo
  obrigatorio: boolean
  /** Máximo de caracteres. */
  limite: number
  /** Só para `escolha`. */
  opcoes?: { valor: string; rotulo: string }[]
  /** `escolha` que também aceita um texto livre ("Outro"). */
  aceitaOutro?: boolean
}

export interface SecaoDoFormulario {
  id: string
  titulo: string
  campos: CampoDoFormulario[]
}

/** Campos guardados em coluna própria; os demais ficam em `respostas`. */
export const CAMPOS_EM_COLUNA = ['titulo', 'resumoExecutivo', 'potencialPoluidor'] as const

const LIMITE_CURTO = 255
const LIMITE_LONGO = 5000

function longo(id: string, rotulo: string, ajuda: string, obrigatorio = false): CampoDoFormulario {
  return { id, rotulo, ajuda, tipo: 'longo', obrigatorio, limite: LIMITE_LONGO }
}

const ESTAGIOS = [
  'Ideia básica',
  'Projeto básico',
  'Projeto detalhado',
  'Protótipo desenvolvido',
  'Em teste no mercado',
  'Clientes pagando',
]

export const FORMULARIO: SecaoDoFormulario[] = [
  {
    id: 'contato',
    titulo: 'Contato',
    campos: [
      {
        id: 'titulo',
        rotulo: 'Empresa/Projeto',
        ajuda: 'Nome da empresa ou do projeto.',
        tipo: 'curto',
        obrigatorio: true,
        limite: LIMITE_CURTO,
      },
      longo(
        'empreendedores',
        'Empreendedores',
        'Informe os nomes de quem está propondo o empreendimento.',
        true,
      ),
      {
        id: 'enderecoDeCorrespondencia',
        rotulo: 'Endereço de correspondência do responsável',
        ajuda: 'Endereço de correspondência do responsável pela submissão deste plano.',
        tipo: 'curto',
        obrigatorio: false,
        limite: 500,
      },
    ],
  },
  {
    id: 'negocio',
    titulo: 'O Negócio',
    campos: [
      {
        id: 'resumoExecutivo',
        rotulo: 'Resumo executivo',
        ajuda: 'Problema, solução, mercado, equipe e estágio atual do negócio, em poucas linhas.',
        tipo: 'longo',
        obrigatorio: true,
        limite: 20000,
      },
      longo(
        'propostaDeValor',
        'Proposta de valor',
        'Que valor proporcionamos aos nossos clientes? Que problema de nossos clientes ajudamos a solucionar? Que pacotes de produtos ou serviços oferecemos a cada segmento de mercado?',
        true,
      ),
      longo(
        'segmentoDeClientes',
        'Segmento de clientes',
        'Para quem criamos valor? Quais são os nossos clientes mais importantes?',
        true,
      ),
      longo(
        'atividadesChave',
        'Atividades-chave',
        'Que atividades-chave requerem nossas propostas de valor? Nossos canais de distribuição?',
        true,
      ),
    ],
  },
  {
    id: 'mercado',
    titulo: 'Análise de Mercado',
    campos: [
      longo(
        'relacoesComClientes',
        'Relações com clientes',
        'Que tipo de relação esperam os diferentes segmentos de mercado? Que tipo de relações temos estabelecido?',
      ),
      longo(
        'parceriasChave',
        'Parcerias-chave',
        'Quem são nossos parceiros-chave? Que recursos-chave adquirimos de nossos parceiros?',
      ),
      longo(
        'canais',
        'Canais',
        'Que canais preferem nossos segmentos de mercado? Como entregamos nossa proposta de valor ao cliente? Quais têm melhores resultados?',
      ),
      longo(
        'recursosPrincipais',
        'Recursos principais',
        'Que recursos-chave requerem nossas propostas de valor? Nossos canais de distribuição? Relações com clientes? Fontes de renda?',
      ),
      longo('concorrentes', 'Concorrentes', 'Quem são nossos concorrentes? Como trabalham?'),
    ],
  },
  {
    id: 'produto',
    titulo: 'Produto ou Serviço',
    campos: [
      longo(
        'solucaoProposta',
        'Solução proposta',
        'Descreva a tecnologia utilizada, as funcionalidades e como ocorre a experiência do usuário.',
        true,
      ),
      {
        id: 'estagioDeEvolucao',
        rotulo: 'Estágio de evolução',
        ajuda: 'Qual o estágio atual de evolução da solução proposta? Qual o grau de maturidade da solução?',
        tipo: 'escolha',
        obrigatorio: true,
        limite: 100,
        opcoes: ESTAGIOS.map((estagio) => ({ valor: estagio, rotulo: estagio })),
        aceitaOutro: true,
      },
      longo(
        'impactoAmbiental',
        'Impacto ambiental do projeto',
        'Como nosso projeto está alinhado com a preservação de recursos naturais, sustentabilidade e possui valores nesse sentido? Qual o impacto ambiental de acordo com a legislação?',
        true,
      ),
      {
        id: 'potencialPoluidor',
        rotulo: 'Potencial poluidor',
        ajuda: 'Classificação de impacto ambiental da atividade (CONSEMA).',
        tipo: 'escolha',
        obrigatorio: true,
        limite: 20,
        opcoes: [
          { valor: PotencialPoluidor.BAIXO, rotulo: 'Baixo' },
          { valor: PotencialPoluidor.MEDIO, rotulo: 'Médio' },
          { valor: PotencialPoluidor.ALTO, rotulo: 'Alto' },
        ],
      },
      longo(
        'potencialDeInovacao',
        'Potencial de inovação tecnológica',
        'Qual a capacidade de gerar produtos ou serviços inovadores, que agreguem o uso de novas tecnologias?',
      ),
      longo('dificuldadesEsperadas', 'Dificuldades esperadas', 'Quais são nossas principais limitações?'),
      longo(
        'interacaoComUniversidade',
        'Interação entre empresa e Universidade',
        'Em que sentido seremos parceiros da Universidade?',
      ),
      longo(
        'interacaoComComunidadeEGoverno',
        'Interação entre empresa, comunidade e governo',
        'Qual será nossa importância para o meio em que estamos inseridos? Teremos relação com todos os envolvidos?',
      ),
      longo(
        'infraestruturaNecessaria',
        'Infraestrutura necessária para o desenvolvimento e produção',
        'Quanto de espaço será necessário? Mobiliário? Equipamentos?',
      ),
    ],
  },
  {
    id: 'pessoas',
    titulo: 'Gestão de Pessoas',
    campos: [
      longo(
        'formacaoDosSocios',
        'Formação dos sócios',
        'Cursos, tecnólogos, graduação, pós-graduação...',
        true,
      ),
      longo(
        'experienciaDosSocios',
        'Experiência profissional dos sócios',
        'Já trabalhamos em áreas afins ao projeto?',
      ),
      longo(
        'competenciasDosSocios',
        'Competências dos sócios nas áreas técnica, administrativa e comercial',
        'Qual a experiência nos produtos ou serviços que serão comercializados? Em formação de equipes? Vendas?',
      ),
      longo(
        'participacaoAcionaria',
        'Descrição da participação acionária',
        'Haverá sócios? Quanto de participação terão?',
      ),
      longo(
        'geracaoDeEmpregoERenda',
        'Potencial de geração de emprego e renda',
        'Quantos empregos diretos e indiretos serão criados? Qual a estimativa de renda total gerada?',
      ),
    ],
  },
  {
    id: 'financeiro',
    titulo: 'Plano Financeiro',
    campos: [
      longo(
        'fontesDeReceita',
        'Fontes de receita',
        'Por que valor estão dispostos a pagar nossos clientes? Por que pagam atualmente? Como pagam atualmente?',
        true,
      ),
      longo(
        'estruturaDeCustos',
        'Estrutura de custos',
        'Quais são os custos mais importantes inerentes ao nosso modelo de negócio? Quais são os recursos-chave mais caros? Quais são as atividades-chave mais caras?',
        true,
      ),
      longo('investimentoInicial', 'Investimento inicial', 'Quanto de recurso será necessário para iniciar?'),
      longo('custosFixos', 'Custos fixos', 'Salários, aluguel...'),
      longo('custosVariaveis', 'Custos variáveis', 'Impostos, combustível, matéria-prima...'),
    ],
  },
]

export type Respostas = Record<string, string>

/** Quantos erros de respostas são listados de uma vez. */
const MAX_ERROS = 20

const EM_COLUNA: readonly string[] = CAMPOS_EM_COLUNA
/** Perguntas guardadas em `respostas`, com a seção a que pertencem. */
const PERGUNTAS = FORMULARIO.flatMap((secao) =>
  secao.campos
    .filter((campo) => !EM_COLUNA.includes(campo.id))
    .map((campo) => ({ campo, secao: secao.titulo })),
)
const PERGUNTA_POR_ID = new Map(PERGUNTAS.map((pergunta) => [pergunta.campo.id, pergunta.campo]))

/**
 * Confere as respostas recebidas e as devolve prontas para gravar: texto sem
 * espaços nas pontas, e `null` para a resposta que foi apagada. Pergunta
 * desconhecida ou valor inválido entram em `erros`.
 */
export function conferirRespostas(entrada: Record<string, unknown>): {
  respostas: Record<string, string | null>
  erros: string[]
} {
  const respostas: Record<string, string | null> = {}
  const erros: string[] = []

  for (const [id, valor] of Object.entries(entrada)) {
    if (erros.length >= MAX_ERROS) {
      erros.push('Há mais campos com problema; corrija estes e salve de novo.')
      break
    }
    const campo = PERGUNTA_POR_ID.get(id)
    if (!campo) {
      erros.push(`Campo desconhecido: ${id.slice(0, 60)}.`)
      continue
    }
    if (valor === null) {
      respostas[id] = null
      continue
    }
    if (typeof valor !== 'string') {
      erros.push(`${campo.rotulo}: valor inválido.`)
      continue
    }
    const texto = aparar(valor)
    if (texto.length > campo.limite) {
      erros.push(`${campo.rotulo}: use no máximo ${campo.limite} caracteres.`)
    } else if (
      texto &&
      campo.tipo === 'escolha' &&
      !campo.aceitaOutro &&
      !campo.opcoes?.some((opcao) => opcao.valor === texto)
    ) {
      erros.push(`${campo.rotulo}: opção inválida.`)
    } else {
      respostas[id] = texto || null
    }
  }
  return { respostas, erros }
}

/** Junta as respostas novas às já gravadas; a apagada sai do registro. */
export function juntarRespostas(
  atuais: Respostas,
  novas: Record<string, string | null>,
): Respostas {
  const resultado: Respostas = { ...atuais }
  for (const [id, valor] of Object.entries(novas)) {
    if (valor === null) delete resultado[id]
    else resultado[id] = valor
  }
  return resultado
}

/** Perguntas obrigatórias ainda sem resposta, uma mensagem para cada. */
export function respostasQueFaltam(respostas: Respostas): string[] {
  return PERGUNTAS.filter(
    ({ campo }) => campo.obrigatorio && !aparar(respostas[campo.id] ?? ''),
  ).map(({ campo, secao }) => `Preencha "${campo.rotulo}" (${secao}).`)
}
