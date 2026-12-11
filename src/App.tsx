/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Toaster } from 'sonner';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/PWAControls';
import { AuthModal } from './components/auth/AuthModal';
import { CartCheckoutDrawer } from './components/customer/CartCheckoutDrawer';
import { SiteFooter } from './components/layout/SiteFooter';
import { StorefrontHeader } from './components/layout/StorefrontHeader';
import { AuthProvider } from './contexts/AuthContext';
import { KitchenDataProvider } from './contexts/KitchenDataContext';
import { AdminConsole } from './pages/AdminConsole';
import { ChefConsole } from './pages/ChefConsole';
import { CustomerOrdersPage } from './pages/CustomerOrdersPage';
import { CustomerStorefront } from './pages/CustomerStorefront';
import { DeliveryPartnerConsole } from './pages/DeliveryPartnerConsole';

export default function App() {
  const [cartOpen, setCartOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  // Tier 2 Google Maps Platform Demo Key Quota Banner Listener
  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <KitchenDataProvider>
            <div className="min-h-screen bg-[#F4FAFF] text-slate-900 flex flex-col">
              {mapsQuotaExceeded && (
                <div
                  role="alert"
                  className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-2 bg-amber-100 border-b border-amber-300 px-4 py-2 text-xs font-medium text-amber-950"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Google Maps demo key quota exceeded. Switch to your own billing-enabled Google Cloud API key to continue using maps and routing.
                  </span>
                  <a
                    href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-semibold hover:text-amber-800"
                  >
                    Resolve quota error
                  </a>
                </div>
              )}

              <StorefrontHeader onOpenCart={() => setCartOpen(true)} />

              <div className="flex-1">
                <Routes>
                  {/* 1. Customer Console */}
                  <Route path="/" element={<CustomerStorefront onOpenCart={() => setCartOpen(true)} />} />
                  <Route
                    path="/orders"
                    element={<CustomerOrdersPage defaultTab="orders" onOpenCart={() => setCartOpen(true)} />}
                  />
                  <Route
                    path="/support"
                    element={<CustomerOrdersPage defaultTab="support" onOpenCart={() => setCartOpen(true)} />}
                  />

                  {/* 2. Chef Console */}
                  <Route path="/chef" element={<ChefConsole />} />

                  {/* 3. Delivery Partner Console */}
                  <Route path="/delivery" element={<DeliveryPartnerConsole />} />

                  {/* 4. Admin Console (formerly Homemaker Console) */}
                  <Route path="/admin" element={<AdminConsole />} />

                  {/* Legacy redirects */}
                  <Route path="/homemaker" element={<Navigate to="/admin" replace />} />
                  <Route path="/portals" element={<Navigate to="/admin" replace />} />
                  <Route path="/manager" element={<Navigate to="/admin" replace />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </div>

              <SiteFooter />
              <CartCheckoutDrawer open={cartOpen} onClose={() => setCartOpen(false)} />
              <AuthModal />
              <OfflineIndicator />
              <Toaster position="bottom-right" richColors />
            </div>
          </KitchenDataProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
