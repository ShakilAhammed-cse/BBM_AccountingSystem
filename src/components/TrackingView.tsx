import {Card, Chip} from '@/components/ui';
import {taka} from '@/lib/domain';
import {STEPS, TONE_CHIP, dhakaDateTime, eventMeta} from '@/lib/pathao-meta';
import type {Parcel, ParcelEvent} from '@/lib/parcels';

/** The tracking screen, in English, for both the shop and the customer. `events` is newest first. */
export default function TrackingView({parcel, events}: {parcel: Parcel; events: ParcelEvent[]}) {
  const now = eventMeta(parcel.status), tone = now.tone ?? 'normal';
  const delivered = parcel.status === 'delivered';
  const reached = delivered ? 5 : Math.min(4, Math.max(1, ...events.map(e => eventMeta(e.event).step ?? 0)));
  const at = (step: number) => events.findLast(e => eventMeta(e.event).step === step)?.happened_at;
  const stopped = tone === 'danger';
  const tel = parcel.rider_phone.replace(/[^\d+]/g, '');

  return <div lang="en" className="space-y-4">
    <Card className="p-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm text-slate-600">Consignment ID</p><p className="font-mono text-lg font-bold text-slate-900">{parcel.consignment_id}</p></div>
        <Chip className={`!px-4 !py-1.5 !text-base ${TONE_CHIP[tone]}`}>{now.label}</Chip>
      </div>
      <ol className="grid gap-0 sm:grid-cols-5">{STEPS.map((s, i) => {
        const done = i < reached, current = i === reached - 1, time = done ? at(i + 1) : undefined;
        const color = current && stopped ? 'bg-rose-600' : 'bg-emerald-600';
        return <li key={s.title} aria-current={current ? 'step' : undefined} className="relative flex gap-3 pb-5 last:pb-0 sm:flex-col sm:items-center sm:gap-2 sm:pb-0 sm:text-center">
          {i > 0 && <span aria-hidden className={`absolute right-1/2 top-4 hidden h-1 w-full sm:block ${done ? 'bg-emerald-600' : 'bg-slate-200'}`}/>}
          {i < STEPS.length - 1 && <span aria-hidden className={`absolute left-4 top-9 h-[calc(100%-2.25rem)] w-1 -translate-x-1/2 sm:hidden ${i + 1 < reached ? 'bg-emerald-600' : 'bg-slate-200'}`}/>}
          <span className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? `${color} text-white` : 'border-2 border-slate-300 bg-white text-slate-600'}`}>{done ? (current && stopped ? '!' : '✓') : i + 1}</span>
          <span className="min-w-0 sm:px-1"><b className={`block text-base ${done ? 'text-slate-900' : 'text-slate-600'}`}>{s.title}</b><span className="block text-sm text-slate-600">{s.text}</span>{time && <span className="block text-sm font-semibold text-emerald-800">{dhakaDateTime(time)}</span>}</span>
        </li>;
      })}</ol>
    </Card>

    <div className="grid gap-4 sm:grid-cols-2">
      <Card className="p-5"><h2 className="text-sm font-bold text-slate-600">Delivery Rider</h2>
        {parcel.rider_name || parcel.rider_phone ? <div className="mt-2 flex flex-wrap items-center justify-between gap-3"><div><p className="text-lg font-bold text-slate-900">{parcel.rider_name || 'Rider'}</p><p className="text-base text-slate-700">{parcel.rider_phone}</p></div>
          {tel && <a href={`tel:${tel}`} className="btn">📞 Call</a>}</div> : <p className="mt-2 text-lg font-semibold text-slate-600">Not assigned yet</p>}</Card>
      <Card className="p-5"><h2 className="text-sm font-bold text-slate-600">Cash on Delivery (COD)</h2>
        <p className="mt-2 text-2xl font-extrabold text-slate-900">{taka(parcel.cod)}</p><p className="text-sm text-slate-600">{parcel.cod ? (delivered ? 'Total amount for this parcel' : 'To be paid to the rider') : 'Nothing to pay'}</p></Card>
    </div>

    <Card className="p-5"><h2 className="mb-4 text-lg font-bold text-slate-900">Tracking History</h2>
      <ol className="space-y-4">{events.map((e, i) => {
        const m = eventMeta(e.event), dot = {normal: 'bg-sky-500', success: 'bg-emerald-600', warning: 'bg-amber-500', danger: 'bg-rose-600'}[m.tone ?? 'normal'];
        return <li key={String(e.id)} className="flex gap-3"><span aria-hidden className={`mt-2 h-3 w-3 shrink-0 rounded-full ${dot}`}/>
          <div><p className={i ? 'text-base text-slate-800' : 'text-base font-bold text-slate-900'}>{m.tone && m.tone !== 'success' ? <Chip className={TONE_CHIP[m.tone]}>{m.label}</Chip> : m.label}</p>
            {e.message && <p className="text-sm text-slate-700">{e.message}</p>}<time dateTime={new Date(e.happened_at).toISOString()} className="text-sm text-slate-600">{dhakaDateTime(e.happened_at)}</time></div></li>;
      })}</ol></Card>
  </div>;
}
