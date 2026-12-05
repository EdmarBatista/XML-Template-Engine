import React from 'react';
import type { ValorCampo } from '../../../types';
import { FieldMetadata } from '../../../types';
import { TagsValorToolbar } from './TagsValorToolbar';

interface TextFieldInputProps {
  campo: FieldMetadata;
  valor: ValorCampo;
  onChange: (id: string, valor: ValorCampo) => void;
  statusValidacao: { valido: boolean; msg?: string };
}

export const TextFieldInput: React.FC<TextFieldInputProps> = ({
  campo,
  valor,
  onChange,
  statusValidacao,
}) => {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const obterAlvo = () => inputRef.current ?? textareaRef.current;
  const textoValor = valor == null ? '' : String(valor);
  const isListaCsv = campo.tipoInput === 'lista_csv';
  const baseClassName = `w-full text-xs text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border rounded-md px-2.5 py-1.5 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all ${
    !statusValidacao.valido ? 'border-red-400 bg-red-50/30' : 'border-slate-300 dark:border-slate-600'
  }`;

  if (isListaCsv) {
    return (
      <div>
        <TagsValorToolbar
          obterAlvo={obterAlvo}
          valor={textoValor}
          onChange={novo => onChange(campo.id, novo)}
        />
        <textarea
          ref={textareaRef}
          id={campo.id}
          value={textoValor}
          placeholder={campo.placeholder || ''}
          onChange={e => onChange(campo.id, e.target.value)}
          rows={3}
          className={`${baseClassName} resize-y min-h-[60px]`}
        />
      </div>
    );
  }

  return (
    <div>
      <TagsValorToolbar
        obterAlvo={obterAlvo}
        valor={textoValor}
        onChange={novo => onChange(campo.id, novo)}
      />
      <input
        ref={inputRef}
        id={campo.id}
        type={campo.tipoInput === 'email' ? 'email' : 'text'}
        value={textoValor}
        placeholder={campo.placeholder || ''}
        onChange={e => onChange(campo.id, e.target.value)}
        className={baseClassName}
      />
    </div>
  );
};
