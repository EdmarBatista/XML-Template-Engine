import React from 'react';
import type { ValorCampo } from '../../../types';
import { FieldMetadata } from '../../../types';
import { formatarHora } from '../../../utils/formatacao';

interface HoraFieldInputProps {
  campo: FieldMetadata;
  valor: ValorCampo;
  onChange: (id: string, valor: ValorCampo) => void;
  statusValidacao?: { valido: boolean; msg?: string };
}

/**
 * Campo de horário com seletor nativo (`<number tipo="hora">` ou `<input tipo="hora">`).
 *
 * Formato único: `HH:MM` (24h, zero à esquerda). Com `step="1"` o seletor também aceita
 * segundos (`HH:MM:SS`); qualquer outra forma é rejeitada pela validação.
 */
export const HoraFieldInput: React.FC<HoraFieldInputProps> = ({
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
        type="time"
        step="1"
        value={formatarHora(valor)}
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
