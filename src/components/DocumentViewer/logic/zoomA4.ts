/**
 * ============================================================================
 * zoomA4 (logic)
 * ============================================================================
 *
 * Cálculo do zoom efetivo da folha A4 na prévia do documento.
 *
 * A folha A4 tem largura fixa de 210 mm (~793,7 px CSS a 96 dpi). Quando a
 * coluna esquerda (sidebar) é alargada, ou quando a viewport é estreita
 * (celular), 210 mm × zoom fica mais largo que a área útil do visualizador e o
 * texto é cortado à direita — o container externo tem `overflow-hidden`.
 *
 * Regra do ajuste automático (fit-to-width): o zoom efetivo é o MENOR entre o
 * zoom pedido pelo usuário e o zoom que faz a folha caber na largura útil
 * (largura do container menos os paddings laterais). Nunca amplia além do
 * zoom pedido: se sobrar espaço, o usuário manda.
 */

/** Largura da folha A4 em milímetros (retrato, o mesmo `w-[210mm]` da folha). */
export const LARGURA_FOLHA_A4_MM = 210;

/** Milímetros -> pixels CSS (96 dpi dividido por 25,4 mm/polegada). */
export const PX_POR_MM = 96 / 25.4;

/** Largura natural da folha A4 em pixels CSS: base do cálculo de fit-to-width. */
export const LARGURA_FOLHA_A4_PX = LARGURA_FOLHA_A4_MM * PX_POR_MM;

/** Zoom (em %) usado quando o valor do usuário chega inválido. */
export const ZOOM_A4_PADRAO = 100;

/**
 * Calcula o zoom efetivo (em %) da folha A4.
 *
 * @param zoomUsuario Zoom escolhido pelo usuário, em % (ex.: 120).
 * @param larguraDisponivel Largura útil do visualizador em px (já sem paddings).
 *   `0`, negativo ou não finito significa "medida indisponível" (jsdom, layout
 *   ainda não calculado, primeira renderização): mantém o zoom do usuário.
 * @param larguraFolhaPx Largura natural da folha em px (padrão: 210 mm a 96 dpi).
 * @returns Zoom efetivo em %, sempre `<= zoomUsuario`.
 */
export function calcularZoomEfetivoA4(
  zoomUsuario: number,
  larguraDisponivel: number,
  larguraFolhaPx: number = LARGURA_FOLHA_A4_PX
): number {
  const zoom = Number.isFinite(zoomUsuario) && zoomUsuario > 0 ? zoomUsuario : ZOOM_A4_PADRAO;

  // Sem medida confiável não há o que ajustar: mantém o zoom pedido.
  if (!Number.isFinite(larguraDisponivel) || larguraDisponivel <= 0) return zoom;
  if (!Number.isFinite(larguraFolhaPx) || larguraFolhaPx <= 0) return zoom;

  const zoomDeAjuste = (larguraDisponivel / larguraFolhaPx) * 100;
  const efetivo = Math.min(zoom, zoomDeAjuste);

  // Trunca (não arredonda) em 2 casas: arredondar para cima devolveria um zoom
  // que excede a largura útil por fração de pixel e o container ganharia
  // rolagem horizontal. O epsilon evita perder 0,01 em valores exatos
  // (ex.: 45,0 virando 44,99 por erro de ponto flutuante).
  return Math.floor(efetivo * 100 + 1e-9) / 100;
}

/**
 * Mede a largura útil (em px) do container de rolagem da prévia: `clientWidth`
 * (que já desconta a barra de rolagem vertical) menos os paddings laterais
 * aplicados pelo Tailwind (`p-4 md:p-8`).
 *
 * Devolve `0` quando a medida não está disponível — é o que o jsdom responde,
 * e `calcularZoomEfetivoA4` trata `0` como "sem restrição".
 */
export function medirLarguraDisponivelA4(el: HTMLElement | null | undefined): number {
  if (!el) return 0;

  const larguraTotal = el.clientWidth;
  if (!Number.isFinite(larguraTotal) || larguraTotal <= 0) return 0;

  let paddingLateral = 0;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const estilo = window.getComputedStyle(el);
    paddingLateral = (parseFloat(estilo.paddingLeft) || 0) + (parseFloat(estilo.paddingRight) || 0);
  }

  return Math.max(0, larguraTotal - paddingLateral);
}
