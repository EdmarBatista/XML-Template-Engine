import React from 'react';
import { calcularZoomEfetivoA4, medirLarguraDisponivelA4 } from './logic/zoomA4';

interface DocumentA4CanvasProps {
  modoA4: boolean;
  zoom: number;
  fontScale: number;
  docRef: React.RefObject<HTMLDivElement>;
  children: React.ReactNode;
}

/**
 * Container de apresentação da folha física A4 e modo de visualização fluido.
 *
 * No modo A4 o zoom efetivo é o menor entre o zoom escolhido pelo usuário e o
 * zoom que faz a folha de 210 mm caber na largura útil do visualizador
 * (fit-to-width) — a sidebar é redimensionável e a viewport pode ser estreita
 * (celular), casos em que a folha ficaria cortada à direita. A medida é refeita
 * ao redimensionar a janela e ao arrastar a sidebar (ResizeObserver).
 */
export const DocumentA4Canvas: React.FC<DocumentA4CanvasProps> = ({
  modoA4,
  zoom,
  fontScale,
  docRef,
  children,
}) => {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  // `null` = ainda sem medida válida (jsdom, primeira renderização): o zoom do
  // usuário manda. Guardar a última medida válida separa esse caso de uma
  // medida real de 0 px (sidebar ocupando a viewport estreita), que não deve
  // zerar o ajuste já calculado.
  const [larguraDisponivel, setLarguraDisponivel] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (!modoA4) {
      setLarguraDisponivel(null);
      return;
    }

    const el = scrollRef.current;
    if (!el) return;

    const medir = () => {
      const largura = medirLarguraDisponivelA4(el);
      // Medida indisponível (0 px: sidebar expandida em viewport estreita ou
      // layout ainda não calculado) não realimenta o estado: preserva a última
      // medida válida, evitando a folha piscar em 100% até que haja largura.
      if (largura <= 0) return;
      // Só re-renderiza quando a medida muda de verdade: o zoom altera o
      // conteúdo, não a caixa do container, e sem essa guarda o
      // ResizeObserver realimentaria o próprio ciclo.
      setLarguraDisponivel(prev =>
        prev !== null && Math.abs(prev - largura) < 0.5 ? prev : largura
      );
    };

    medir();

    // Sidebar arrastada / coluna redimensionada.
    let observador: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observador = new ResizeObserver(medir);
      observador.observe(el);
    }

    // Janela redimensionada (e caminho de fallback onde não existe ResizeObserver).
    window.addEventListener('resize', medir);

    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, [modoA4]);

  const zoomEfetivo = modoA4 ? calcularZoomEfetivoA4(zoom, larguraDisponivel ?? 0) : zoom;

  return (
    <div
      className={`flex-1 flex flex-col h-full overflow-hidden select-text ${
        modoA4 ? 'bg-slate-200/70 dark:bg-slate-800' : 'bg-white dark:bg-slate-900'
      }`}
    >
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto select-text ${
          modoA4
            ? 'p-4 md:p-8 [scrollbar-gutter:stable]'
            : 'p-[8px] md:p-10 w-full'
        }`}
      >
        <div
          ref={docRef}
          id="documento-visualizado"
          style={
            modoA4
              ? { zoom: zoomEfetivo / 100 }
              : ({
                  fontSize: `${14 * fontScale}px`,
                  '--doc-font-scale': `${fontScale}`,
                } as React.CSSProperties)
          }
          className={`text-slate-900 dark:text-slate-100 font-sans transition-[zoom] duration-150 select-text ${
            modoA4
              ? 'bg-white dark:bg-slate-800 w-[210mm] min-h-[297mm] p-[25mm] shadow-xl border border-slate-200 dark:border-slate-700 rounded-sm mx-auto block'
              : 'w-full max-w-full p-0 bg-transparent dark:bg-transparent border-0 shadow-none rounded-none'
          }`}
        >
          {children}
        </div>

        {/* Espaçador real no fluxo de rolagem: garante espaço visível entre o fim da folha A4 e a borda inferior do navegador */}
        {modoA4 && <div className="h-10 md:h-16 w-full shrink-0" aria-hidden="true" />}
      </div>
    </div>
  );
};
