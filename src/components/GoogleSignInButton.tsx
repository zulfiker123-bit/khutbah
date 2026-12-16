import React from 'react';
import { Loader2 } from 'lucide-react';

interface GoogleSignInButtonProps {
  onClick: () => void;
  label?: string;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  onClick,
  label = 'Google দিয়ে সাইন-ইন',
  loading = false,
  disabled = false,
  className = '',
  size = 'md',
}) => {
  const sizeClasses =
    size === 'sm' ? 'min-h-[40px] px-3.5 text-xs gap-2' : 'min-h-[44px] px-4 text-sm gap-2.5';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center rounded-xl bg-white hover:bg-stone-50 active:bg-stone-100 dark:bg-[#131314] dark:hover:bg-[#1E1F20] text-[#1F1F1F] dark:text-[#E3E3E3] border border-[#747775] dark:border-[#8E918F] font-medium shadow-2xs transition-colors whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${sizeClasses} ${className}`}
    >
      {loading ? (
        <Loader2 className="w-[18px] h-[18px] animate-spin shrink-0 text-[#4285F4]" />
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 48 48"
          className="w-[18px] h-[18px] shrink-0 block"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      )}
      <span>{label}</span>
    </button>
  );
};
