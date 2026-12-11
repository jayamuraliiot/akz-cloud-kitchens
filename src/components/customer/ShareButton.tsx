import React, { useState } from 'react';
import { Check, Copy, MessageCircle, Share2, X } from 'lucide-react';
import { toast } from 'sonner';

interface ShareButtonProps {
  title: string;
  text: string;
  url?: string;
  label?: string;
  variant?: 'icon' | 'button' | 'subtle';
  className?: string;
}

export const ShareButton: React.FC<ShareButtonProps> = ({
  title,
  text,
  url,
  label = 'Share',
  variant = 'button',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const shareUrl = url || (typeof window !== 'undefined' ? window.location.href : '');
  const fullMessage = `${title}\n${text}\n${shareUrl}`;

  const handlePrimaryClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url: shareUrl });
        return;
      } catch {
        // User cancelled or iframe blocked navigator.share — open clean inline share dialog
      }
    }
    setOpen(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('Link copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Unable to copy link automatically');
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullMessage)}`;

  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={handlePrimaryClick}
          title={label}
          aria-label={label}
          className={`flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#0369A1] shadow-sm transition hover:bg-[#F0F9FF] cursor-pointer ${className}`}
        >
          <Share2 className="h-3.5 w-3.5" />
        </button>
      ) : variant === 'subtle' ? (
        <button
          type="button"
          onClick={handlePrimaryClick}
          className={`inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0369A1] hover:bg-sky-50 transition cursor-pointer ${className}`}
        >
          <Share2 className="h-3.5 w-3.5" />
          <span>{label}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handlePrimaryClick}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0C4A6E] hover:bg-sky-50 transition cursor-pointer ${className}`}
        >
          <Share2 className="h-3.5 w-3.5 text-[#0284C7]" />
          <span>{label}</span>
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-sky-200 bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0C4A6E]">{title}</h3>
                <p className="mt-1 text-xs text-slate-600">{text}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Close share dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/50 px-3 py-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="w-full bg-transparent text-xs text-slate-700 focus:outline-none font-mono"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#0284C7] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0369A1] cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#15803D] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#166534] transition"
              >
                <MessageCircle className="h-4 w-4" />
                Share on WhatsApp
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2.5 text-xs font-semibold text-[#0C4A6E] hover:bg-sky-50 transition cursor-pointer"
              >
                <Copy className="h-4 w-4 text-[#0284C7]" />
                Copy Direct Link
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
