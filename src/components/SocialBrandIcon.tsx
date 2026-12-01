import React, { useId } from 'react';
import type { FooterSocialIconType } from '../types';

interface SocialBrandIconProps {
  icon: FooterSocialIconType;
  size?: number;
  className?: string;
}

export const SocialBrandIcon: React.FC<SocialBrandIconProps> = ({
  icon,
  size = 30,
  className = ''
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  switch (icon) {
    case 'facebook': {
      const fbGradId = `fb-grad-${uid}`;
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={fbGradId} x1="18" y1="2" x2="18" y2="34" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#18ACFE" />
              <stop offset="100%" stopColor="#0163E0" />
            </linearGradient>
          </defs>
          <circle cx="18" cy="18" r="16" fill={`url(#${fbGradId})`} />
          <path
            d="M23.2 22.9L23.9 18.3H19.5V15.3C19.5 14 20.1 12.8 22.1 12.8H24.1V8.9C24.1 8.9 22.3 8.6 20.6 8.6C17 8.6 14.6 10.8 14.6 14.8V18.3H10.6V22.9H14.6V33.6C15.7 33.86 16.83 34 18 34C18.51 34 19.01 33.97 19.5 33.92V22.9H23.2Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    }

    case 'youtube':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <rect x="2" y="6.5" width="32" height="23" rx="6.8" fill="#FF0000" />
          <path d="M14.7 13L24.2 18L14.7 23V13Z" fill="#FFFFFF" />
        </svg>
      );

    case 'instagram': {
      const igRadialId = `ig-radial-${uid}`;
      const igTopId = `ig-top-${uid}`;
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <defs>
            <radialGradient
              id={igRadialId}
              cx="11"
              cy="33"
              r="36"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFDD55" />
              <stop offset="14%" stopColor="#FFDD55" />
              <stop offset="45%" stopColor="#FF543E" />
              <stop offset="82%" stopColor="#C837AB" />
              <stop offset="100%" stopColor="#9C31C6" />
            </radialGradient>
            <linearGradient id={igTopId} x1="4" y1="2" x2="26" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4168C9" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#9332BF" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#9332BF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect x="2.5" y="2.5" width="31" height="31" rx="8.2" fill={`url(#${igRadialId})`} />
          <rect x="2.5" y="2.5" width="31" height="31" rx="8.2" fill={`url(#${igTopId})`} />
          <rect
            x="8"
            y="8"
            width="20"
            height="20"
            rx="5.8"
            stroke="#FFFFFF"
            strokeWidth="2.2"
          />
          <circle cx="18" cy="18" r="4.8" stroke="#FFFFFF" strokeWidth="2.2" />
          <circle cx="23.5" cy="12.5" r="1.35" fill="#FFFFFF" />
        </svg>
      );
    }

    case 'tiktok':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <rect x="2.5" y="2.5" width="31" height="31" rx="8.2" fill="#0F0F12" stroke="#2D2F39" strokeWidth="1" />
          <path
            d="M20.6 9.5C21.2 11.7 22.8 13.3 25 13.7V16.7C23.3 16.6 21.8 16.1 20.6 15.2V21.5C20.6 24.8 17.9 27.3 14.6 27.1C11.8 26.9 9.7 24.5 9.8 21.7C9.9 18.6 12.6 16.3 15.7 16.7V19.7C14.1 19.4 12.7 20.5 12.7 22C12.7 23.3 13.8 24.3 15.1 24.3C16.5 24.3 17.6 23.2 17.6 21.7V9.5H20.6Z"
            fill="#25F4EE"
            transform="translate(-0.7, -0.5)"
          />
          <path
            d="M20.6 9.5C21.2 11.7 22.8 13.3 25 13.7V16.7C23.3 16.6 21.8 16.1 20.6 15.2V21.5C20.6 24.8 17.9 27.3 14.6 27.1C11.8 26.9 9.7 24.5 9.8 21.7C9.9 18.6 12.6 16.3 15.7 16.7V19.7C14.1 19.4 12.7 20.5 12.7 22C12.7 23.3 13.8 24.3 15.1 24.3C16.5 24.3 17.6 23.2 17.6 21.7V9.5H20.6Z"
            fill="#FE2C55"
            transform="translate(0.7, 0.5)"
          />
          <path
            d="M20.6 9.5C21.2 11.7 22.8 13.3 25 13.7V16.7C23.3 16.6 21.8 16.1 20.6 15.2V21.5C20.6 24.8 17.9 27.3 14.6 27.1C11.8 26.9 9.7 24.5 9.8 21.7C9.9 18.6 12.6 16.3 15.7 16.7V19.7C14.1 19.4 12.7 20.5 12.7 22C12.7 23.3 13.8 24.3 15.1 24.3C16.5 24.3 17.6 23.2 17.6 21.7V9.5H20.6Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'linkedin':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <rect x="2.5" y="2.5" width="31" height="31" rx="7" fill="#0A66C2" />
          <path
            d="M12.3 15.1V26.2H8.8V15.1H12.3ZM10.55 9.6C11.75 9.6 12.5 10.4 12.5 11.45C12.5 12.5 11.75 13.3 10.52 13.3C9.35 13.3 8.6 12.5 8.6 11.45C8.6 10.4 9.35 9.6 10.55 9.6ZM18.4 15.1V16.65C19.05 15.65 20.35 14.8 22.15 14.8C25.1 14.8 27 16.65 27 20.1V26.2H23.5V20.55C23.5 18.75 22.7 17.75 21.15 17.75C19.65 17.75 18.75 18.8 18.75 20.55V26.2H15.25V15.1H18.4Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'pinterest':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <circle cx="18" cy="18" r="15.5" fill="#E60023" />
          <path
            d="M18.3 8.2C12.7 8.2 9.8 11.9 9.8 15.6C9.8 17.5 10.8 19.7 12.4 20.4C12.7 20.5 12.9 20.4 13 20.1L13.4 18.6C13.5 18.4 13.4 18.2 13.2 18C12.6 17.3 12.3 16.4 12.3 15.3C12.3 12.5 14.4 10.4 17.9 10.4C20.9 10.4 22.9 12.2 22.9 14.9C22.9 18.1 21.3 20.6 19.1 20.6C17.9 20.6 17 19.6 17.3 18.4C17.6 17 18.3 15.5 18.3 14.5C18.3 13.6 17.8 12.9 16.9 12.9C15.8 12.9 14.9 14 14.9 15.4C14.9 16.3 15.2 17 15.2 17L13.9 22.5C13.6 23.7 13.7 25.4 13.9 26.2C14 26.4 14.2 26.5 14.3 26.3C14.6 25.9 15.6 24.4 16 23L16.7 20.3C17.2 21.2 18.4 21.9 19.7 21.9C23.6 21.9 26.3 18.4 26.3 14.4C26.2 10.8 23.1 8.2 18.3 8.2Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'x':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <rect x="2.5" y="2.5" width="31" height="31" rx="8.2" fill="#0F1419" stroke="#334155" strokeWidth="1" />
          <path
            d="M22.7 10H25.5L19.4 16.95L26.6 26.5H20.95L16.55 20.75L11.5 26.5H8.7L15.2 19.05L8.35 10H14.15L18.1 15.25L22.7 10ZM21.7 24.8H23.25L13.3 11.6H11.65L21.7 24.8Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'whatsapp':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <circle cx="18" cy="18" r="15.5" fill="#25D366" />
          <path
            d="M24.8 11.1C23 9.3 20.6 8.3 18 8.3C12.7 8.3 8.4 12.6 8.4 17.9C8.4 19.6 8.8 21.3 9.7 22.8L8.3 27.8L13.5 26.4C14.9 27.2 16.4 27.6 18 27.6C23.3 27.6 27.6 23.3 27.6 18C27.6 15.4 26.6 13 24.8 11.1ZM18 25.9C16.6 25.9 15.2 25.5 14 24.8L13.7 24.6L10.6 25.4L11.4 22.4L11.2 22.1C10.4 20.8 10 19.4 10 17.9C10 13.5 13.6 9.9 18 9.9C20.1 9.9 22.1 10.7 23.6 12.2C25.1 13.7 26 15.7 26 17.9C26 22.3 22.4 25.9 18 25.9ZM22.4 19.9C22.2 19.8 21 19.2 20.8 19.1C20.6 19 20.4 19 20.3 19.2C20.1 19.5 19.7 20 19.6 20.2C19.5 20.3 19.3 20.4 19.1 20.2C18.2 19.8 17.5 19.3 16.8 18.6C16.2 18 15.7 17.3 15.4 16.6C15.3 16.4 15.4 16.2 15.6 16.1C15.7 15.9 15.9 15.7 16 15.6C16.1 15.5 16.2 15.3 16.2 15.2C16.3 15 16.2 14.9 16.2 14.7C16.1 14.6 15.7 13.4 15.5 12.9C15.3 12.5 15.1 12.5 14.9 12.5H14.5C14.3 12.5 14 12.6 13.8 12.8C13.6 13.1 12.9 13.7 12.9 15C12.9 16.3 13.8 17.5 13.9 17.7C14.1 17.9 15.7 20.5 18.3 21.6C20.2 22.4 20.8 22.4 21.5 22.3C22.1 22.2 23 21.7 23.2 21.1C23.4 20.5 23.4 20 23.3 19.9C23.2 19.8 22.7 20 22.4 19.9Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'telegram':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <circle cx="18" cy="18" r="15.5" fill="#26A5E4" />
          <path
            d="M25.4 11.4L22.8 24.4C22.6 25.3 22.1 25.5 21.3 25.1L17.1 22L15.1 23.9C14.9 24.1 14.7 24.3 14.2 24.3L14.5 20L22.3 13C22.6 12.7 22.2 12.5 21.8 12.8L12.1 18.9L7.9 17.6C7 17.3 7 16.7 8.1 16.2L24.3 10C25.1 9.7 25.7 10.2 25.4 11.4Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'globe':
    default:
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          aria-hidden="true"
        >
          <circle cx="18" cy="18" r="15.5" fill="#3B82F6" />
          <circle cx="18" cy="18" r="8.5" stroke="#FFFFFF" strokeWidth="1.8" />
          <ellipse cx="18" cy="18" rx="4" ry="8.5" stroke="#FFFFFF" strokeWidth="1.8" />
          <line x1="9.8" y1="18" x2="26.2" y2="18" stroke="#FFFFFF" strokeWidth="1.8" />
        </svg>
      );
  }
};
