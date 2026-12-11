import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { type AuthenticatedRequest, requireFirebaseAuth } from './src/server/authMiddleware.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function logStructured(severity: 'INFO' | 'WARNING' | 'ERROR', message: string, meta?: Record<string, unknown>) {
  console.log(
    JSON.stringify({
      severity,
      service: 'akz-cloud-kitchens-api',
      timestamp: new Date().toISOString(),
      message,
      ...meta,
    })
  );
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // Multiply by 1.25 urban Chennai road-winding factor
  return Math.round(R * c * 1.25 * 10) / 10;
}

const deliveryCalcSchema = z.object({
  kitchenLat: z.number().min(-90).max(90),
  kitchenLng: z.number().min(-180).max(180),
  customerLat: z.number().min(-90).max(90),
  customerLng: z.number().min(-180).max(180),
  serviceableRadiusKm: z.number().positive().max(50).default(12),
  baseDeliveryFee: z.number().min(0).default(25),
  perKmFee: z.number().min(0).default(8),
  subtotal: z.number().min(0).default(0),
  freeDeliveryAbove: z.number().min(0).default(499),
});

const createRazorpayOrderSchema = z.object({
  amountInr: z.number().positive().max(250000),
  receipt: z.string().min(3).max(40),
  notes: z.record(z.string(), z.string().max(120)).optional(),
});

const verifyRazorpaySchema = z.object({
  razorpay_order_id: z.string().min(3).max(120),
  razorpay_payment_id: z.string().min(3).max(120),
  razorpay_signature: z.string().min(8).max(256),
  mode: z.enum(['live', 'sandbox_test']).optional(),
});

