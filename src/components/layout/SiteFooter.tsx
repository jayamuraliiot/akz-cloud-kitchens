import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Award, Bike, ChefHat, Phone, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useKitchenData } from '../../contexts/KitchenDataContext';
import { ShareButton } from '../customer/ShareButton';

export const SiteFooter: React.FC = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { kitchen, settings } = useKitchenData();

  const consoleLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
      active
        ? 'border-[#0284C7] bg-[#0284C7] text-white'
        : 'border-sky-200 bg-[#F4FAFF] text-[#0C4A6E] hover:bg-sky-100'
    }`;

  return (
    <footer className="border-t border-sky-200 bg-white mt-auto">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10 grid gap-8 md:grid-cols-3 text-xs text-slate-600">
        {/* Column 1: Brand & Contact */}
        <div className="space-y-2">
          <img
            src="/assets/aistudio/AKZ_Cloud_Kitchens_Chef_Logo_67d24027.png"
            alt="AKZ Cloud Kitchens Logo"
            className="h-16 w-auto object-contain"
          />
          <p className="font-editorial text-base font-semibold text-[#15803D]">{t('brand')}</p>
          <p>{kitchen.address}</p>
          <p className="flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-[#0284C7]" />
            <a
              href={`tel:${(kitchen.phone || '+919884527447').replace(/\s+/g, '')}`}
              className="font-semibold text-slate-800 hover:underline"
            >
              {kitchen.phone || '+91 98845 27447'}
            </a>
          </p>
        </div>

        {/* Column 2: Operations Consoles Panel (Chef, Delivery, Admin — Footer Only) */}
        <div className="space-y-3">
          <p className="font-semibold text-[#0284C7]">AKZ Operations Consoles</p>
          <div className="flex flex-wrap gap-2">
            <Link to="/chef" className={consoleLinkClass(pathname === '/chef')}>
              <ChefHat className="h-3.5 w-3.5" />
              {t('nav.chef')}
            </Link>
            <Link to="/delivery" className={consoleLinkClass(pathname === '/delivery')}>
              <Bike className="h-3.5 w-3.5" />
              {t('nav.delivery')}
            </Link>
            <Link to="/admin" className={consoleLinkClass(pathname === '/admin')}>
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('nav.admin')}
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-slate-500">
            <Link to="/" className="hover:text-[#15803D] hover:underline">
              Customer Menu
            </Link>
            <Link to="/orders" className="hover:text-[#15803D] hover:underline">
              Live Order Tracking
            </Link>
            <Link to="/support" className="hover:text-[#15803D] hover:underline">
              Support
            </Link>
          </div>
          <div className="pt-1">
            <ShareButton
              label="Share AKZ Cloud Kitchens"
              title="AKZ Cloud Kitchens — Kilpauk, Chennai"
              text="Discover authentic Tamil homestyle dishes from verified chefs within 12 km!"
            />
          </div>
        </div>

        {/* Column 3: Compliance */}
        <div className="space-y-1.5 md:text-right">
          <p className="font-semibold text-slate-900 inline-flex items-center gap-1 md:justify-end">
            <Award className="h-3.5 w-3.5 text-[#15803D]" />
            Registered Compliance
          </p>
          <p className="font-mono text-slate-800">
            FSSAI Lic. No.: {settings.fssaiNumber || '12424002001847'}
          </p>
          <p className="font-mono text-slate-800">
            GSTIN: {settings.gstin || '33AAICA9821K1Z5'} ({settings.gstPercent}% GST)
          </p>
          <p>Chennai, Tamil Nadu, India · Currency: INR (₹)</p>
          <p>© {new Date().getFullYear()} AKZ Cloud Kitchens</p>
        </div>
      </div>
    </footer>
  );
};
