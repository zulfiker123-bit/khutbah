import React, { useState } from 'react';
import {
  BookOpen,
  Clock,
  Compass,
  FolderHeart,
  Landmark,
  Moon,
  PenLine,
  Pin,
  ScrollText,
} from 'lucide-react';

export type Icon3DName =
  | 'index'
  | 'prayer'
  | 'pin'
  | 'saved'
  | 'write'
  | 'guide'
  | 'janazah'
  | 'eidFitr'
  | 'eidAdha';

export const ICON_3D_PATHS: Record<Icon3DName, string> = {
  index: '/src/assets/images/icon_3d_index_1797382010301.jpg',
  prayer: '/src/assets/images/icon_3d_prayer_1797382010150.jpg',
  pin: '/src/assets/images/icon_3d_pin_1797382012064.jpg',
  saved: '/src/assets/images/icon_3d_saved_1797382012217.jpg',
  write: '/src/assets/images/icon_3d_write_1797382012925.jpg',
  guide: '/src/assets/images/icon_3d_guide_1797382012693.jpg',
  janazah: '/src/assets/images/icon_3d_janazah_1797382107496.jpg',
  eidFitr: '/src/assets/images/icon_3d_eid_fitr_1797382108740.jpg',
  eidAdha: '/src/assets/images/icon_3d_eid_adha_1797382108610.jpg',
};

const ICON_3D_LABELS: Record<Icon3DName, string> = {
  index: 'পিডিএফ বই',
  prayer: 'নামাজের সময়সূচি',
  pin: 'পিন করা খুতবা',
  saved: 'আমার লেখা',
  write: 'নতুন খুতবা লিখুন',
  guide: 'ভূমিকা',
  janazah: 'জানাযার খুতবা',
  eidFitr: 'ঈদুল ফিতরের খুতবা',
  eidAdha: 'ঈদুল আযহার খুতবা',
};

const FALLBACK_ICONS: Record<Icon3DName, React.FC<{ className?: string }>> = {
  index: BookOpen,
  prayer: Clock,
  pin: Pin,
  saved: FolderHeart,
  write: PenLine,
  guide: Compass,
  janazah: ScrollText,
  eidFitr: Moon,
  eidAdha: Landmark,
};

export function getSectionIconKey(sectionId: string): Icon3DName {
  switch (sectionId) {
    case 'ভূমিকা':
      return 'guide';
    case 'জুমুআর খুতবা':
      return 'index';
    case 'জানাযার খুতবা':
      return 'janazah';
    case 'ঈদুল ফিতরের খুতবা':
      return 'eidFitr';
    case 'ঈদুল আযহার খুতবা':
      return 'eidAdha';
    case 'খুতবা ও মাতৃভাষা':
      return 'saved';
    case 'খুতবাতুল হাজাত':
      return 'index';
    case 'বিবাহের খুতবা':
      return 'saved';
    case 'জুমুআর সানী খুতবা':
      return 'index';
    case 'অন্যান্য':
    default:
      return 'write';
  }
}

type IconSize = 'xs' | 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<IconSize, { box: string; fallback: string }> = {
  xs: { box: 'w-7 h-7 rounded-lg', fallback: 'w-3.5 h-3.5' },
  sm: { box: 'w-9 h-9 rounded-xl', fallback: 'w-4 h-4' },
  md: { box: 'w-11 h-11 rounded-xl', fallback: 'w-5 h-5' },
  lg: { box: 'w-12 h-12 sm:w-13 sm:h-13 rounded-2xl', fallback: 'w-6 h-6' },
};

interface Icon3DProps {
  name: Icon3DName;
  size?: IconSize;
  decorative?: boolean;
  priority?: boolean;
  className?: string;
}

export const Icon3D: React.FC<Icon3DProps> = ({
  name,
  size = 'md',
  decorative = false,
  priority = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const { box, fallback } = SIZE_CLASSES[size];
  const FallbackIcon = FALLBACK_ICONS[name];

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 bg-white overflow-hidden ring-1 ring-black/8 dark:ring-white/15 shadow-[0_2px_6px_rgba(0,0,0,0.08)] ${box} ${className}`}
    >
      {failed ? (
        <FallbackIcon className={`${fallback} text-emerald-800`} />
      ) : (
        <img
          src={ICON_3D_PATHS[name]}
          alt={decorative ? '' : ICON_3D_LABELS[name]}
          aria-hidden={decorative ? true : undefined}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover select-none pointer-events-none"
        />
      )}
    </span>
  );
};
