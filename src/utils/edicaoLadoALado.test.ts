// Regressão do editor lado a lado: fechar o editor não pode desfazer o que já foi
// salvo. O `backup` é a base do descarte, então ele precisa acompanhar o
// salvamento — antes ficava preso ao XML de quando o editor abriu.

import { describe, expect, it } from 'vitest';
import {
  decidirFechamentoEscolhido,
  decidirFecharLadoALado,
  decidirSalvarLadoALado,
  precisaConfirmarFechamento,
  textoConfirmacaoFechamento,
} from './edicaoLadoALado';

describe('salvar no editor lado a lado', () => {
  it('XML: o texto salvo vira o novo backup (base do próximo descarte)', () => {
    const decisao = decidirSalvarLadoALado('xml', '<documento><conteudo/></documento>', true);
    expect(decisao.novoBackupXml).toBe('<documento><conteudo/></documento>');
    expect(decisao.mensagem).toContain('XML salvo');
  });

  it('XML: sem alterações pendentes não há o que salvar nem backup novo', () => {
    const decisao = decidirSalvarLadoALado('xml', 'igual', false);
    expect(decisao.novoBackupXml).toBeNull();
    expect(decisao.mensagem).toBe('');
  });

  it('JSON: salvar não mexe no backup do XML (os dados só mudam em `dados`)', () => {
    const decisao = decidirSalvarLadoALado('json-dados', '{"a":1}', true);
    expect(decisao.novoBackupXml).toBeNull();
    expect(decisao.mensagem).toContain('JSON de dados aplicado');
  });
});

describe('fechar o editor lado a lado', () => {
  it('XML salvo e sem alteração pendente: NÃO restaura o XML anterior', () => {
    // Este é o bug relatado: salvar e fechar voltava ao conteúdo de antes do editor.
    const decisao = decidirFecharLadoALado({ modo: 'xml', sujo: false, temBackup: true });
    expect(decisao.restaurarBackup).toBe(false);
    expect(decisao.mensagem).not.toContain('descartada');
  });

  it('XML com alteração pendente: restaura o backup e avisa que descartou', () => {
    const decisao = decidirFecharLadoALado({ modo: 'xml', sujo: true, temBackup: true });
    expect(decisao.restaurarBackup).toBe(true);
    expect(decisao.mensagem).toBe('Edição descartada, conteúdo anterior mantido.');
  });

  it('XML sem backup disponível: fecha sem restaurar', () => {
    const decisao = decidirFecharLadoALado({ modo: 'xml', sujo: true, temBackup: false });
    expect(decisao.restaurarBackup).toBe(false);
  });

  it('JSON salvo e sem alteração pendente: fecha sem falar em descarte', () => {
    const decisao = decidirFecharLadoALado({ modo: 'json-dados', sujo: false, temBackup: true });
    expect(decisao.restaurarBackup).toBe(false);
    expect(decisao.mensagem).not.toContain('descartada');
  });

  it('JSON com alteração pendente: descarta só o texto do editor (dados não voltam)', () => {
    const decisao = decidirFecharLadoALado({ modo: 'json-dados', sujo: true, temBackup: false });
    expect(decisao.restaurarBackup).toBe(false);
    expect(decisao.mensagem).toBe('Edição de JSON descartada.');
  });
});

describe('diálogo de fechamento (salvar ou descartar?)', () => {
  it('só pergunta quando há alteração pendente', () => {
    expect(precisaConfirmarFechamento(true)).toBe(true);
    expect(precisaConfirmarFechamento(false)).toBe(false);
  });

  it('"Salvar e fechar": salva antes, não restaura e não avisa descarte', () => {
    const decisao = decidirFechamentoEscolhido({ modo: 'xml', acao: 'salvar', temBackup: true });
    expect(decisao.salvarAntesDeFechar).toBe(true);
    expect(decisao.restaurarBackup).toBe(false);
    expect(decisao.mensagem).toBe('');
  });

  it('"Descartar" no XML: volta ao último salvamento', () => {
    const decisao = decidirFechamentoEscolhido({ modo: 'xml', acao: 'descartar', temBackup: true });
    expect(decisao.salvarAntesDeFechar).toBe(false);
    expect(decisao.restaurarBackup).toBe(true);
    expect(decisao.mensagem).toBe('Edição descartada, conteúdo anterior mantido.');
  });

  it('"Descartar" no XML sem backup: fecha sem restaurar', () => {
    const decisao = decidirFechamentoEscolhido({ modo: 'xml', acao: 'descartar', temBackup: false });
    expect(decisao.restaurarBackup).toBe(false);
  });

  it('"Descartar" no JSON: descarta só o texto do editor', () => {
    const decisao = decidirFechamentoEscolhido({ modo: 'json-dados', acao: 'descartar', temBackup: false });
    expect(decisao.salvarAntesDeFechar).toBe(false);
    expect(decisao.restaurarBackup).toBe(false);
    expect(decisao.mensagem).toBe('Edição de JSON descartada.');
  });
});

describe('mensagem do salvamento conforme a intenção (XML e JSON)', () => {
  it('XML: "Salvar e fechar" não pode dizer que a edição continua aberta', () => {
    const decisao = decidirSalvarLadoALado('xml', '<documento/>', true, false);
    expect(decisao.mensagem).toBe('XML salvo e editor fechado.');
    expect(decisao.mensagem).not.toContain('continua aberta');
  });

  it('JSON: "Salvar e fechar" não pode dizer que a edição continua aberta', () => {
    const decisao = decidirSalvarLadoALado('json-dados', '{"a":1}', true, false);
    expect(decisao.mensagem).toBe(
      'JSON de dados aplicado — o preenchimento foi substituído. Editor fechado.'
    );
    expect(decisao.mensagem).not.toContain('continua aberta');
  });

  it('XML: botão "Salvar" (sem fechar) mantém o aviso de que o editor segue aberto', () => {
    expect(decidirSalvarLadoALado('xml', '<documento/>', true).mensagem).toContain('continua aberta');
  });

  it('JSON: botão "Salvar" (sem fechar) mantém o aviso de que o editor segue aberto', () => {
    expect(decidirSalvarLadoALado('json-dados', '{}', true).mensagem).toContain('continua aberta');
  });
});

describe('texto do diálogo de fechamento', () => {
  it('XML com backup: promete voltar ao último estado salvo', () => {
    const texto = textoConfirmacaoFechamento({ modo: 'xml', temBackup: true });
    expect(texto).toContain('volta ao último estado salvo');
    expect(texto).not.toContain('editor volta');
  });

  it('XML sem backup: só descarta as alterações (nada é restaurado)', () => {
    const texto = textoConfirmacaoFechamento({ modo: 'xml', temBackup: false });
    expect(texto).toBe('As alterações não salvas no editor serão descartadas.');
  });

  it('JSON: avisa que os dados salvos permanecem', () => {
    const texto = textoConfirmacaoFechamento({ modo: 'json-dados', temBackup: false });
    expect(texto).toContain('dados já salvos permanecem');
  });
});
