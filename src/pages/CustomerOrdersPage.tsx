import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bell,
  CheckCircle2,
  MessageSquare,
  Phone,
  RefreshCw,
  Star,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ShareButton } from '../components/customer/ShareButton';
import { LiveOrderTrackingMap } from '../components/maps/LiveOrderTrackingMap';
import { Button, Input, Modal, Textarea } from '../components/ui/primitives';
import { useAuth } from '../contexts/AuthContext';
import { useKitchenData } from '../contexts/KitchenDataContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { generateDocId } from '../lib/utils';
import {
  formatFirestoreDate,
  formatINR,
  ORDER_STATUS_SEQUENCE,
  PICKUP_STATUS_SEQUENCE,
  type NotificationRecord,
  type OrderRecord,
  type SupportTicketRecord,
} from '../types/akz';

interface CustomerOrdersPageProps {
  defaultTab?: 'orders' | 'support';
  onOpenCart: () => void;
}

const StarPicker: React.FC<{
  label: string;
  value: number;
  onChange: (val: number) => void;
}> = ({ label, value, onChange }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-xs font-medium text-slate-700">{label}</span>
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(s)}
          className="p-0.5 cursor-pointer"
          aria-label={`${label} ${s} star`}
        >
          <Star
            className={`h-5 w-5 ${
              value >= s ? 'fill-amber-400 text-amber-500' : 'text-slate-300'
            }`}
          />
        </button>
      ))}
    </div>
  </div>
);

