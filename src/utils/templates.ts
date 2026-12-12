import type { TemplateItem } from '../types';

/**
 * Nome normalizado para comparar/desambiguar templates do seletor.
 * Ignora caixa, espaços nas pontas e a extensão opcional.
 */
export function normalizarNomeTemplate(nome: string): string {
  const limpo = (nome || '').trim().toLowerCase();
  if (!limpo) return '';
  return limpo.endsWith('.xml') ? limpo : `${limpo}.xml`;
}

/** Índice do template com o mesmo NOME (`-1` quando não há). */
export function indiceTemplatePorNome(lista: TemplateItem[], nome: string): number {
  const alvo = normalizarNomeTemplate(nome);
  if (!alvo) return -1;
  return lista.findIndex(t => normalizarNomeTemplate(t.nome) === alvo);
}

/** `TR_PPCI.xml` + 2 → `TR_PPCI (2).xml` (sufixo antes da extensão). */
export function nomeComSufixo(nome: string, n: number): string {
  const base = (nome || '').trim() || 'Modelo.xml';
  return `${base.replace(/\.xml$/i, '')} (${n}).xml`;
}

/**
 * Primeiro nome livre na lista: o próprio nome, ou `(2)`, `(3)`… se já existir.
 *
 * `indiceDoTemplate` identifica um modelo por id ou por conteúdo XML — nunca pelo
 * nome (dois arquivos homônimos com conteúdos diferentes são modelos distintos, e
 * fundi-los perderia dados). Por isso o seletor é que não pode repetir nomes: quem
 * entra com um nome já usado recebe sufixo.
 */
export function nomeLivreNaLista(lista: TemplateItem[], nome: string): string {
  const usados = new Set(lista.map(t => normalizarNomeTemplate(t.nome)));
  const alvo = (nome || '').trim() || 'Modelo.xml';
  if (!usados.has(normalizarNomeTemplate(alvo))) return alvo;

  for (let n = 2; n < 1000; n++) {
    const candidato = nomeComSufixo(alvo, n);
    if (!usados.has(normalizarNomeTemplate(candidato))) return candidato;
  }

  return nomeComSufixo(alvo, Date.now());
}

/**
 * Renomeia as duplicatas de nome: a primeira ocorrência fica como está e as
 * seguintes recebem `(2)`, `(3)`… — nenhum template é apagado.
 *
 * Serve de migração para listas já salvas com nomes repetidos (o caso
 * "TR_PPCI_UL_Contagem.xml" duas vezes) e de rede de segurança em cada commit.
 */
export function desambiguarNomesDeTemplates(lista: TemplateItem[]): TemplateItem[] {
  const usados = new Set<string>();

  return lista.map(t => {
    const chave = normalizarNomeTemplate(t.nome);
    if (!chave) return t;

    if (!usados.has(chave)) {
      usados.add(chave);
      return t;
    }

    for (let n = 2; n < 1000; n++) {
      const candidato = nomeComSufixo(t.nome, n);
      const chaveCandidato = normalizarNomeTemplate(candidato);
      if (!usados.has(chaveCandidato)) {
        usados.add(chaveCandidato);
        return { ...t, nome: candidato };
      }
    }

    return t;
  });
}

/**
 * Nome do modelo indicado no JSON de preenchimento (`{ xml: "Modelo.xml", dados }`).
 *
 * Devolve `''` quando o JSON não traz o campo (payload puro de dados) — nesse caso
 * quem chamou mantém o comportamento antigo (aplicar no modelo aberto).
 */
export function nomeDoModeloNoJson(json: unknown): string {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return '';
  const nome = (json as { xml?: unknown }).xml;
  return typeof nome === 'string' ? nome.trim() : '';
}
