import {after} from 'next/server';
import {receiveWebhook, syncParcel} from '@/lib/parcels';
import {integrationHeader, validSignature} from '@/lib/pathao';

export const maxDuration = 30;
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
    const id = await receiveWebhook(data);
    // The webhook leaves out the COD fee, so Pathao is asked for it once it has its answer.
    if (id) after(() => syncParcel(id).catch(e => console.error('pathao sync', e instanceof Error ? e.message : e)));
    return reply(202, id ? 'Saved' : 'Not our parcel');
  } catch (e) {
    console.error('pathao webhook', e instanceof Error ? e.message : e);
    return reply(500, 'Try again');
  }
}
