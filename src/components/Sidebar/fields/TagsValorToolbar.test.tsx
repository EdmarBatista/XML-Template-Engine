// @vitest-environment jsdom
// A barra de tags precisa inserir no cursor/seleção e devolver o foco ao campo — é o
// caminho que evita o usuário ter de decorar a sintaxe do markup do valor.

import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TagsValorToolbar } from './TagsValorToolbar';

afterEach(() => {
  document.body.innerHTML = '';
});

function CampoComToolbar({ inicial = 'texto' }: { inicial?: string }) {
  const [valor, setValor] = React.useState(inicial);
  const ref = React.useRef<HTMLTextAreaElement>(null);

  return (
    <div>
      <TagsValorToolbar obterAlvo={() => ref.current} valor={valor} onChange={setValor} />
      <textarea
        ref={ref}
        value={valor}
        onChange={e => setValor(e.target.value)}
        aria-label="campo"
      />
    </div>
  );
}

/** Campo de uma linha: o snippet da lista precisa entrar sem quebras de linha. */
function CampoCurtoComToolbar() {
  const [valor, setValor] = React.useState('');
  const ref = React.useRef<HTMLInputElement>(null);

  return (
    <div>
      <TagsValorToolbar obterAlvo={() => ref.current} valor={valor} onChange={setValor} />
      <input
        ref={ref}
        value={valor}
        onChange={e => setValor(e.target.value)}
        aria-label="campo-curto"
      />
    </div>
  );
}

function abrirBarra(): void {
  fireEvent.click(document.querySelector('button[title*="barra de inserção"]') as HTMLElement);
}

describe('TagsValorToolbar', () => {
  it('fica recolhida até o usuário pedir', () => {
    render(<CampoComToolbar />);
    expect(document.querySelector('button[title="Negrito <b>"]')).toBeNull();
    abrirBarra();
    expect(document.querySelector('button[title="Negrito <b>"]')).not.toBeNull();
  });

  it('envolve a seleção com a tag', () => {
    render(<CampoComToolbar inicial="abc" />);
    abrirBarra();

    const campo = document.querySelector('textarea') as HTMLTextAreaElement;
    campo.setSelectionRange(1, 3); // "bc"

    fireEvent.click(document.querySelector('button[title="Negrito <b>"]') as HTMLElement);
    expect(campo.value).toBe('a<b>bc</b>');
  });

  it('insere o bloco de seção sem seleção, com o cursor dentro do parágrafo', () => {
    render(<CampoComToolbar inicial="" />);
    abrirBarra();

    const campo = document.querySelector('textarea') as HTMLTextAreaElement;
    campo.setSelectionRange(0, 0);

    fireEvent.click(
      document.querySelector('button[title*="alfabético"]') as HTMLElement
    );
    expect(campo.value).toBe('<secao tipo="alpha"></secao>');
  });

  it('usa insertText para manter o Ctrl+Z nativo', () => {
    const exec = vi.fn(() => true);
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;

    render(<CampoComToolbar inicial="abc" />);
    abrirBarra();

    const campo = document.querySelector('textarea') as HTMLTextAreaElement;
    campo.focus();
    campo.setSelectionRange(1, 3); // "bc"

    fireEvent.click(document.querySelector('button[title="Negrito <b>"]') as HTMLElement);

    // Inserção via comando do navegador: entra no histórico de desfazer do campo.
    expect(exec).toHaveBeenCalledWith('insertText', false, '<b>bc</b>');

    delete (document as unknown as { execCommand?: unknown }).execCommand;
  });

  it('insere a tag de cor com o valor do seletor', () => {
    render(<CampoComToolbar inicial="alerta" />);
    abrirBarra();

    const campo = document.querySelector('textarea') as HTMLTextAreaElement;
    campo.setSelectionRange(0, 6); // "alerta" inteiro

    const cor = document.querySelector('input[type="color"]') as HTMLInputElement;
    fireEvent.change(cor, { target: { value: '#00ff00' } });

    expect(campo.value).toBe('<cor cor="#00ff00">alerta</cor>');
  });

  it('insere a lista alfabética já com um <item> vazio no textarea', () => {
    render(<CampoComToolbar inicial="" />);
    abrirBarra();

    const campo = document.querySelector('textarea') as HTMLTextAreaElement;
    campo.setSelectionRange(0, 0);

    fireEvent.click(document.querySelector('button[title*="alfabética"]') as HTMLElement);
    expect(campo.value).toBe('<lista tipo="letra">\n<item></item>\n</lista>');
  });

  it('em campo de uma linha o snippet da lista entra sem quebra de linha', () => {
    render(<CampoCurtoComToolbar />);
    abrirBarra();

    const campo = document.querySelector('input[aria-label="campo-curto"]') as HTMLInputElement;
    campo.setSelectionRange(0, 0);

    fireEvent.click(document.querySelector('button[title*="alfabética"]') as HTMLElement);
    expect(campo.value).toBe('<lista tipo="letra"><item></item></lista>');
  });
});