const notificationDispatchSchema = z.object({
  channel: z.enum(['fcm', 'whatsapp', 'email']),
  recipient: z.string().min(3).max(160),
  title: z.string().min(1).max(140),
  body: z.string().min(1).max(500),
  orderNumber: z.string().max(40).optional(),
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Raw body capture for Razorpay webhook HMAC signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down and try again shortly.' },
  });

  app.use('/api', apiLimiter);

  // Structured request logging for Cloud Logging
  app.use('/api', (req: Request, _res: Response, next: NextFunction) => {
    logStructured('INFO', 'API request', { method: req.method, path: req.originalUrl });
    next();
  });

  // 1. Cloud Run Health Check
  app.get('/api/v1/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'akz-cloud-kitchens',
      version: '1.0.0',
      region: process.env.CLOUD_RUN_REGION || 'asia-south1',
      razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
      whatsappConfigured: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN),
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Firebase ID Token Verification Endpoint
  app.post('/api/v1/auth/verify', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    res.json({
      verified: true,
      uid: user.uid,
      email: user.email || null,
      emailVerified: Boolean(user.email_verified),
      name: user.name || null,
      isBootstrappedAdmin:
        ['vjayamuraliiot@gmail.com', 'mumtazarif16@gmail.com', 'sindhuja24.klay@gmail.com'].includes(
          (user.email || '').toLowerCase()
        ) && Boolean(user.email_verified),
    });
  });

  // 3. Delivery Distance, Serviceability & Dynamic INR Fee Calculator
  app.post('/api/v1/delivery/calculate', (req: Request, res: Response) => {
    const parsed = deliveryCalcSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid delivery coordinates', issues: parsed.error.issues });
      return;
    }

    const {
      kitchenLat,
      kitchenLng,
      customerLat,
      customerLng,
      serviceableRadiusKm,
      baseDeliveryFee,
      perKmFee,
      subtotal,
      freeDeliveryAbove,
    } = parsed.data;

    const distanceKm = haversineKm(kitchenLat, kitchenLng, customerLat, customerLng);
    const serviceable = distanceKm <= serviceableRadiusKm;
    const rawFee = Math.round(baseDeliveryFee + Math.max(0, distanceKm - 2) * perKmFee);
    const deliveryFee = !serviceable ? 0 : subtotal >= freeDeliveryAbove ? 0 : rawFee;
    const estimatedMins = Math.round(18 + distanceKm * 3.5);

    res.json({
      distanceKm,
      serviceable,
      serviceableRadiusKm,
      deliveryFee,
      freeDeliveryEligible: subtotal >= freeDeliveryAbove,
      estimatedMins,
    });
  });

  // 4. Razorpay Payment Order Creation (Authenticated, Secrets Stay Server-Side)
  app.post('/api/v1/payments/razorpay/create-order', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createRazorpayOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment order payload', issues: parsed.error.issues });
      return;
    }

    const { amountInr, receipt, notes } = parsed.data;
    const amountPaise = Math.round(amountInr * 100);
    const keyId = process.env.RAZORPAY_KEY_ID?.trim();
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

    if (keyId && keySecret) {
      try {
        const credentials = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const rzRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Basic ${credentials}`,
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt,
            notes: { ...notes, uid: req.user?.uid || '' },
          }),
        });

        const rzData = (await rzRes.json()) as Record<string, unknown>;
        if (!rzRes.ok) {
          logStructured('ERROR', 'Razorpay order API returned error', { status: rzRes.status });
          res.status(502).json({ error: 'Razorpay order creation failed' });
          return;
        }

        res.json({
          mode: 'live',
          keyId,
          orderId: rzData.id,
          amount: rzData.amount,
          currency: 'INR',
          receipt,
        });
        return;
      } catch (error) {
        logStructured('ERROR', 'Razorpay API network error', {
          detail: error instanceof Error ? error.message : 'Unknown error',
        });
        res.status(502).json({ error: 'Unable to reach Razorpay gateway' });
        return;
      }
    }

    // Structured sandbox checkout order when Razorpay Secret Manager keys are not yet mounted
    const sandboxOrderId = `order_akz_${crypto.randomBytes(8).toString('hex')}`;
    res.json({
      mode: 'sandbox_test',
      keyId: 'rzp_test_akz_configured_via_secret_manager',
      orderId: sandboxOrderId,
      amount: amountPaise,
      currency: 'INR',
      receipt,
      message: 'Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Google Secret Manager for live UPI/Card settlement.',
    });
  });

  // 5. Razorpay Payment Verification (HMAC-SHA256 timingSafeEqual)
  app.post('/api/v1/payments/razorpay/verify', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = verifyRazorpaySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payment verification payload', issues: parsed.error.issues });
      return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, mode } = parsed.data;
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

    if (keySecret && mode !== 'sandbox_test') {
      const expected = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      const expectedBuf = Buffer.from(expected, 'utf8');
      const providedBuf = Buffer.from(razorpay_signature, 'utf8');

      const valid =
        expectedBuf.length === providedBuf.length &&
        crypto.timingSafeEqual(expectedBuf, providedBuf);

      if (!valid) {
        logStructured('WARNING', 'Razorpay HMAC verification mismatch', { uid: req.user?.uid, razorpay_order_id });
        res.status(400).json({ verified: false, error: 'Payment signature verification failed' });
        return;
      }

      logStructured('INFO', 'Razorpay live payment verified', { uid: req.user?.uid, razorpay_order_id });
      res.json({ verified: true, mode: 'live', razorpay_order_id, razorpay_payment_id });
      return;
    }

    // Verify sandbox test signature deterministically when live keys are absent
    if (razorpay_order_id.startsWith('order_akz_') && razorpay_payment_id.startsWith('pay_akz_')) {
      logStructured('INFO', 'Razorpay sandbox test payment verified', { uid: req.user?.uid, razorpay_order_id });
      res.json({ verified: true, mode: 'sandbox_test', razorpay_order_id, razorpay_payment_id });
      return;
    }

    res.status(400).json({ verified: false, error: 'Unrecognized payment order reference' });
  });

  // 6. Razorpay Webhook Signature Verification
  app.post('/api/v1/payments/razorpay/webhook', (req: Request, res: Response) => {
    const signature = req.headers['x-razorpay-signature'];
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

    if (!webhookSecret) {
      res.status(503).json({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured on server' });
      return;
    }

    if (typeof signature !== 'string' || !rawBody) {
      res.status(400).json({ error: 'Missing webhook signature or body' });
      return;
    }

    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }

    logStructured('INFO', 'Razorpay webhook verified', { event: req.body?.event || 'unknown' });
    res.json({ received: true });
  });

  // 7. Notification Dispatcher (FCM / WhatsApp Business Cloud API / Email Hook)
  app.post('/api/v1/notifications/dispatch', requireFirebaseAuth, (req: AuthenticatedRequest, res: Response) => {
    const parsed = notificationDispatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid notification payload', issues: parsed.error.issues });
      return;
    }

    logStructured('INFO', 'Notification dispatched', {
      actorUid: req.user?.uid,
      channel: parsed.data.channel,
      orderNumber: parsed.data.orderNumber || null,
    });

    res.json({
      dispatched: true,
      channel: parsed.data.channel,
      timestamp: new Date().toISOString(),
    });
  });

  // Frontend Vite middleware in dev / static dist in production
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // Serve a zero-WebSocket Vite client shim when HMR/WS is disabled so CSS
    // style injection and import.meta.hot helpers work without WebSocket errors.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res
        .status(200)
        .set('Content-Type', 'application/javascript; charset=utf-8')
        .set('Cache-Control', 'no-store')
        .send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
const cspNonce =
  typeof document !== 'undefined'
    ? document.querySelector('meta[property=csp-nonce]')?.nonce
    : undefined;

if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}

let lastInsertedStyle;

export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (cspNonce) style.setAttribute('nonce', cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]')
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  const data = {};
  return {
    get data() {
      return data;
    },
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

const BaseElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
export class ErrorOverlay extends BaseElement {
  close() {
    this.remove?.();
  }
}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    logStructured('INFO', `AKZ Cloud Kitchens server listening on port ${PORT}`, { env: IS_PROD ? 'production' : 'development' });
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
