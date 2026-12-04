'use client';

// Interruptor «Pedidos en línea: como tienda aparte / dentro de cada sucursal» de Ventas por sucursal
// (Sistemas, 4-dic-2026). Lo normal es la tienda aparte: una tienda en línea por país con todos los
// pedidos y cada sucursal solo con su caja. «Dentro de cada sucursal» deja el reporte como antes.
// Aplica al instante a la pantalla, al CSV y a los tres Excel.

import { ONLINE_AS_OPTIONS, onlineAsHint, type OnlineAs } from '@/lib/reports/online-store';

interface OnlineAsFilterProps {
  value: OnlineAs;
  onChange: (value: OnlineAs) => void;
  disabled?: boolean;
  /** Clases del contenedor (por defecto va separado de los filtros de arriba con una línea). */
  className?: string;
}

export function OnlineAsFilter({
  value,
  onChange,
  disabled = false,
  className = 'mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4',
}: OnlineAsFilterProps) {
  return (
    <div className={className} role="group" aria-label="Pedidos en línea">
      <span className="mr-1 text-xs font-medium text-gray-500">Pedidos en línea</span>
      {ONLINE_AS_OPTIONS.map((option) => {
        const picked = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={picked}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
              picked
                ? 'border-[#3E667D] bg-[#3E667D] text-white'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            {option.label}
          </button>
        );
      })}
      <span className="text-xs text-gray-400">{onlineAsHint(value)}</span>
    </div>
  );
}

export default OnlineAsFilter;
