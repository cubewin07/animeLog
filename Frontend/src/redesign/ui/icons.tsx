/**
 * Line icons. The three kind icons come from the prototype; each kind always
 * shows its icon and its word, never colour alone (DESIGN §2).
 */
import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export const SceneIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <rect x="1.5" y="3.5" width="13" height="9" rx="1" />
    <path d="M5 3.5v9M11 3.5v9" />
  </svg>
);

export const LineIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M2.5 3h11v7.5h-6l-3 2.5v-2.5h-2z" />
  </svg>
);

export const CharacterIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <circle cx="8" cy="5.5" r="2.7" />
    <path d="M2.5 14c.8-3 3-4.2 5.5-4.2s4.7 1.2 5.5 4.2" />
  </svg>
);

export const SearchIcon = (props: IconProps) => (
  <svg {...base} strokeWidth={1.7} {...props}>
    <circle cx="7" cy="7" r="4.6" />
    <path d="M10.5 10.5L14 14" />
  </svg>
);

export const CloseIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

export const ChevronLeftIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M10 3L5 8l5 5" />
  </svg>
);

export const ChevronRightIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M6 3l5 5-5 5" />
  </svg>
);

export const ArrowUpIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M8 13V3M4 7l4-4 4 4" />
  </svg>
);

export const ArrowDownIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M8 3v10M4 9l4 4 4-4" />
  </svg>
);

export const GripIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M6 3.5h.01M10 3.5h.01M6 8h.01M10 8h.01M6 12.5h.01M10 12.5h.01" strokeWidth={2.4} />
  </svg>
);

export const PlusIcon = (props: IconProps) => (
  <svg {...base} {...props}>
    <path d="M8 3v10M3 8h10" />
  </svg>
);
