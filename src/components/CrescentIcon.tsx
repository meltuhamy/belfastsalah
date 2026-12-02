import React from "react";

/**
 * The crescent that marks a Hijri date (MEL-391): a waxing moon cut from a
 * disc, filled in the text's own colour so it sits on any theme, the drawn
 * sky's included.
 */
const CrescentIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 14,
  className,
}) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <path d="M14.5 2.5a9.5 9.5 0 1 0 7 15.9A8 8 0 0 1 14.5 2.5z" />
  </svg>
);

export default CrescentIcon;
