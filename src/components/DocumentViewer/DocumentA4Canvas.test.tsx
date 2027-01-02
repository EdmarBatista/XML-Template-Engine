// @vitest-environment jsdom
// O fit-to-width depende de medir o container (clientWidth + paddings) e de
// reagir a ResizeObserver / resize da janela: só o jsdom exercita esse caminho.

import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentA4Canvas } from './DocumentA4Canvas';
import { LARGURA_FOLHA_A4_PX, medirLarguraDisponivelA4 } from './logic/zoomA4';

/** ResizeObserver de mentira: guarda o callback para o teste disparar na mão. */
class ResizeObserverFalso {
  static instancias: ResizeObserverFalso[] = [];
  callback: ResizeObserverCallback;
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
    ResizeObserverFalso.instancias.push(this);
  }

  disparar() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

let espiaoLargura: ReturnType<typeof vi.spyOn> | null = null;

/** Simula a largura do container de rolagem (o que `clientWidth` devolveria). */
function containerComLargura(largura: number) {
  espiaoLargura = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(largura);
  return espiaoLargura;
}

function montar(props: Partial<React.ComponentProps<typeof DocumentA4Canvas>> = {}) {
  const docRef = props.docRef ?? React.createRef<HTMLDivElement>();
  const resultado = render(
    <DocumentA4Canvas modoA4 zoom={100} fontScale={1} docRef={docRef} {...props}>
      <p>Parágrafo do documento</p>
    </DocumentA4Canvas>
  );
  const folha = resultado.container.querySelector<HTMLDivElement>('#documento-visualizado');
  if (!folha) throw new Error('#documento-visualizado não renderizado');
  return { ...resultado, folha, docRef };
}

/** Zoom efetivo aplicado na folha, em % (o CSS `zoom` é `zoomEfetivo / 100`). */
const zoomAplicado = (folha: HTMLElement) => Math.round(parseFloat(folha.style.zoom) * 100 * 100) / 100;

afterEach(() => {
  cleanup();
  espiaoLargura?.mockRestore();
  espiaoLargura = null;
  ResizeObserverFalso.instancias = [];
  vi.unstubAllGlobals();
});

describe('medirLarguraDisponivelA4', () => {
  it('desconta os paddings laterais do container', () => {
    const div = document.createElement('div');
    div.style.paddingLeft = '16px';
    div.style.paddingRight = '16px';
    Object.defineProperty(div, 'clientWidth', { value: 390, configurable: true });
    // O jsdom só resolve estilos computados de nós ligados ao documento.
    document.body.appendChild(div);

    // 390 px de viewport (celular) menos p-4 dos dois lados.
    expect(medirLarguraDisponivelA4(div)).toBe(358);
    div.remove();
  });

  it('devolve 0 sem elemento ou sem medida (jsdom)', () => {
    expect(medirLarguraDisponivelA4(null)).toBe(0);
    expect(medirLarguraDisponivelA4(document.createElement('div'))).toBe(0);
  });
});

