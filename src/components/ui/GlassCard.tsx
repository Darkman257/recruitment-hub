import { motion, type HTMLMotionProps } from 'framer-motion';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface GlassCardProps extends HTMLMotionProps<'div'> {
  className?: string;
  animate?: boolean;
}

export function GlassCard({ children, className, animate = true, ...props }: GlassCardProps) {
  return (
    <motion.div
      {...(animate ? {
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.3, ease: 'easeOut' }
      } : {})}
      className={cn(
        "glass-card rounded-2xl p-6 border border-white/5 shadow-lg shadow-black/10",
        className
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}
