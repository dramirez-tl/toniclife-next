'use client';

// Selector «Todas / CEDIS / CEDEAS» de los reportes (Sistemas, 29-nov-2026): las sucursales
// propias (CEDIS) depositan día con día y en los CEDEAS el dinero no llega al momento, así que
// cada reporte se puede ver de un solo tipo. Aplica al instante a la pantalla y a lo que se
// descargue desde ella.

import {
  BRANCH_KIND_OPTIONS,
  branchKindHint,
  type BranchKindFilter as BranchKindFilterValue,
} from '@/lib/reports/branch-kind';

interface BranchKindFilterProps {
  value: BranchKindFilterValue;
  onChange: (value: BranchKindFilterValue) => void;
  disabled?: boolean;
  /** Clases del contenedor (por defecto va separado de los filtros de arriba con una línea). */
  className?: string;
}

export function BranchKindFilter({
  value,
  onChange,
  disabled = false,
  className = 'mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4',
}: BranchKindFilterProps) {
  return (
    <div className={className} role="group" aria-label="Tipo de sucursal">
      <span className="mr-1 text-xs font-medium text-gray-500">Tipo de sucursal</span>
      {BRANCH_KIND_OPTIONS.map((option) => {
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
      <span className="text-xs text-gray-400">{branchKindHint(value)}</span>
    </div>
  );
}

export default BranchKindFilter;
