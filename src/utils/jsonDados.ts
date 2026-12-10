import type { DadosDocumento } from '../types';

/**
 * Aplica um JSON de preenchimento sobre os dados do formulário: **substitui**.
 *
 * Antes os caminhos de JSON faziam `{ ...prev, ...novos }` (mescla), então
 * apagar um campo do JSON não o removia do documento — o valor antigo
 * continuava lá. Agora o JSON aplicado é a nova verdade do preenchimento:
 * campo ausente volta a vazio no formulário e no documento.
 *
 * Usado pelo editor lado a lado (JSON), pela aba JSON do modal de modelo e
 * pelos três caminhos de importação (ZIP só com JSON, drop de arquivos e
 * upload de `.json`).
 */
export function substituirDadosPeloJson(novos: DadosDocumento): DadosDocumento {
  return { ...novos };
}
