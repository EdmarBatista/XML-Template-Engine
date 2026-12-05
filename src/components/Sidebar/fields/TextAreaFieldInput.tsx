import React from 'react';
import type { ValorCampo } from '../../../types';
import { FieldMetadata } from '../../../types';
import { TagsValorToolbar } from './TagsValorToolbar';

interface TextAreaFieldInputProps {
  campo: FieldMetadata;
  valor: ValorCampo;
  onChange: (id: string, valor: ValorCampo) => void;
}

export const TextAreaFieldInput: React.FC<TextAreaFieldInputProps> = ({
  campo,
  valor,
  onChange,
}) => {
  const alvoRef = React.useRef<HTMLTextAreaElement>(null);
  const textoValor = valor == null ? '' : String(valor);

  return (
    <div>
      <TagsValorToolbar
        obterAlvo={() => alvoRef.current}
        valor={textoValor}
        onChange={novo => onChange(campo.id, novo)}
      />
      <textarea
        ref={alvoRef}
        id={campo.id}
        rows={campo.rows ? Number(campo.rows) : 3}
        value={textoValor}
        placeholder={campo.placeholder || ''}
        onChange={e => onChange(campo.id, e.target.value)}
        className="w-full text-xs text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md px-2.5 py-1.5 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all resize-y"
      />
    </div>
  );
};
