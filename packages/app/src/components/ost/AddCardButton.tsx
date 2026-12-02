import { Plus } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import type { CardType } from '@ost-builder/shared';

interface AddCardButtonProps {
  type: CardType;
  onClick: () => void;
  size?: 'sm' | 'md';
  /** Adds a nested card of the same type (sub-goal / sub-opportunity). */
  isSub?: boolean;
}

const typeColors: Record<CardType, string> = {
  outcome: 'bg-outcome hover:bg-outcome/90',
  opportunity: 'bg-opportunity hover:bg-opportunity/90',
  solution: 'bg-solution hover:bg-solution/90',
  experiment: 'bg-experiment hover:bg-experiment/90',
};

export function AddCardButton({ type, onClick, size = 'md', isSub = false }: AddCardButtonProps) {
  return (
    <motion.button
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      onClick={onClick}
      title={isSub ? `Add sub-${type}` : `Add ${type}`}
      aria-label={isSub ? `Add sub-${type}` : `Add ${type}`}
      className={cn(
        'flex items-center justify-center rounded-full text-white shadow-lg transition-colors',
        typeColors[type],
        isSub && 'opacity-60 ring-2 ring-offset-1 ring-current',
        size === 'sm' ? 'w-7 h-7' : 'w-9 h-9',
      )}
    >
      <Plus className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
    </motion.button>
  );
}
