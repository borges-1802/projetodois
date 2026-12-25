import { z } from "zod";

const ENDPOINT =
  /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)\/[A-Za-z0-9._~%:/?&=+-]+$/;

export const endpointSchema = z.string().max(1000).regex(ENDPOINT);

// Formato de PushSubscription.toJSON(). Campos a mais (expirationTime, user_id) são descartados.
export const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});
