import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const buttonVariants = cva('inline-flex items-center justify-center cinema-button rounded-full text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lavender disabled:pointer-events-none disabled:opacity-50 h-10 px-4 py-2', {
  variants: { variant: {
    default: 'button-primary text-white',
    accent: 'button-accent text-orchid-ink',
    outline: 'button-secondary border border-studio-700 text-studio-100',
  } }, defaultVariants: { variant: 'default' },
});

/** Local shadcn-style primitive; forward native accessible button attributes. */
export function Button({className,variant,...props}:React.ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return <button className={twMerge(clsx(buttonVariants({variant}),className))} {...props}/>;
}
