import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useKitchenData } from '../../contexts/KitchenDataContext';
import { Button } from '../ui/primitives';

interface StorefrontHeaderProps {
  onOpenCart: () => void;
}

export const StorefrontHeader: React.FC<StorefrontHeaderProps> = ({ onOpenCart }) => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { profile, openAuthModal, signingIn } = useAuth();
  const { cart } = useKitchenData();

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors pb-0.5 ${
      active
        ? 'text-[#0284C7] border-b-2 border-[#0284C7] font-semibold'
        : 'text-slate-600 hover:text-[#15803D]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-sky-200/80 bg-white/95 backdrop-blur-sm shadow-[0_1px_8px_rgba(2,132,199,0.06)]">
      {/* Signature AKZ Logo Tricolor Ribbon */}
      <div className="h-1 w-full bg-gradient-to-r from-[#0284C7] via-[#15803D] to-[#DB2777]" />
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 h-16">
        {/* Zone 1: Brand Logo & Wordmark */}
        <Link to="/" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <img
            src="/assets/aistudio/AKZ_Cloud_Kitchens_Chef_Logo_67d24027.png"
            alt="AKZ Cloud Kitchens Logo"
            className="h-12 w-auto object-contain"
          />
          <span className="hidden sm:inline font-editorial text-lg font-bold tracking-tight text-[#15803D]">
            {t('brand')}
          </span>
        </Link>

        {/* Zone 2: Customer-only navigation links (Staff consoles moved to bottom footer) */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          <Link to="/" className={navLinkClass(pathname === '/')}>
            {t('nav.menu')}
          </Link>
          <Link to="/orders" className={navLinkClass(pathname === '/orders')}>
            {t('nav.orders')}
          </Link>
          <Link to="/support" className={navLinkClass(pathname === '/support')}>
            {t('orders.needHelp')}
          </Link>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          {cartCount > 0 || profile ? (
            <Button onClick={onOpenCart} variant={cartCount > 0 ? 'amber' : 'primary'} size="md">
              <ShoppingBag className="h-4 w-4" />
              <span>
                {t('nav.cart')} ({cartCount})
              </span>
            </Button>
          ) : (
            <Button onClick={() => openAuthModal('signin')} disabled={signingIn} size="md">
              {signingIn ? t('common.loading') : t('nav.signIn')}
            </Button>
          )}
        </div>
      </div>

      {/* Compact Mobile Navigation Row */}
      <nav
        className="flex md:hidden items-center justify-around gap-3 border-t border-sky-100 bg-white px-3 py-2 overflow-x-auto"
        aria-label="Mobile navigation"
      >
        <Link to="/" className={navLinkClass(pathname === '/')}>
          {t('nav.menu')}
        </Link>
        <Link to="/orders" className={navLinkClass(pathname === '/orders')}>
          {t('nav.orders')}
        </Link>
        <Link to="/support" className={navLinkClass(pathname === '/support')}>
          {t('orders.needHelp')}
        </Link>
      </nav>
    </header>
  );
};
