'use client';
import {useState} from 'react';

type Option = {id: string; name: string};
/** Shop with the sub-shops that belong to it. The sub-shop field always shows, so nobody has to guess where it is. */
export default function ShopPicker({shops, subcategories, shop, subcategory}: {shops: Option[]; subcategories: (Option & {shop_id: string})[]; shop: string; subcategory: string}) {
  const [picked, setPicked] = useState(shop);
  const subs = subcategories.filter(s => s.shop_id === picked);
  const empty = !picked ? 'আগে দোকান বেছে নিন' : subs.length ? 'সাব-দোকান বেছে নিন' : 'এই দোকানের সাব-দোকান নেই';
  return <>
    <div className="field"><label>দোকান *</label><select name="shop_id" required value={picked} onChange={e => setPicked(e.target.value)}><option value="">দোকান নির্বাচন করুন</option>{shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    <div className="field"><label>সাব-দোকান (কোন স্টোর থেকে যাবে)</label><select name="subcategory_id" key={picked} disabled={!subs.length} defaultValue={subs.some(s => s.id === subcategory) ? subcategory : ''}><option value="">{empty}</option>{subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
  </>;
}
