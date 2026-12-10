// Regressão do editor lado a lado: fechar o editor não pode desfazer o que já foi
// salvo. O `backup` é a base do descarte, então ele precisa acompanhar o
// salvamento — antes ficava preso ao XML de quando o editor abriu.

import { describe, expect, it } from 'vitest';
import {
  decidirFechamentoEscolhido,
  decidirFecharLadoALado,
  decidirSalvarLadoALado,
  precisaConfirmarFechamento,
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
    expect(decisao.mensagem).toContain('JSON de dados salvo');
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
