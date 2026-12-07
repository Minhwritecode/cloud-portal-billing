import type { Locale } from './i18n';

export function formatMoney(
  amountVnd: number,
  currency: 'VND' | 'USD' = 'VND',
  usdExchangeRate = 25400
): string {
  if (currency === 'USD') {
    const usd = amountVnd / usdExchangeRate;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: usd < 10 ? 2 : 0,
      maximumFractionDigits: usd < 10 ? 2 : 0,
    }).format(usd);
  }

  return `${new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: 0,
  }).format(Math.round(amountVnd))} ₫`;
}

export function formatShortDate(iso: string, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDateOnly(iso: string, locale: Locale): string {
  try {
    return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