describe('DocumentA4Canvas — fit-to-width no modo A4', () => {
  it('sem medida de largura (jsdom) mantém o zoom do usuário', () => {
    const { folha } = montar({ zoom: 100 });

    expect(zoomAplicado(folha)).toBe(100);
  });

  it('reduz o zoom quando o container é estreito (sidebar larga / celular)', () => {
    containerComLargura(400);
    const { folha } = montar({ zoom: 100 });

    expect(zoomAplicado(folha)).toBeCloseTo(50.39, 2);
    // A folha precisa caber na largura útil, sem rolagem horizontal.
    expect((LARGURA_FOLHA_A4_PX * zoomAplicado(folha)) / 100).toBeLessThanOrEqual(400);
  });

  it('reduz mesmo com zoom do usuário alto (120%) quando a área útil encolhe', () => {
    containerComLargura(900 - 64); // md:p-8 = 32 px de cada lado
    const { folha } = montar({ zoom: 120 });

    expect(zoomAplicado(folha)).toBeCloseTo(105.32, 2);
    expect(zoomAplicado(folha)).toBeLessThan(120);
  });

  it('mantém o zoom do usuário quando ele é menor que o fit', () => {
    containerComLargura(1400);
    const { folha } = montar({ zoom: 50 });

    expect(zoomAplicado(folha)).toBe(50);
  });

  it('não amplia além do zoom pedido quando sobra espaço', () => {
    containerComLargura(2000);
    const { folha } = montar({ zoom: 100 });

    expect(zoomAplicado(folha)).toBe(100);
  });

  it('recalcula ao redimensionar a janela (viewport do celular)', () => {
    const espiao = containerComLargura(1400);
    const { folha } = montar({ zoom: 100 });
    expect(zoomAplicado(folha)).toBe(100);

    // 390 px de viewport menos p-4 (16 px de cada lado) = 358 px úteis.
    espiao.mockReturnValue(358);
    fireEvent(window, new Event('resize'));

    expect(zoomAplicado(folha)).toBeCloseTo(45.1, 1);
    expect((LARGURA_FOLHA_A4_PX * zoomAplicado(folha)) / 100).toBeLessThanOrEqual(358);
  });

  it('recalcula quando o ResizeObserver avisa (sidebar arrastada)', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverFalso);
    const espiao = containerComLargura(1400);
    const { folha } = montar({ zoom: 100 });
    expect(zoomAplicado(folha)).toBe(100);

    const observador = ResizeObserverFalso.instancias[0];
    expect(observador).toBeDefined();
    expect(observador.observe).toHaveBeenCalledTimes(1);

    // Usuário arrasta o divisor e alarga a coluna esquerda.
    espiao.mockReturnValue(600);
    act(() => {
      observador.disparar();
    });

    expect(zoomAplicado(folha)).toBeCloseTo(75.59, 2);
    expect((LARGURA_FOLHA_A4_PX * zoomAplicado(folha)) / 100).toBeLessThanOrEqual(600);
  });

  it('medida degenerada (0 px) preserva o último fit em vez de voltar a 100%', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverFalso);
    const espiao = containerComLargura(337);
    const { folha } = montar({ zoom: 100 });
    expect(zoomAplicado(folha)).toBeCloseTo(42.46, 1);

    // Sidebar expandida em viewport estreita: sobra uma faixa sem largura útil.
    espiao.mockReturnValue(0);
    act(() => {
      ResizeObserverFalso.instancias[0].disparar();
    });
    // Mantém o fit anterior: a folha não pisca em 100% (fora da tela).
    expect(zoomAplicado(folha)).toBeCloseTo(42.46, 1);

    // Ao recuperar largura, volta a medir normalmente.
    espiao.mockReturnValue(600);
    act(() => {
      ResizeObserverFalso.instancias[0].disparar();
    });
    expect(zoomAplicado(folha)).toBeCloseTo(75.59, 2);
  });

  it('desconecta o ResizeObserver ao desmontar', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverFalso);
    containerComLargura(1400);
    const { unmount } = montar({ zoom: 100 });

    const observador = ResizeObserverFalso.instancias[0];
    unmount();

    expect(observador.disconnect).toHaveBeenCalledTimes(1);
  });

  it('tolera ausência de ResizeObserver (navegador antigo / jsdom)', () => {
    // jsdom não define ResizeObserver: o componente só usa o listener de resize.
    expect(typeof (globalThis as { ResizeObserver?: unknown }).ResizeObserver).toBe('undefined');
    containerComLargura(400);

    expect(() => montar({ zoom: 100 })).not.toThrow();
  });

  it('mantém o anchor #documento-visualizado, a largura de 210 mm e a centralização', () => {
    containerComLargura(400);
    const docRef = React.createRef<HTMLDivElement>();
    const { folha } = montar({ zoom: 100, docRef });

    // Exportadores (Word/PDF) leem o documento por este id/ref.
    expect(docRef.current).toBe(folha);
    expect(document.getElementById('documento-visualizado')).toBe(folha);
    expect(folha.className).toContain('w-[210mm]');
    expect(folha.className).toContain('mx-auto');
    expect(folha.className).toContain('select-text');
  });

  it('não aplica zoom nem mede o container no modo fluido', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverFalso);
    containerComLargura(400);
    const { folha } = montar({ modoA4: false, zoom: 100, fontScale: 1.2 });

    expect(folha.style.zoom).toBe('');
    expect(folha.style.fontSize).toBe('16.8px');
    expect(ResizeObserverFalso.instancias).toHaveLength(0);
  });
});
