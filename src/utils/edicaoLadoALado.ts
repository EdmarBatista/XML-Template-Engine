/**
 * Regras de salvar/fechar do editor lado a lado (XML do modelo e JSON de dados).
 *
 * Ficam aqui, puras, porque o `App` guarda esse estado em vários `useState` e a
 * regra já se mostrou fácil de inverter: fechar o editor reaplicava o XML de
 * quando ele ABRIU, mesmo depois de o usuário ter salvo — o trabalho salvo era
 * desfeito na saída ("Edição descartada, conteúdo anterior mantido").
 *
 * Regra:
 * - `backup*` é sempre o último estado SALVO (ou o estado de quando o editor
 *   abriu, se nada foi salvo). Fechar sem alterações pendentes não restaura nada;
 * - fechar com alterações pendentes volta ao backup (e só nesse caso a mensagem
 *   fala em "descartada");
 * - o JSON de dados só muda nos `dados` ao salvar, então fechar nunca precisa
 *   restaurar — descarta apenas o texto do editor.
 */

export type ModoLadoALado = 'xml' | 'json-dados';

export interface DecisaoSalvar {
  /**
   * Texto que passa a ser o backup a partir deste salvamento (base de um
   * descarte futuro). `null` = manter o backup atual.
   */
  novoBackupXml: string | null;
  /** Mensagem do toast ('' = nada a avisar). */
  mensagem: string;
}

/**
 * O que fazer ao salvar o editor lado a lado.
 *
 * No XML o texto salvo vira o novo backup: sem isso, fechar depois de salvar
 * voltaria ao XML de antes do editor.
 */
export function decidirSalvarLadoALado(
  modo: ModoLadoALado,
  codigoSalvo: string,
  tinhaAlteracoes: boolean,
  /**
   * `true` = o editor continua aberto (botão "Salvar" e Ctrl+S).
   * `false` = salvamento que precede o fechamento ("Salvar e fechar"): a
   * mensagem não pode dizer que a edição lado a lado continua aberta.
   */
  manterAberto = true
): DecisaoSalvar {
  if (!tinhaAlteracoes) return { novoBackupXml: null, mensagem: '' };

  if (modo === 'xml') {
    return {
      novoBackupXml: codigoSalvo,
      mensagem: manterAberto
        ? 'XML salvo! A edição lado a lado continua aberta.'
        : 'XML salvo e editor fechado.',
    };
  }

  return {
    novoBackupXml: null,
    mensagem: manterAberto
      ? 'JSON de dados aplicado — o preenchimento foi substituído. A edição lado a lado continua aberta.'
      : 'JSON de dados aplicado — o preenchimento foi substituído. Editor fechado.',
  };
}

export interface DecisaoFechar {
  /** `true` = reaplicar o backup (o usuário está descartando alterações). */
  restaurarBackup: boolean;
  mensagem: string;
}

/**
 * O que fazer ao fechar o editor lado a lado (botão X / Esc).
 *
 * `sujo` é `true` quando o texto do editor difere do último salvamento.
 */
export function decidirFecharLadoALado(opcoes: {
  modo: ModoLadoALado;
  sujo: boolean;
  temBackup: boolean;
}): DecisaoFechar {
  const { modo, sujo, temBackup } = opcoes;

  // Nada pendente: só fecha. Restaurar aqui desfaria o que já foi salvo.
  if (!sujo) return { restaurarBackup: false, mensagem: 'Editor lado a lado fechado.' };

  if (modo === 'xml') {
    if (!temBackup) return { restaurarBackup: false, mensagem: 'Editor lado a lado fechado.' };
    return {
      restaurarBackup: true,
      mensagem: 'Edição descartada, conteúdo anterior mantido.',
    };
  }

  // JSON: os `dados` só mudam ao salvar; fechar descarta apenas o texto do editor.
  return { restaurarBackup: false, mensagem: 'Edição de JSON descartada.' };
}

/** Ação escolhida pelo usuário no diálogo de fechamento. */
export type AcaoFechamento = 'salvar' | 'descartar';

/**
 * O fechamento precisa perguntar? Só quando há alteração pendente — sem nada
 * para salvar/descartar, fechar é imediato (não faz sentido interromper).
 */
export function precisaConfirmarFechamento(sujo: boolean): boolean {
  return sujo;
}

export interface DecisaoFechamentoEscolhido {
  /** Salvar antes de fechar (o fechamento só acontece se o salvamento der certo). */
  salvarAntesDeFechar: boolean;
  /** Reaplicar o backup ao fechar (só no descarte de XML). */
  restaurarBackup: boolean;
  mensagem: string;
}

/**
 * Traduz a escolha do diálogo ("Salvar e fechar" / "Descartar") no que fazer.
 *
 * `salvar` devolve a mensagem vazia: o próprio salvamento já avisa. `descartar`
 * no JSON não restaura nada — os `dados` só mudam ao salvar.
 */
export function decidirFechamentoEscolhido(opcoes: {
  modo: ModoLadoALado;
  acao: AcaoFechamento;
  temBackup: boolean;
}): DecisaoFechamentoEscolhido {
  const { modo, acao, temBackup } = opcoes;

  if (acao === 'salvar') {
    return { salvarAntesDeFechar: true, restaurarBackup: false, mensagem: '' };
  }

  if (modo === 'xml' && temBackup) {
    return {
      salvarAntesDeFechar: false,
      restaurarBackup: true,
      mensagem: 'Edição descartada, conteúdo anterior mantido.',
    };
  }

  return {
    salvarAntesDeFechar: false,
    restaurarBackup: false,
    mensagem: modo === 'xml' ? 'Editor lado a lado fechado.' : 'Edição de JSON descartada.',
  };
}

/**
 * Texto do diálogo de fechamento. Precisa ser verdadeiro nos três casos:
 * - XML com backup: descarta as alterações e o DOCUMENTO volta ao último salvo;
 * - XML sem backup: as alterações do editor são descartadas (nada a restaurar);
 * - JSON: idem, e os dados já salvos nunca mudaram (só o texto do editor é perdido).
 */
export function textoConfirmacaoFechamento(opcoes: {
  modo: ModoLadoALado;
  temBackup: boolean;
}): string {
  const { modo, temBackup } = opcoes;

  if (modo === 'xml' && temBackup) {
    return 'As alterações não salvas serão descartadas e o documento volta ao último estado salvo.';
  }

  if (modo === 'xml') {
    return 'As alterações não salvas no editor serão descartadas.';
  }

  return 'As alterações não salvas no editor serão descartadas. Os dados já salvos permanecem.';
}
