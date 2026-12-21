import Link from 'next/link';
import AppShell from '@/components/AppShell';
import StaffPerformanceTable from '@/components/StaffPerformanceTable';
import {requireUser} from '@/lib/auth';
import {currentMonth,monthBounds} from '@/lib/domain';
import {staffPerformance} from '@/lib/performance';

/** Section for image 1: Staff Performance Chart (Monthly). */
export default async function Performance({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
  const user=await requireUser();const q=await searchParams;
  const month=/^\d{4}-\d{2}$/.test(q.month||'')?q.month!:currentMonth();
  const {start,end}=monthBounds(month);
  // Staff only ever see their own row.
  const rows=await staffPerformance(start,end,user.role==='staff'?user.id:undefined);
  return <AppShell user={user}><div className="section-title"><h1>Staff Performance Chart (Monthly)</h1><Link className="btn secondary" href={`/staff-sheet?month=${month}`}>Staff Sheet</Link></div>
    <form className="filters"><input type="month" name="month" defaultValue={month}/><button className="btn">দেখুন</button></form>
    <StaffPerformanceTable rows={rows} month={month}/>
    <p className="muted">Received Calls আসে কল লগ থেকে। Confirmed Order হলো ওই মাসে স্টাফের নেওয়া সব অর্ডার। কমিশন শুধু Delivered অর্ডারে যোগ হয়, আর Returned বা Cancelled করলে বাদ যায়। কমিশন রেট বদলাতে হয় &quot;স্টাফ&quot; পেজ থেকে। স্টাফের নামে ক্লিক করলে তার শিট খুলবে।</p>
  </AppShell>;
}