export const CustomerOrdersPage: React.FC<CustomerOrdersPageProps> = ({
  defaultTab = 'orders',
  onOpenCart,
}) => {
  const { t } = useTranslation();
  const { firebaseUser, profile, authReady, activeLanguage, openAuthModal } = useAuth();
  const { kitchen, settings, addToCart, transitionOrderStatus, refreshCatalog } = useKitchenData();

  const [tab, setTab] = useState<'orders' | 'support' | 'notifications'>(defaultTab);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Detailed Star Review Modal
  const [reviewOrder, setReviewOrder] = useState<OrderRecord | null>(null);
  const [reviewItemId, setReviewItemId] = useState('');
  const [rating, setRating] = useState(5);
  const [tasteRating, setTasteRating] = useState(5);
  const [packingRating, setPackingRating] = useState(5);
  const [deliveryRating, setDeliveryRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [comment, setComment] = useState('');

  // Support Ticket Form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketOrderId, setTicketOrderId] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const uid = firebaseUser?.uid;

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  useEffect(() => {
    if (!authReady || !uid) {
      setLoading(false);
      return;
    }

    const qOrders = query(
      collection(db, 'orders'),
      where('customerId', '==', uid),
      limit(50)
    );
    const unsubOrders = onSnapshot(
      qOrders,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<OrderRecord, 'id'>) }))
          .sort((a, b) => {
            const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
            const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
            return tb - ta;
          });
        setOrders(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const qTickets = query(
      collection(db, 'support_tickets'),
      where('customerId', '==', uid),
      limit(30)
    );
    const unsubTickets = onSnapshot(
      qTickets,
      (snap) => {
        setTickets(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicketRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'support_tickets')
    );

    const qNotifs = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(30)
    );
    const unsubNotifs = onSnapshot(
      qNotifs,
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    return () => {
      unsubOrders();
      unsubTickets();
      unsubNotifs();
    };
  }, [authReady, uid]);

  const handleReorder = (order: OrderRecord) => {
    for (const item of order.items) {
      addToCart({
        cartKey: `${item.foodItemId}:reorder:${item.variantLabel || 'base'}`,
        foodItemId: item.foodItemId,
        nameEn: item.nameEn,
        nameTa: item.nameTa,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        addons: [],
        isVeg: true,
        prepTimeMins: 20,
        recipeIngredients: item.recipeIngredients,
      });
    }
    toast.success('Order items added to your bag');
    onOpenCart();
  };

  const handleCancelOrder = async (order: OrderRecord) => {
    await transitionOrderStatus(order, 'cancelled', {
      refundReason: 'Cancelled by customer prior to preparation',
      note: 'Customer requested cancellation.',
    });
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !reviewOrder) return;
    const chosenLine =
      reviewOrder.items.find((it) => it.foodItemId === reviewItemId) || reviewOrder.items[0];
    if (!chosenLine) return;
    const revId = generateDocId('rev');
    try {
      await setDoc(doc(db, 'reviews', revId), {
        orderId: reviewOrder.id,
        itemId: chosenLine.foodItemId,
        itemName: chosenLine.nameEn,
        customerId: firebaseUser.uid,
        customerName: profile.displayName,
        rating,
        tasteRating,
        packingRating,
        deliveryRating,
        ...(reviewTitle.trim() ? { title: reviewTitle.trim().slice(0, 140) } : {}),
        comment: comment.trim().slice(0, 800),
        verifiedOrder: true,
        createdAt: serverTimestamp(),
      });
      await refreshCatalog();
      setReviewOrder(null);
      setReviewTitle('');
      setComment('');
      toast.success('Detailed star review published! Thank you.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reviews/${revId}`);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setSubmittingTicket(true);
    const ticketId = generateDocId('tkt');
    try {
      await setDoc(doc(db, 'support_tickets', ticketId), {
        customerId: firebaseUser.uid,
        customerName: profile.displayName,
        ...(ticketOrderId ? { orderId: ticketOrderId } : {}),
        subject: ticketSubject.trim().slice(0, 160),
        message: ticketMessage.trim().slice(0, 800),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTicketSubject('');
      setTicketOrderId('');
      setTicketMessage('');
      toast.success('Support ticket submitted to AKZ Kitchen Support.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `support_tickets/${ticketId}`);
    } finally {
      setSubmittingTicket(false);
    }
  };

  const handleMarkNotificationRead = async (n: NotificationRecord) => {
    if (n.read) return;
    try {
      await updateDoc(doc(db, 'notifications', n.id), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${n.id}`);
    }
  };

  if (!authReady) {
    return <div className="mx-auto max-w-5xl px-4 py-16 text-sm text-slate-500">{t('common.loading')}</div>;
  }

  if (!firebaseUser) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-4">
        <h1 className="font-editorial text-2xl font-semibold text-slate-900">
          {t('orders.title')}
        </h1>
        <p className="text-sm text-slate-600">
          Sign in with your Username/Password or Google account to live-track your delivery on Google Maps, view FSSAI/GST bills, and rate your meal.
        </p>
        <Button size="lg" onClick={() => openAuthModal('signin')}>
          {t('nav.signIn')}
        </Button>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-sky-200 pb-5">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-slate-900">
            {t('orders.title')}
          </h1>
          <p className="mt-1 text-xs text-slate-500 font-mono">
            FSSAI Lic: {settings.fssaiNumber || '12424002001847'} · GSTIN: {settings.gstin || '33AAICA9821K1Z5'} · Care: {settings.supportPhone || '+91 98845 27447'}
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-sky-100/70 p-1">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              tab === 'orders' ? 'bg-white text-[#0284C7] shadow-xs' : 'text-slate-600'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('support')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              tab === 'support' ? 'bg-white text-[#0284C7] shadow-xs' : 'text-slate-600'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Support ({tickets.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              tab === 'notifications' ? 'bg-white text-[#0284C7] shadow-xs' : 'text-slate-600'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            {t('common.notifications')} {unreadCount > 0 ? `(${unreadCount})` : ''}
          </button>
        </div>
      </div>

      {tab === 'orders' && (
        <div className="space-y-5">
          {loading ? (
            <p className="text-sm text-slate-500">{t('common.loading')}</p>
          ) : orders.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-12 text-center space-y-3">
              <p className="text-sm text-slate-600">{t('orders.empty')}</p>
            </div>
          ) : (
            orders.map((order) => {
              const sequence =
                order.fulfillmentType === 'pickup'
                  ? PICKUP_STATUS_SEQUENCE
                  : ORDER_STATUS_SEQUENCE;
              const currentIdx = sequence.indexOf(order.status);
              const showLiveMap =
                order.fulfillmentType === 'delivery' &&
                !['cancelled', 'completed'].includes(order.status);

              return (
                <article
                  key={order.id}
                  className="rounded-xl border border-sky-200 bg-white p-5 sm:p-6 space-y-5 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-sky-100 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-900">
                          {order.orderNumber}
                        </span>
                        <span>·</span>
                        <span className="capitalize">{order.fulfillmentType}</span>
                        <span>·</span>
                        <span>{formatFirestoreDate(order.createdAt)}</span>
                      </div>
                      <p className="text-sm font-bold text-[#0284C7]">
                        {t(`orders.status.${order.status}`)}
                      </p>
                      <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 text-[#0284C7]" />
                          Customer: {order.customerPhone}
                        </span>
                        {order.assignedChefName && <span>· Chef: {order.assignedChefName}</span>}
                        {order.assignedDeliveryName && (
                          <span>
                            · Delivery: {order.assignedDeliveryName}
                            {order.assignedDeliveryPhone ? ` (${order.assignedDeliveryPhone})` : ''}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="text-right space-y-1">
                      <p className="font-mono text-lg font-bold tabular-nums text-slate-900">
                        {formatINR(order.totalAmount)}
                      </p>
                      <p className="text-xs text-slate-500 uppercase">
                        {order.paymentMethod} · {order.paymentStatus} · GST {formatINR(order.gstAmount)}
                      </p>
                      <ShareButton
                        variant="subtle"
                        label="Share Order"
                        title={`AKZ Cloud Kitchens Order ${order.orderNumber}`}
                        text={`Order ${order.orderNumber} status: ${t(`orders.status.${order.status}`)} · Total ${formatINR(order.totalAmount)}`}
                      />
                    </div>
                  </div>

                  {/* Live Google Map & Delivery Status Tracking (Requirement #9) */}
                  {showLiveMap && (
                    <LiveOrderTrackingMap
                      order={order}
                      kitchenCoords={{ lat: kitchen.lat, lng: kitchen.lng }}
                      kitchenName={kitchen.nameEn}
                      language={activeLanguage}
                      heightClass="h-[260px]"
                    />
                  )}

                  {/* Pickup Stepper (when self-pickup) */}
                  {order.fulfillmentType === 'pickup' && order.status !== 'cancelled' && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {sequence.slice(0, 5).map((st, idx) => {
                        const done = currentIdx >= idx;
                        return (
                          <div
                            key={st}
                            className={`rounded-lg border px-3 py-2 text-xs ${
                              done
                                ? 'border-[#0284C7]/40 bg-[#0284C7]/5 text-[#0284C7] font-medium'
                                : 'border-slate-200 text-slate-400'
                            }`}
                          >
                            <span className="font-mono mr-1.5">0{idx + 1}.</span>
                            {t(`orders.status.${st}`)}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Line Items + Tax Receipt Strip */}
                  <div className="space-y-1.5 text-sm">
                    {order.items.map((line, i) => (
                      <div key={i} className="flex justify-between text-slate-700">
                        <span>
                          {line.quantity} × {activeLanguage === 'ta' ? line.nameTa : line.nameEn}
                          {line.variantLabel ? ` (${line.variantLabel})` : ''}
                        </span>
                        <span className="font-mono tabular-nums">{formatINR(line.lineTotal)}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-sky-100 pt-4">
                    <div className="text-xs text-slate-500 space-y-0.5">
                      <p>
                        {order.fulfillmentType === 'pickup'
                          ? `Pickup Slot: ${order.pickupSlot}`
                          : `Deliver to: ${order.addressSnapshot?.addressLine || 'Saved Location'}`}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        FSSAI: {settings.fssaiNumber || '12424002001847'} · GSTIN: {settings.gstin || '33AAICA9821K1Z5'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => handleReorder(order)}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        {t('orders.reorder')}
                      </Button>

                      {(order.status === 'placed' || order.status === 'confirmed') && (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => handleCancelOrder(order)}
                        >
                          {t('orders.cancel')}
                        </Button>
                      )}

                      {['delivered', 'collected', 'completed'].includes(order.status) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setReviewOrder(order);
                            setReviewItemId(order.items[0]?.foodItemId || '');
                          }}
                        >
                          <Star className="h-3.5 w-3.5" />
                          {t('orders.writeReview')}
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'support' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleCreateTicket}
            className="lg:col-span-5 rounded-xl border border-sky-200 bg-white p-6 space-y-4 h-fit"
          >
            <h2 className="font-editorial text-lg font-semibold text-slate-900">
              Raise a Kitchen Support Ticket
            </h2>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Order Reference (optional)</label>
              <Input
                value={ticketOrderId}
                onChange={(e) => setTicketOrderId(e.target.value)}
                placeholder="e.g. AKZ-261207-4821"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Subject</label>
              <Input
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Missing item, delivery delay, or refund inquiry"
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Details</label>
              <Textarea
                value={ticketMessage}
                onChange={(e) => setTicketMessage(e.target.value)}
                placeholder="Describe how our kitchen team can help..."
                required
              />
            </div>
            <Button type="submit" disabled={submittingTicket} className="w-full">
              {submittingTicket ? 'Submitting...' : 'Submit Support Request'}
            </Button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {tickets.length === 0 ? (
              <div className="rounded-xl border border-sky-200 bg-white p-10 text-center text-sm text-slate-500">
                No support tickets submitted yet.
              </div>
            ) : (
              tickets.map((tkt) => (
                <div key={tkt.id} className="rounded-xl border border-sky-200 bg-white p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{tkt.subject}</h3>
                    <span className="text-xs font-semibold uppercase text-[#0284C7]">
                      {tkt.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{tkt.message}</p>
                  {tkt.adminReply && (
                    <div className="mt-2 rounded-lg border border-sky-200 bg-[#F0F9FF] p-3 text-xs text-slate-800">
                      <span className="font-semibold">AKZ Response: </span>
                      {tkt.adminReply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-3">
          {notifications.length === 0 ? (
            <div className="rounded-xl border border-sky-200 bg-white p-10 text-center text-sm text-slate-500">
              No notifications yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-4 rounded-xl border p-4 ${
                  n.read ? 'border-sky-200 bg-white' : 'border-[#0284C7]/40 bg-[#F0F9FF]'
                }`}
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {activeLanguage === 'ta' ? n.titleTa : n.titleEn}
                  </p>
                  <p className="text-xs text-slate-600">
                    {activeLanguage === 'ta' ? n.bodyTa : n.bodyEn}
                  </p>
                  <p className="text-[11px] text-slate-400">{formatFirestoreDate(n.createdAt)}</p>
                </div>
                {!n.read && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleMarkNotificationRead(n)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t('common.markRead')}
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Detailed Star Review Modal */}
      <Modal
        open={Boolean(reviewOrder)}
        onClose={() => setReviewOrder(null)}
        title="Rate & Review Your Order"
        subtitle={reviewOrder ? `Order ${reviewOrder.orderNumber}` : ''}
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
          {reviewOrder && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Select Dish</label>
              <select
                value={reviewItemId}
                onChange={(e) => setReviewItemId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-sky-200 bg-white px-3 text-sm"
              >
                {reviewOrder.items.map((it) => (
                  <option key={it.foodItemId} value={it.foodItemId}>
                    {it.nameEn} / {it.nameTa}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="rounded-lg border border-sky-200 bg-[#F0F9FF] p-3.5 space-y-2.5">
            <StarPicker label="Overall Star Rating" value={rating} onChange={setRating} />
            <StarPicker label="Taste & Freshness" value={tasteRating} onChange={setTasteRating} />
            <StarPicker label="Hygienic Packing" value={packingRating} onChange={setPackingRating} />
            <StarPicker label="Delivery Speed & Courtesy" value={deliveryRating} onChange={setDeliveryRating} />
          </div>

          <Input
            value={reviewTitle}
            onChange={(e) => setReviewTitle(e.target.value)}
            placeholder="Review Headline (e.g. Authentic home-cooked taste!)"
          />
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Write a detailed review of taste, quantity, packing, and delivery..."
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReviewOrder(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit">Submit Detailed Review</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
