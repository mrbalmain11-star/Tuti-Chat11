import { stagingBackend } from './stagingBackend';

export type AdminIdentity = {
  userId: string;
  name: string;
  normalId: number;
  specialId: string | null;
  avatarUrl: string | null;
};

export async function findAdminIdentity(code: string, section: 'staff.manage' | 'ids.manage') {
  if (!/^[1-9][0-9]{1,9}$/.test(code)) throw new Error('أدخل رقم الحساب الرئيسي أو المميز');
  if (!stagingBackend) throw new Error('تعذر الاتصال بالخادم');
  const { data, error } = await stagingBackend.rpc('admin_find_identity', { p_code: code, p_section: section });
  if (error) throw new Error('تعذر البحث عن الحساب. تحقق من الاتصال والصلاحيات.');
  if (!data) throw new Error('ما لكينا حساب بهذا الـID');
  return data as AdminIdentity;
}
