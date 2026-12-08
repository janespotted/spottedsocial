export interface PendingPerson { phone: string; name: string; source: string; requested_at: string }
export interface PendingPage { rows: PendingPerson[]; total: number }
export interface Approval { phone: string; status: 'approved' | 'already_approved' | 'already_member' }
export function normalizePhone(raw: string): string | null {
  if (/[^\d\s()+.\-]/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  const phone = raw.trim().startsWith('+') ? `+${digits}` : digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith('1') ? `+${digits}` : '';
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}
export function displayPhone(phone: string) { return /^\+1\d{10}$/.test(phone) ? `(${phone.slice(2,5)}) ${phone.slice(5,8)}-${phone.slice(8)}` : phone; }
export function approvalMessage(result: Approval) {
  if (!result || !['approved','already_approved','already_member'].includes(result.status)) throw new Error('Approval wasn’t confirmed. Retry the same number.');
  return result.status === 'already_member' ? `${displayPhone(result.phone)} is already on Spotted.` : result.status === 'already_approved' ? `${displayPhone(result.phone)} already has access.` : `${displayPhone(result.phone)} is approved. They can join now.`;
}
