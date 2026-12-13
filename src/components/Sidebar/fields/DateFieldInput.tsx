import React from 'react';
import type { ValorCampo } from '../../../types';
import { FieldMetadata } from '../../../types';

interface DateFieldInputProps {
  campo: FieldMetadata;
  valor: ValorCampo;
  onChange: (id: string, valor: ValorCampo) => void;
  statusValidacao?: { valido: boolean; msg?: string };
}

/**
 * Campo de data com seletor nativo. O valor guardado é **ISO** (`aaaa-mm-dd`) — é o formato
 * que o `<input type="date">` emite e o que a exibição converte para `dd/mm/aaaa`.
 * `min`/`max` declarados no schema limitam o seletor.
 */
export const DateFieldInput: React.FC<DateFieldInputProps> = ({
  campo,
  valor,
  onChange,
  statusValidacao,
}) => {
  const invalido = statusValidacao ? !statusValidacao.valido : false;
  return (
    <div>
      <input
        id={campo.id}
        type="date"
        min={campo.min === undefined ? undefined : String(campo.min)}
        max={campo.max === undefined ? undefined : String(campo.max)}
        value={valor == null ? '' : String(valor)}
        onChange={e => onChange(campo.id, e.target.value)}
        className={`w-full text-xs text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-800 border rounded-md px-2.5 py-1.5 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer ${
          invalido ? 'border-red-400 bg-red-50/30' : 'border-slate-300 dark:border-slate-600'
        }`}
      />
      {invalido && statusValidacao?.msg && (
        <p className="mt-0.5 text-[10px] text-red-600 dark:text-rose-400">{statusValidacao.msg}</p>
      )}
    </div>
  );
};
