import {NextResponse} from 'next/server';
import {currentUser} from '@/lib/auth';
import {sql} from '@/lib/db';
import {buildTemplateWorkbook, makeExcelResponse} from '@/lib/excel';

export async function GET() {
  const user = await currentUser();
  if (!user || user.role === 'staff') return NextResponse.json({error: 'Unauthorized'}, {status: 403});
  const owner = user.role === 'owner';
  const staff = await sql`SELECT name, role, phone, job_title, monthly_salary, commission_type, commission_rate FROM users WHERE active AND role IN ('admin', 'staff') ORDER BY name LIMIT 40`;
  const bytes = await buildTemplateWorkbook(staff.map((s: any) => ({
    name: s.name, role: s.job_title || s.role, phone: s.phone ?? '', salary: owner ? Number(s.monthly_salary) / 100 : 0,
    commission: s.commission_type === 'fixed' ? Number(s.commission_rate) / 100 : 0,
  })));
  return makeExcelResponse(bytes, 'daily-ledger-template.xlsx', 'দৈনিক-হিসাব-খাতা.xlsx');
}
