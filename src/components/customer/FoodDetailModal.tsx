import React, { useState } from 'react';
import { ChefHat, Clock, Heart, Minus, Plus, Star, UtensilsCrossed } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { useKitchenData } from '../../contexts/KitchenDataContext';
import { formatINR, type FoodAddon, type FoodItem, type FoodVariant } from '../../types/akz';
import { Button, Modal } from '../ui/primitives';
import { ShareButton } from './ShareButton';

interface FoodDetailModalProps {
  item: FoodItem | null;
  onClose: () => void;
}

export const FoodDetailModal: React.FC<FoodDetailModalProps> = ({ item, onClose }) => {
  const { t } = useTranslation();
  const { activeLanguage, profile, toggleWishlist } = useAuth();
  const { addToCart, reviews } = useKitchenData();

  const [selectedVariant, setSelectedVariant] = useState<FoodVariant | undefined>(
    item?.variants?.[0]
  );
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);

  React.useEffect(() => {
    setSelectedVariant(item?.variants?.[0]);
    setSelectedAddonIds([]);
    setQuantity(1);
  }, [item]);

  if (!item) return null;

  const isWishlisted = profile?.wishlist?.includes(item.id) || false;
  const selectedAddons: FoodAddon[] = (item.addons || []).filter((a) =>
    selectedAddonIds.includes(a.id)
  );
  const unitPrice =
    item.price +
    (selectedVariant?.priceDelta || 0) +
    selectedAddons.reduce((s, a) => s + a.price, 0);

  const itemReviews = reviews.filter((r) => r.itemId === item.id).slice(0, 6);
  const dishShareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?dish=${encodeURIComponent(item.id)}` : '';

  const handleToggleAddon = (id: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAdd = () => {
    const addonKey = [...selectedAddonIds].sort().join(',');
    const cartKey = `${item.id}:${selectedVariant?.id || 'base'}:${addonKey}`;
    addToCart({
      cartKey,
      foodItemId: item.id,
      nameEn: item.nameEn,
      nameTa: item.nameTa,
      unitPrice,
      quantity,
      variant: selectedVariant,
      addons: selectedAddons,
      imageUrl: item.imageUrl,
      isVeg: item.isVeg,
      prepTimeMins: item.prepTimeMins,
      recipeIngredients: item.recipeIngredients,
    });
    onClose();
  };

  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      title={activeLanguage === 'ta' ? item.nameTa : item.nameEn}
      subtitle={activeLanguage === 'ta' ? item.nameEn : item.nameTa}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-sky-50 border border-sky-200">
          {item.imageUrl ? (
            <img
              src={item.imageUrl}
              alt={item.nameEn}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-sky-50 to-sky-100 p-6 text-center">
              <UtensilsCrossed className="h-10 w-10 text-[#0284C7] mb-2" />
              <p className="font-editorial text-lg font-semibold text-slate-800">{item.nameTa}</p>
              <p className="text-xs text-slate-600">{item.nameEn}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-100 pb-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className={item.isVeg ? 'font-semibold text-[#15803D]' : 'font-semibold text-[#DB2777]'}>
              {item.isVeg ? 'Pure Veg' : 'Non-Veg'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{item.spiceLevel} Spice</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{item.prepTimeMins} {t('menu.prepTime')}</span>
            {item.portionLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{item.portionLabel}</span>
              </>
            )}
            {item.ratingAvg && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-800">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  {item.ratingAvg.toFixed(1)} ({item.ratingCount || 0})
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <ShareButton
              variant="subtle"
              label="Share Dish"
              title={`${item.nameEn} — AKZ Cloud Kitchens`}
              text={`Try ${item.nameEn} (${formatINR(item.price)}) freshly cooked at AKZ Cloud Kitchens, Kilpauk, Chennai!`}
              url={dishShareUrl}
            />
            <button
              type="button"
              onClick={() => toggleWishlist(item.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-sky-50 cursor-pointer"
            >
              <Heart className={`h-3.5 w-3.5 ${isWishlisted ? 'fill-[#DB2777] text-[#DB2777]' : ''}`} />
              {isWishlisted ? 'Saved' : 'Save'}
            </button>
          </div>
        </div>

        {/* Chef, Order Timing & Daily Quantity Info */}
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-sky-200 bg-[#F0F9FF] px-3.5 py-2.5 text-xs text-slate-700">
          {item.chefName && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#15803D]">
              <ChefHat className="h-3.5 w-3.5" />
              {item.chefName}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[#0369A1]">
            <Clock className="h-3.5 w-3.5" />
            Order Timing: {item.orderTiming || '08:00 AM - 09:30 PM'}
          </span>
          {item.dailyQuantity !== undefined && (
            <span className="font-mono text-slate-600">Daily Fresh Batch: {item.dailyQuantity} portions</span>
          )}
        </div>

        <div className="space-y-1.5 text-sm leading-relaxed text-slate-700">
          <p>{activeLanguage === 'ta' ? item.descTa : item.descEn}</p>
          <p className="text-xs text-slate-500">{activeLanguage === 'ta' ? item.descEn : item.descTa}</p>
        </div>

        {item.variants && item.variants.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-slate-900">Portion / Style</h4>
            <div className="grid gap-2 sm:grid-cols-2">
              {item.variants.map((v) => {
                const active = selectedVariant?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVariant(v)}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm transition-colors cursor-pointer ${
                      active
                        ? 'border-[#15803D] bg-[#15803D]/5 text-slate-900 font-medium'
                        : 'border-sky-200 bg-white text-slate-700 hover:border-sky-300'
                    }`}
                  >
                    <span>{activeLanguage === 'ta' ? v.nameTa : v.nameEn}</span>
                    <span className="font-mono tabular-nums text-xs text-slate-600">
                      {v.priceDelta > 0 ? `+${formatINR(v.priceDelta)}` : 'Included'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {item.addons && item.addons.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-slate-900">Optional Accompaniments</h4>
            <div className="space-y-2">
              {item.addons.map((addon) => {
                const checked = selectedAddonIds.includes(addon.id);
                return (
                  <label
                    key={addon.id}
                    className="flex items-center justify-between rounded-lg border border-sky-200 px-4 py-2.5 text-sm cursor-pointer hover:bg-sky-50"
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleAddon(addon.id)}
                        className="h-4 w-4 accent-[#15803D]"
                      />
                      <span>{activeLanguage === 'ta' ? addon.nameTa : addon.nameEn}</span>
                    </span>
                    <span className="font-mono tabular-nums text-xs text-slate-700">
                      +{formatINR(addon.price)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {itemReviews.length > 0 && (
          <div className="space-y-2.5 border-t border-sky-100 pt-4">
            <h4 className="text-sm font-semibold text-slate-900">Customer Reviews</h4>
            <div className="space-y-2.5">
              {itemReviews.map((rev) => (
                <div key={rev.id} className="rounded-lg border border-sky-200 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{rev.customerName}</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-700 font-semibold">
                      <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                      {rev.rating}.0 / 5
                    </span>
                  </div>
                  {rev.title && <p className="font-semibold text-slate-800">{rev.title}</p>}
                  <p className="text-slate-600">{rev.comment}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-sky-100 pt-4">
          <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
              className="flex h-8 w-8 items-center justify-center rounded text-slate-700 hover:bg-sky-50 cursor-pointer"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center font-mono tabular-nums text-sm font-semibold">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              aria-label="Increase quantity"
              className="flex h-8 w-8 items-center justify-center rounded text-slate-700 hover:bg-sky-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <Button size="lg" disabled={!item.available} onClick={handleAdd}>
            {item.available
              ? `${t('menu.addToCart')} · ${formatINR(unitPrice * quantity)}`
              : t('menu.unavailable')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
