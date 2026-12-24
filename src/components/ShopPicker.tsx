'use client';
import {useState} from 'react';

type Option = {id: string; name: string};
/** Main category (shop) with the sub-categories that belong to it. */
export default function ShopPicker({shops, subcategories, shop, subcategory}: {shops: Option[]; subcategories: (Option & {shop_id: string})[]; shop: string; subcategory: string}) {
  const [picked, setPicked] = useState(shop);
  const subs = subcategories.filter(s => s.shop_id === picked);
  return <>
    <div className="field"><label>দোকান / মেইন ক্যাটাগরি *</label><select name="shop_id" required value={picked} onChange={e => setPicked(e.target.value)}><option value="">দোকান নির্বাচন করুন</option>{shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    {subs.length > 0 && <div className="field"><label>সাব-স্টোর (কোন স্টোর থেকে যাবে)</label><select name="subcategory_id" key={picked} defaultValue={subs.some(s => s.id === subcategory) ? subcategory : ''}><option value="">সাব-স্টোর বেছে নিন</option>{subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
  </>;
}
