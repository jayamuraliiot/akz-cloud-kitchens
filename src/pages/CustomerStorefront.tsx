import React, { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  ChefHat,
  Clock,
  ExternalLink,
  Globe,
  Heart,
  LocateFixed,
  LogOut,
  Map as MapIcon,
  MapPin,
  MessageSquareText,
  Plus,
  Search,
  ShieldCheck,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { FoodDetailModal } from '../components/customer/FoodDetailModal';
import { ShareButton } from '../components/customer/ShareButton';
import { NearbyChefsMap } from '../components/maps/NearbyChefsMap';
import { PWAInstallButton } from '../components/PWAControls';
import { Button, Input, Select, Textarea } from '../components/ui/primitives';
import { useAuth } from '../contexts/AuthContext';
import { useKitchenData } from '../contexts/KitchenDataContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { HERO_IMAGE_PATH } from '../lib/seedData';
import { generateDocId } from '../lib/utils';
import {
  calculateDistanceKm,
  formatFirestoreDate,
  formatINR,
  type FoodItem,
  type ReviewRecord,
} from '../types/akz';

interface CustomerStorefrontProps {
  onOpenCart: () => void;
}

const CHENNAI_PRESETS = [
  { label: 'Kilpauk (600010)', lat: 13.0815, lng: 80.2412 },
  { label: 'Anna Nagar (600040)', lat: 13.0878, lng: 80.2124 },
  { label: 'Nungambakkam (600034)', lat: 13.0604, lng: 80.2425 },
  { label: 'T. Nagar (600017)', lat: 13.0418, lng: 80.2341 },
  { label: 'OMR Sholinganallur (600119)', lat: 12.901, lng: 80.2279 },
];

const CHEF_DISCOVERY_RADIUS_KM = 12;

const StarRow: React.FC<{ value: number; size?: string }> = ({ value, size = 'h-3.5 w-3.5' }) => (
  <span className="inline-flex items-center gap-0.5" aria-label={`${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((s) => (
      <Star
        key={s}
        className={`${size} ${
          value >= s ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
        }`}
      />
    ))}
  </span>
);

export const CustomerStorefront: React.FC<CustomerStorefrontProps> = ({ onOpenCart }) => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { firebaseUser, profile, activeLanguage, setLanguage, toggleWishlist, openAuthModal, signOutUser } =
    useAuth();
  const {
    kitchen,
    settings,
    categories,
    foodItems,
    chefs,
    reviews,
    addToCart,
    catalogSeeded,
    initializeKitchenCatalog,
    refreshCatalog,
    loadingCatalog,
  } = useKitchenData();

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedChefId, setSelectedChefId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [wishlistOnly, setWishlistOnly] = useState(false);
  const [activeDish, setActiveDish] = useState<FoodItem | null>(null);
  const [seeding, setSeeding] = useState(false);

  // 12 km Nearby Chefs Customer Point State
  const [customerPoint, setCustomerPoint] = useState<{ label: string; lat: number; lng: number }>(
    CHENNAI_PRESETS[0]
  );
  const [showChefsMap, setShowChefsMap] = useState(false);

  // Detailed Webpage Feedback Form State
  const [fbDishId, setFbDishId] = useState<string>('general');
  const [fbOverall, setFbOverall] = useState(5);
  const [fbTaste, setFbTaste] = useState(5);
  const [fbPacking, setFbPacking] = useState(5);
  const [fbDelivery, setFbDelivery] = useState(5);
  const [fbTitle, setFbTitle] = useState('');
  const [fbComment, setFbComment] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);

  // Support shared dish deep links: /?dish=<itemId>
  useEffect(() => {
    const dishParam = searchParams.get('dish');
    if (dishParam && foodItems.length > 0) {
      const found = foodItems.find((f) => f.id === dishParam);
      if (found) {
        setActiveDish(found);
      }
    }
  }, [searchParams, foodItems]);

  // Requirement #10: Strictly filter available chefs within 12 km of the customer's location
  const nearbyChefs = useMemo(() => {
    return chefs
      .filter((c) => c.available)
      .map((c) => ({
        ...c,
        distanceKm: calculateDistanceKm(customerPoint.lat, customerPoint.lng, c.lat, c.lng),
      }))
      .filter((c) => c.distanceKm <= CHEF_DISCOVERY_RADIUS_KM)
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [chefs, customerPoint.lat, customerPoint.lng]);

  const outsideRadiusChefsCount = useMemo(() => {
    return chefs.filter((c) => {
      if (!c.available) return false;
      return calculateDistanceKm(customerPoint.lat, customerPoint.lng, c.lat, c.lng) > CHEF_DISCOVERY_RADIUS_KM;
    }).length;
  }, [chefs, customerPoint.lat, customerPoint.lng]);

  const handleUseMyGPS = () => {
    if (!navigator.geolocation) {
      toast.error('Browser geolocation is unavailable; select a Chennai area preset.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCustomerPoint({
          label: `My GPS (${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)})`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        toast.success('Updated your location — showing chefs available within 12 km.');
      },
      () => {
        toast.error('Location permission denied. Pick a Chennai neighborhood preset or click the map.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return foodItems.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) return false;
      if (selectedChefId && item.chefId !== selectedChefId) return false;
      if (vegOnly && !item.isVeg) return false;
      if (wishlistOnly && !(profile?.wishlist || []).includes(item.id)) return false;
      if (q) {
        const hay = `${item.nameEn} ${item.nameTa} ${item.descEn} ${item.descTa} ${item.chefName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [foodItems, selectedCategoryId, selectedChefId, vegOnly, wishlistOnly, searchQuery, profile?.wishlist]);

  // Detailed Feedback & Star Rating Aggregates (Requirement #3)
  const feedbackStats = useMemo(() => {
    const fallbackSample: ReviewRecord[] =
      reviews.length > 0
        ? reviews
        : [
            {
              id: 'sample_1',
              orderId: 'webpage_feedback',
              itemId: 'item_chettinad_biryani',
              itemName: 'Chettinad Chicken Biryani',
              customerId: 'guest',
              customerName: 'Anitha Krishnan · Kilpauk',
              rating: 5,
              tasteRating: 5,
              packingRating: 5,
              deliveryRating: 5,
              title: 'Authentic seeraga samba aroma and piping hot delivery!',
              comment:
                'Ordered for Sunday family lunch in Kilpauk. The biryani arrived hot in leak-proof containers with fresh onion raita and salna. Tastes genuinely homemade with zero excess oil.',
              verifiedOrder: true,
              createdAt: '2026-12-08T13:15:00.000Z',
            },
            {
              id: 'sample_2',
              orderId: 'webpage_feedback',
              itemId: 'item_mini_tiffin',
              itemName: 'Madras Mini Tiffin Combo',
              customerId: 'guest',
              customerName: 'Karthik Subramanian · Anna Nagar',
              rating: 5,
              tasteRating: 5,
              packingRating: 5,
              deliveryRating: 4,
              title: 'Best morning tiffin & filter coffee combo nearby',
              comment:
                'Crispy medu vada, soft idlis, and aromatic sambar. Loved tracking the delivery partner live on the map right to our apartment gate.',
              verifiedOrder: true,
              createdAt: '2026-12-07T08:45:00.000Z',
            },
            {
              id: 'sample_3',
              orderId: 'webpage_feedback',
              itemId: 'item_south_meals',
              itemName: 'Traditional South Indian Full Meals',
              customerId: 'guest',
              customerName: 'Priya Venkatesh · Nungambakkam',
              rating: 4,
              tasteRating: 5,
              packingRating: 4,
              deliveryRating: 4,
              title: 'Wholesome weekday lunch with generous portions',
              comment:
                'Sambar, rasam, poriyal, and kootu tasted just like home cooking. Very clean hygienic packing and clear FSSAI/GST billing.',
              verifiedOrder: true,
              createdAt: '2026-12-06T12:50:00.000Z',
            },
          ];

    const total = fallbackSample.length;
    const avg = total > 0 ? fallbackSample.reduce((s, r) => s + r.rating, 0) / total : 5;
    const tasteAvg =
      total > 0 ? fallbackSample.reduce((s, r) => s + (r.tasteRating ?? r.rating), 0) / total : 5;
    const packingAvg =
      total > 0 ? fallbackSample.reduce((s, r) => s + (r.packingRating ?? r.rating), 0) / total : 5;
    const deliveryAvg =
      total > 0 ? fallbackSample.reduce((s, r) => s + (r.deliveryRating ?? r.rating), 0) / total : 5;

    const counts = [5, 4, 3, 2, 1].map((star) => ({
      star,
      count: fallbackSample.filter((r) => Math.round(r.rating) === star).length,
    }));

    return { list: fallbackSample, total, avg, tasteAvg, packingAvg, deliveryAvg, counts };
  }, [reviews]);

  const handleSubmitWebpageFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) {
      openAuthModal('signin');
      return;
    }
    if (fbComment.trim().length < 5) {
      toast.error('Please write a few words about your meal experience.');
      return;
    }
    setSubmittingFb(true);
    const revId = generateDocId('rev');
    const selectedDish = foodItems.find((f) => f.id === fbDishId);
    try {
      await setDoc(doc(db, 'reviews', revId), {
        orderId: 'webpage_feedback',
        itemId: selectedDish?.id || 'general_kitchen',
        itemName: selectedDish?.nameEn || 'AKZ Cloud Kitchens Overall',
        customerId: firebaseUser.uid,
        customerName: profile.displayName,
        rating: fbOverall,
        tasteRating: fbTaste,
        packingRating: fbPacking,
        deliveryRating: fbDelivery,
        ...(fbTitle.trim() ? { title: fbTitle.trim().slice(0, 140) } : {}),
        comment: fbComment.trim().slice(0, 800),
        verifiedOrder: false,
        createdAt: serverTimestamp(),
      });
      await refreshCatalog();
      setFbTitle('');
      setFbComment('');
      toast.success('Thank you! Your detailed star review is now published on the webpage.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `reviews/${revId}`);
    } finally {
      setSubmittingFb(false);
    }
  };

  const handleQuickAdd = (item: FoodItem) => {
    if (!item.available) return;
    const defaultVariant = item.variants?.[0];
    addToCart({
      cartKey: `${item.id}:${defaultVariant?.id || 'base'}:`,
      foodItemId: item.id,
      nameEn: item.nameEn,
      nameTa: item.nameTa,
      unitPrice: item.price + (defaultVariant?.priceDelta || 0),
      quantity: 1,
      variant: defaultVariant,
      addons: [],
      imageUrl: item.imageUrl,
      isVeg: item.isVeg,
      prepTimeMins: item.prepTimeMins,
      recipeIngredients: item.recipeIngredients,
    });
    toast.success(`${activeLanguage === 'ta' ? item.nameTa : item.nameEn} added to bag`, {
      action: { label: 'View Bag', onClick: onOpenCart },
    });
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await initializeKitchenCatalog();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="bg-[#F4FAFF]">
      {/* Utility Toolbar (Kitchen Status, FSSAI, Share, Language, Account) */}
      <div className="border-b border-sky-200/80 bg-[#F0F9FF]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-[#0369A1]">
              {activeLanguage === 'ta' ? kitchen.nameTa : kitchen.nameEn}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">
              FSSAI: {settings.fssaiNumber || '12424002001847'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">
              GST: {settings.gstin || '33AAICA9821K1Z5'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={kitchen.isOpen ? 'font-semibold text-[#15803D]' : 'font-semibold text-[#B91C1C]'}>
              {kitchen.isOpen ? 'Accepting Orders' : 'Kitchen Closed'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <ShareButton
              variant="subtle"
              label={t('common.share')}
              title="AKZ Cloud Kitchens — Kilpauk, Chennai"
              text="Order authentic homestyle Tamil Nadu meals cooked fresh by verified local chefs within 12 km!"
            />

            <div className="inline-flex items-center rounded-lg border border-sky-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  activeLanguage === 'en'
                    ? 'bg-[#0284C7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Globe className="h-3 w-3" />
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage('ta')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  activeLanguage === 'ta'
                    ? 'bg-[#0284C7] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                தமிழ்
              </button>
            </div>

            <PWAInstallButton />

            {profile ? (
              <div className="flex items-center gap-2 pl-1">
                <Link
                  to="/orders"
                  className="font-semibold text-[#15803D] hover:underline whitespace-nowrap"
                >
                  {profile.displayName}
                </Link>
                <button
                  type="button"
                  onClick={signOutUser}
                  title={t('nav.signOut')}
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
              >
                {t('nav.signIn')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* First-run Admin Starter Catalog Notice */}
      {!loadingCatalog && !catalogSeeded && profile?.role === 'super_admin' && (
        <div className="border-b border-pink-200 bg-pink-50">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3 text-sm text-pink-950">
            <span>
              Admin Setup: Load AKZ starter menu, 12 km chefs directory, delivery partners, and FSSAI/GST settings into Firestore.
            </span>
            <Button size="sm" variant="amber" onClick={handleSeed} disabled={seeding}>
              {seeding ? 'Initializing...' : t('admin.seedButton')}
            </Button>
          </div>
        </div>
      )}

      {/* Storefront Hero */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 pt-10 pb-10">
        <div className="grid gap-8 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-6 py-2">
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#DB2777]">
                {t('hero.kicker')}
              </p>
              <h1 className="font-editorial text-[clamp(2.15rem,3.6vw,3.25rem)] font-semibold leading-[1.12] tracking-tight text-slate-900">
                {t('hero.title')}
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-600">
                {t('hero.subtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <a href="#akz-menu">
                <Button size="lg">
                  {t('hero.ctaPrimary')}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </a>
              <Link to="/orders">
                <Button variant="secondary" size="lg">
                  {t('hero.ctaSecondary')}
                </Button>
              </Link>
              <a href="#akz-nearby-chefs">
                <Button variant="outline" size="lg">
                  <ChefHat className="h-4 w-4 text-[#15803D]" />
                  Chefs Within 12 km ({nearbyChefs.length})
                </Button>
              </a>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] overflow-hidden rounded-2xl border-2 border-sky-200 bg-white shadow-sm">
              <img
                src={HERO_IMAGE_PATH}
                alt="AKZ Cloud Kitchens traditional Tamil Nadu homestyle feast"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-width 3-column operational proof strip */}
        <div className="mt-8 grid gap-4 rounded-xl border border-sky-200/80 bg-white px-6 py-5 sm:grid-cols-3 text-sm shadow-xs">
          <div>
            <p className="font-semibold text-[#15803D]">{t('hero.statKitchens')}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              FSSAI Lic. {settings.fssaiNumber || '12424002001847'} · GSTIN {settings.gstin || '33AAICA9821K1Z5'} · Admin-approved menus
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#0284C7]">Live Delivery Map & Status</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Real-time Google Map rider tracking, direct partner phone &amp; ETA updates
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#DB2777]">{t('hero.statRadius')}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Free delivery above ₹{kitchen.freeDeliveryAbove || 499} · Also partnered with Swiggy &amp; Zomato
            </p>
          </div>
        </div>
      </section>

      {/* REQUIREMENT #10: AVAILABLE CHEFS WITHIN 12 KM OF CUSTOMER POINT */}
      <section id="akz-nearby-chefs" className="mx-auto max-w-7xl px-4 sm:px-6 pb-12 space-y-5">
        <div className="rounded-2xl border border-sky-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#15803D]">
                12 km Hyperlocal Chef Discovery
              </p>
              <h2 className="font-editorial text-2xl font-semibold text-slate-900 mt-0.5">
                {activeLanguage === 'ta'
                  ? 'உங்கள் இடத்திலிருந்து 12 கி.மீ-க்குள் உள்ள சமையல்காரர்கள்'
                  : 'Chefs Available Within 12 km of Your Location'}
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Showing <strong>{nearbyChefs.length} available chefs</strong> within {CHEF_DISCOVERY_RADIUS_KM} km of{' '}
                <strong className="text-[#0284C7]">{customerPoint.label}</strong>
                {outsideRadiusChefsCount > 0
                  ? ` (${outsideRadiusChefsCount} chef outside 12 km radius hidden automatically)`
                  : ''}
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="primary" onClick={handleUseMyGPS}>
                <LocateFixed className="h-3.5 w-3.5" />
                Use My GPS Location
              </Button>
              <Button
                type="button"
                size="sm"
                variant={showChefsMap ? 'amber' : 'outline'}
                onClick={() => setShowChefsMap((v) => !v)}
              >
                <MapIcon className="h-3.5 w-3.5" />
                {showChefsMap ? 'Hide 12 km Map' : 'View 12 km Radius Map'}
              </Button>
            </div>
          </div>

          {/* Quick Chennai Customer Point Selectors */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-500 mr-1 flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-[#DB2777]" />
              Customer Point:
            </span>
            {CHENNAI_PRESETS.map((preset) => {
              const active = customerPoint.label === preset.label;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setCustomerPoint(preset);
                    setSelectedChefId(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0284C7] text-white shadow-xs'
                      : 'border border-sky-200 bg-[#F4FAFF] text-slate-700 hover:bg-sky-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {showChefsMap && (
            <NearbyChefsMap
              customerCoords={{ lat: customerPoint.lat, lng: customerPoint.lng }}
              radiusKm={CHEF_DISCOVERY_RADIUS_KM}
              chefs={nearbyChefs}
              selectedChefId={selectedChefId}
              onSelectChef={(id) => {
                setSelectedChefId((prev) => (prev === id ? null : id));
                document.getElementById('akz-menu')?.scrollIntoView({ behavior: 'smooth' });
              }}
              onMoveCustomerPin={(coords) =>
                setCustomerPoint({
                  label: `Pinned (${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)})`,
                  lat: coords.lat,
                  lng: coords.lng,
                })
              }
              language={activeLanguage}
            />
          )}

          {nearbyChefs.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-[#F4FAFF] p-8 text-center text-sm text-slate-600">
              No chefs are currently online within {CHEF_DISCOVERY_RADIUS_KM} km of {customerPoint.label}. Try selecting Kilpauk or Anna Nagar.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {nearbyChefs.map((chef) => {
                const isSelected = selectedChefId === chef.id;
                return (
                  <div
                    key={chef.id}
                    className={`rounded-xl border p-4 flex flex-col justify-between space-y-3 transition-all ${
                      isSelected
                        ? 'border-[#0284C7] bg-[#F0F9FF] shadow-sm'
                        : 'border-sky-200/80 bg-[#F8FCFF] hover:border-sky-300'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#15803D]/10 text-[#15803D] shrink-0">
                            <ChefHat className="h-4 w-4" />
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 leading-tight">
                              {activeLanguage === 'ta' ? chef.nameTa : chef.nameEn}
                            </h3>
                            <p className="text-[11px] font-mono font-semibold text-[#0284C7] tabular-nums">
                              {chef.distanceKm} km away
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-0.5 font-mono text-xs font-bold text-amber-700 tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          {chef.ratingAvg.toFixed(1)}
                        </span>
                      </div>

                      <p className="text-xs font-semibold text-[#15803D]">
                        {activeLanguage === 'ta' ? chef.specialtyTa : chef.specialtyEn}
                      </p>
                      <p className="text-[11px] text-slate-600 line-clamp-2">
                        {activeLanguage === 'ta' ? chef.bioTa : chef.bioEn}
                      </p>
                      <div className="pt-1 text-[11px] text-slate-500 space-y-0.5">
                        <p className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-[#0284C7]" />
                          {chef.kitchenArea}
                        </p>
                        <p className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#0284C7]" />
                          {chef.openTiming} · {chef.experienceYears} yrs exp
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">FSSAI: {chef.fssaiNumber}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChefId((prev) => (prev === chef.id ? null : chef.id));
                        document.getElementById('akz-menu')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className={`w-full rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#0284C7] text-white'
                          : 'border border-sky-200 bg-white text-[#0C4A6E] hover:bg-sky-50'
                      }`}
                    >
                      {isSelected ? 'Showing Chef Dishes (Clear)' : 'View Chef Dishes'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ADMIN-APPROVED BILINGUAL MENU CATALOG */}
      <section id="akz-menu" className="mx-auto max-w-7xl px-4 sm:px-6 pb-14 space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-slate-900">
              {activeLanguage === 'ta' ? 'அங்கீகரிக்கப்பட்ட இன்றைய உணவுப் பட்டியல்' : "Today's Admin-Approved Kitchen Menu"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {selectedChefId
                ? `Filtered by Chef: ${chefs.find((c) => c.id === selectedChefId)?.nameEn || ''}`
                : 'Every dish, price, quantity & order timing verified by Admin · Try coupon VANAKKAM15 or AKZ50'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {selectedChefId && (
              <Button size="sm" variant="amber" onClick={() => setSelectedChefId(null)}>
                Show All Chefs
              </Button>
            )}
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('menu.searchPlaceholder')}
                className="pl-9"
              />
            </div>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`h-10 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                vegOnly
                  ? 'border-[#15803D] bg-[#15803D] text-white'
                  : 'border-sky-200 bg-white text-slate-700 hover:bg-[#F0F9FF]'
              }`}
            >
              {t('menu.vegOnly')}
            </button>

            <button
              type="button"
              onClick={() => setWishlistOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 h-10 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                wishlistOnly
                  ? 'border-[#DB2777] bg-[#DB2777] text-white'
                  : 'border-sky-200 bg-white text-slate-700 hover:bg-[#FDF2F8]'
              }`}
            >
              <Heart className="h-3.5 w-3.5" />
              {t('menu.wishlistOnly')}
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedCategoryId === 'all'
                ? 'bg-[#0284C7] text-white shadow-xs'
                : 'bg-white border border-sky-200 text-slate-700 hover:bg-[#F0F9FF]'
            }`}
          >
            {t('menu.allCategories')}
          </button>
          {categories
            .filter((c) => c.active)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategoryId === cat.id
                    ? 'bg-[#0284C7] text-white shadow-xs'
                    : 'bg-white border border-sky-200 text-slate-700 hover:bg-[#F0F9FF]'
                }`}
              >
                {activeLanguage === 'ta' ? cat.nameTa : cat.nameEn}
              </button>
            ))}
        </div>

        {/* 3-Column Uniform Product Grid */}
        {filteredItems.length === 0 ? (
          <div className="rounded-xl border border-sky-200 bg-white py-14 text-center space-y-3">
            <p className="text-sm text-slate-600">{t('menu.empty')}</p>
            <Button
              variant="outline"
              onClick={() => {
                setSelectedCategoryId('all');
                setSelectedChefId(null);
                setSearchQuery('');
                setVegOnly(false);
                setWishlistOnly(false);
              }}
            >
              {t('menu.clearFilters')}
            </Button>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map((item) => {
              const saved = (profile?.wishlist || []).includes(item.id);
              const dishShareUrl =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/?dish=${encodeURIComponent(item.id)}`
                  : '';

              return (
                <article
                  key={item.id}
                  className="group flex flex-col overflow-hidden rounded-xl border border-sky-200/80 bg-white shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-sky-300"
                >
                  <div
                    onClick={() => setActiveDish(item)}
                    className="relative aspect-[4/3] w-full overflow-hidden bg-[#F0F9FF] cursor-pointer"
                  >
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.nameEn}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#F0F9FF] to-[#E0F2FE] p-6 text-center">
                        <UtensilsCrossed className="h-8 w-8 text-[#0284C7] mb-2" />
                        <p className="font-editorial text-base font-semibold text-slate-900">{item.nameTa}</p>
                        <p className="mt-0.5 text-xs text-slate-600">{item.nameEn}</p>
                      </div>
                    )}

                    {/* Top-right Share & Wishlist Buttons */}
                    <div className="absolute right-3 top-3 flex items-center gap-1.5">
                      <ShareButton
                        variant="icon"
                        label={`Share ${item.nameEn}`}
                        title={`${item.nameEn} — AKZ Cloud Kitchens`}
                        text={`Order ${item.nameEn} (${formatINR(item.price)}) freshly made at AKZ Cloud Kitchens, Chennai!`}
                        url={dishShareUrl}
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWishlist(item.id);
                        }}
                        aria-label="Toggle wishlist"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-slate-700 shadow-sm hover:bg-white cursor-pointer"
                      >
                        <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-[#DB2777] text-[#DB2777]' : ''}`} />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className={item.isVeg ? 'font-semibold text-[#15803D]' : 'font-semibold text-[#DB2777]'}>
                          {item.isVeg ? 'Veg' : 'Non-Veg'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="h-3 w-3" />
                          {item.prepTimeMins} {t('menu.prepTime')}
                        </span>
                        {item.portionLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.portionLabel}</span>
                          </>
                        )}
                        {item.ratingAvg && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-slate-700">
                              <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                              {item.ratingAvg.toFixed(1)}
                            </span>
                          </>
                        )}
                      </div>

                      <div onClick={() => setActiveDish(item)} className="cursor-pointer">
                        <h3 className="text-base font-semibold text-slate-900 leading-snug">
                          {activeLanguage === 'ta' ? item.nameTa : item.nameEn}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {activeLanguage === 'ta' ? item.nameEn : item.nameTa}
                        </p>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-600 line-clamp-2">
                        {activeLanguage === 'ta' ? item.descTa : item.descEn}
                      </p>

                      <p className="text-[11px] text-slate-500">
                        {item.chefName ? `${item.chefName} · ` : ''}
                        Order Window: {item.orderTiming || '08:00 AM - 09:30 PM'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between border-t border-sky-100 pt-3.5">
                      <span className="font-mono text-base font-bold tabular-nums text-slate-900">
                        {formatINR(item.price)}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => setActiveDish(item)}>
                          {t('menu.customize')}
                        </Button>
                        <Button size="sm" disabled={!item.available} onClick={() => handleQuickAdd(item)}>
                          {item.available ? (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              {t('menu.addToCart')}
                            </>
                          ) : (
                            t('menu.unavailable')
                          )}
                        </Button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* REQUIREMENT #6: SWIGGY & ZOMATO OFFICIAL PARTNERSHIP SECTION */}
      {(settings.swiggyEnabled || settings.zomatoEnabled) && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 pb-14">
          <div className="rounded-2xl border border-sky-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">
                  Official Food Aggregator Partners
                </p>
                <h2 className="font-editorial text-2xl font-semibold text-slate-900">
                  Order AKZ Cloud Kitchens Direct or via Swiggy &amp; Zomato
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                Save 15% ordering direct above with code <strong className="font-mono text-[#15803D]">VANAKKAM15</strong>
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {settings.swiggyEnabled && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-orange-200 bg-orange-50/50 p-4">
                  <div className="space-y-1">
                    <p className="text-base font-bold text-orange-700">Swiggy Partner Kitchen</p>
                    <p className="text-xs text-slate-600">
                      Partner ID: <span className="font-mono font-semibold">{settings.swiggyPartnerId || 'SWG-AKZ-600010'}</span> · Kilpauk, Chennai
                    </p>
                  </div>
                  <a
                    href={settings.swiggyPartnerUrl || 'https://www.swiggy.com/city/chennai'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 transition"
                  >
                    Order on Swiggy
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}

              {settings.zomatoEnabled && (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50/50 p-4">
                  <div className="space-y-1">
                    <p className="text-base font-bold text-rose-700">Zomato Partner Kitchen</p>
                    <p className="text-xs text-slate-600">
                      Partner ID: <span className="font-mono font-semibold">{settings.zomatoPartnerId || 'ZMT-AKZ-600010'}</span> · Kilpauk, Chennai
                    </p>
                  </div>
                  <a
                    href={settings.zomatoPartnerUrl || 'https://www.zomato.com/chennai'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition"
                  >
                    Order on Zomato
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* REQUIREMENT #3: DETAILED STAR RATING & REVIEW FEEDBACK COLUMN ON WEBPAGE */}
      <section id="akz-feedback" className="mx-auto max-w-7xl px-4 sm:px-6 pb-16">
        <div className="rounded-2xl border border-sky-200 bg-white p-6 sm:p-8 shadow-xs space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-sky-100 pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#DB2777]">
                Customer Feedback &amp; Star Ratings
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-slate-900 mt-0.5">
                Detailed Ratings &amp; Reviews
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Verified taste, hygienic packing &amp; delivery ratings from Chennai diners
            </p>
          </div>

          <div className="grid gap-8 lg:grid-cols-12">
            {/* Left Feedback Summary + Interactive Submit Form */}
            <div className="lg:col-span-5 space-y-6">
              {/* Rating Breakdown Box */}
              <div className="rounded-xl border border-sky-200 bg-[#F4FAFF] p-5 space-y-4">
                <div className="flex items-center gap-4">
                  <div className="text-center">
                    <p className="font-mono text-4xl font-bold text-slate-900 tabular-nums">
                      {feedbackStats.avg.toFixed(1)}
                    </p>
                    <StarRow value={Math.round(feedbackStats.avg)} size="h-4 w-4" />
                    <p className="mt-1 text-[11px] text-slate-500">{feedbackStats.total} detailed reviews</p>
                  </div>

                  <div className="flex-1 space-y-1.5">
                    {feedbackStats.counts.map((row) => {
                      const pct = feedbackStats.total > 0 ? Math.round((row.count / feedbackStats.total) * 100) : 0;
                      return (
                        <div key={row.star} className="flex items-center gap-2 text-xs">
                          <span className="w-7 font-mono text-slate-700">{row.star}★</span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-sky-100">
                            <div
                              className="h-full rounded-full bg-amber-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-8 text-right font-mono text-[11px] text-slate-500 tabular-nums">
                            {row.count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Sub-rating Averages */}
                <div className="grid grid-cols-3 gap-2 border-t border-sky-200 pt-3 text-center text-xs">
                  <div>
                    <p className="text-slate-500">Taste</p>
                    <p className="font-mono font-bold text-[#15803D] tabular-nums">
                      {feedbackStats.tasteAvg.toFixed(1)} / 5
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Packing</p>
                    <p className="font-mono font-bold text-[#0284C7] tabular-nums">
                      {feedbackStats.packingAvg.toFixed(1)} / 5
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Delivery</p>
                    <p className="font-mono font-bold text-[#DB2777] tabular-nums">
                      {feedbackStats.deliveryAvg.toFixed(1)} / 5
                    </p>
                  </div>
                </div>
              </div>

              {/* Interactive Write Detailed Feedback Form right in Webpage Feedback Column */}
              <form
                onSubmit={handleSubmitWebpageFeedback}
                className="rounded-xl border border-sky-200 bg-white p-5 space-y-3.5"
              >
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MessageSquareText className="h-4 w-4 text-[#0284C7]" />
                  Share Your Detailed Rating &amp; Review
                </h3>

                <div>
                  <label className="text-xs font-semibold text-slate-700">Dish Ordered</label>
                  <Select
                    value={fbDishId}
                    onChange={(e) => setFbDishId(e.target.value)}
                    className="mt-1"
                  >
                    <option value="general">AKZ Cloud Kitchens (Overall Experience)</option>
                    {foodItems.map((dish) => (
                      <option key={dish.id} value={dish.id}>
                        {dish.nameEn}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-2 rounded-lg bg-[#F4FAFF] border border-sky-100 p-3 text-xs">
                  {[
                    { label: 'Overall Rating', val: fbOverall, set: setFbOverall },
                    { label: 'Taste & Freshness', val: fbTaste, set: setFbTaste },
                    { label: 'Hygienic Packing', val: fbPacking, set: setFbPacking },
                    { label: 'Delivery Experience', val: fbDelivery, set: setFbDelivery },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700">{row.label}</span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => row.set(s)}
                            aria-label={`${row.label} ${s} stars`}
                            className="cursor-pointer"
                          >
                            <Star
                              className={`h-4 w-4 ${
                                row.val >= s ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <Input
                  value={fbTitle}
                  onChange={(e) => setFbTitle(e.target.value)}
                  placeholder="Review headline (e.g. Fresh homestyle taste!)"
                />
                <Textarea
                  value={fbComment}
                  onChange={(e) => setFbComment(e.target.value)}
                  placeholder="Write your detailed review on taste, portion size, packing, and delivery..."
                  rows={3}
                  required
                />

                <Button type="submit" disabled={submittingFb} className="w-full">
                  {submittingFb
                    ? 'Publishing...'
                    : firebaseUser
                      ? 'Submit Detailed Review'
                      : 'Sign In to Post Review'}
                </Button>
              </form>
            </div>

            {/* Right Detailed Review Cards Column */}
            <div className="lg:col-span-7 space-y-4">
              {feedbackStats.list.slice(0, 8).map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-xl border border-sky-200/80 bg-[#F8FCFF] p-5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{rev.customerName}</span>
                        {rev.verifiedOrder && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verified Diner
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {rev.itemName || 'AKZ Cloud Kitchens'} · {formatFirestoreDate(rev.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StarRow value={rev.rating} />
                      <span className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                        {rev.rating}.0
                      </span>
                    </div>
                  </div>

                  {rev.title && <p className="text-sm font-semibold text-[#0C4A6E]">{rev.title}</p>}
                  <p className="text-xs leading-relaxed text-slate-700">{rev.comment}</p>

                  {(rev.tasteRating || rev.packingRating || rev.deliveryRating) && (
                    <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-sky-100 text-[11px] font-mono text-slate-600">
                      <span>Taste: {rev.tasteRating ?? rev.rating}/5</span>
                      <span>·</span>
                      <span>Packing: {rev.packingRating ?? rev.rating}/5</span>
                      <span>·</span>
                      <span>Delivery: {rev.deliveryRating ?? rev.rating}/5</span>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <FoodDetailModal
        item={activeDish}
        onClose={() => {
          setActiveDish(null);
          if (searchParams.has('dish')) {
            searchParams.delete('dish');
            setSearchParams(searchParams, { replace: true });
          }
        }}
      />
    </div>
  );
};
