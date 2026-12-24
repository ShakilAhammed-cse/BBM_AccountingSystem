import {receiveWebhook} from '@/lib/parcels';
import {integrationHeader, validSignature} from '@/lib/pathao';

const reply = (status: number, message: string) => Response.json({message}, {status, headers: integrationHeader()});

/** Pathao posts every parcel update here. It must get a 202 within 10 seconds. */
export async function POST(req: Request) {
  const body = await req.text();
  if (body.length > 20000) return reply(413, 'Too large');
  let data: any;
  try { data = JSON.parse(body); } catch { return reply(400, 'Invalid JSON'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400, 'Invalid payload');
  // Pathao's first check may come without a signature. Nothing is read or saved for it.
  if (data.event === 'webhook_integration') return reply(202, 'Webhook accepted');
  if (!validSignature(req.headers.get('x-pathao-signature'))) return reply(401, 'Invalid signature');
  try {
    return reply(202, (await receiveWebhook(data)) ? 'Saved' : 'Not our parcel');
  } catch (e) {
    console.error('pathao webhook', e instanceof Error ? e.message : e);
    return reply(500, 'Try again');
  }
}
