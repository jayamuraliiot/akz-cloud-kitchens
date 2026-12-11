import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
import { Button, Modal } from './ui/primitives';

export const PWAInstallButton: React.FC = () => {
  const { t } = useTranslation();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button variant="outline" size="sm" onClick={install}>
        <Download className="h-3.5 w-3.5" />
        {t('common.installApp')}
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button variant="outline" size="sm" onClick={() => setShowIOSGuide(true)}>
          <Download className="h-3.5 w-3.5" />
          {t('common.installApp')}
        </Button>
        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install AKZ Cloud Kitchens on iOS"
        >
          <ol className="space-y-2 text-sm text-stone-700 list-decimal pl-5">
            <li>Tap the Share icon in the Safari browser toolbar.</li>
            <li>Scroll down and tap Add to Home Screen.</li>
            <li>Tap Add to launch AKZ Cloud Kitchens as a full-screen app.</li>
          </ol>
          <div className="mt-5 flex justify-end">
            <Button onClick={() => setShowIOSGuide(false)}>Done</Button>
          </div>
        </Modal>
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#DB2777] px-3.5 py-2 text-xs font-medium text-white shadow-lg">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>{t('common.offline')}</span>
    </div>
  );
};
