import type { IntermediateModel, XmlPart } from '../types';
import { criarModeloIntermediario, parseXmlDocument } from './xmlParser';

export type ModoLadoALado = 'xml' | 'json-dados';

/**
 * Decide qual modelo alimenta a pré-visualização durante a edição lado a lado.
 *
 * Em modo `json-dados` o código XML do painel lateral nem foi preenchido — usar
 * `sideBySideXmlCode` ali interpretava uma string vazia. `parseXmlDocument('')` não
 * falha: devolve `<documento></documento>`, o que zerava o formulário e a barra
 * lateral passava a exibir "Nenhum campo configurado". O XML só vale no modo `xml`.
 */
export function calcularPreviewModelo(opcoes: {
  isSideBySideEditing: boolean;
  modo: ModoLadoALado;
  sideBySideXmlCode: string;
  modelo: IntermediateModel | null;
  xmlName: string;
  xmlParts?: XmlPart[] | null;
}): IntermediateModel | null {
  const { isSideBySideEditing, modo, sideBySideXmlCode, modelo, xmlName, xmlParts } = opcoes;

  if (!isSideBySideEditing || !modelo) return modelo;
  if (modo !== 'xml') return modelo;
  if (!sideBySideXmlCode.trim()) return modelo;

  try {
    const doc = parseXmlDocument(sideBySideXmlCode);
    return criarModeloIntermediario(doc, xmlName, xmlParts || undefined);
  } catch {
    // XML inválido durante a digitação: mantém a última pré-visualização válida.
    return modelo;
  }
}
