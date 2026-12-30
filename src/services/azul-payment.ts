import { createHmac, timingSafeEqual } from 'node:crypto';
import { ENV } from '../config/env.js';
import { Payment } from '../models/payment.entity.js';

const requestHashFields = [
  'MerchantId',
  'MerchantName',
  'MerchantType',
  'CurrencyCode',
  'OrderNumber',
  'Amount',
  'ITBIS',
  'ApprovedUrl',
  'DeclinedUrl',
  'CancelUrl',
  'UseCustomField1',
  'CustomField1Label',
  'CustomField1Value',
  'UseCustomField2',
  'CustomField2Label',
  'CustomField2Value'
] as const;

const responseHashFields = [
  'OrderNumber',
  'Amount',
  'AuthorizationCode',
  'DateTime',
  'ResponseCode',
  'IsoCode',
  'ResponseMessage',
  'ErrorDescription',
  'RRN'
] as const;

export interface AzulPaymentPage {
  url: string;
  fields: Record<string, string>;
}

function hmacSha512(key: string, value: string | Buffer): string {
  return createHmac('sha512', key).update(value).digest('hex');
}

export function isAzulConfigured(): boolean {
  return Boolean(
    ENV.azulMerchantId
    && ENV.azulMerchantName
    && ENV.azulMerchantType
    && ENV.azulAuthKey
    && ENV.azulCurrencyCode
    && ENV.azulApplicationCurrency
    && ENV.publicApiUrl
  );
}

export function buildAzulPaymentPage(payment: Payment): AzulPaymentPage {
  if (!isAzulConfigured()) throw new Error('AZUL payment configuration is incomplete');
  if (!payment.providerReference || !/^[A-Za-z0-9]{1,15}$/.test(payment.providerReference)) {
    throw new Error('AZUL order number is missing or invalid');
  }
  if (!Number.isSafeInteger(payment.amount) || payment.amount <= 0 || payment.amount > 999_999_999_999) {
    throw new Error('AZUL payment amount is outside the supported range');
  }
  if (payment.currency.toLowerCase() !== ENV.azulApplicationCurrency) {
    throw new Error('The configured application currency does not match the AZUL merchant currency');
  }

  const apiUrl = new URL(ENV.publicApiUrl);
  if (apiUrl.protocol !== 'https:' && ENV.nodeEnv === 'production') {
    throw new Error('AZUL return URL must use HTTPS in production');
  }
  const returnUrl = new URL('/api/payments/azul/return', apiUrl).toString();
  const cancelUrl = new URL(
    `/api/payments/azul/cancel/${encodeURIComponent(payment.id)}`,
    apiUrl
  ).toString();
  const fields: Record<string, string> = {
    TrxType: 'Sale',
    MerchantId: ENV.azulMerchantId,
    MerchantName: ENV.azulMerchantName,
    MerchantType: ENV.azulMerchantType,
    CurrencyCode: ENV.azulCurrencyCode,
    OrderNumber: payment.providerReference,
    Amount: String(payment.amount),
    ITBIS: '000',
    ApprovedUrl: returnUrl,
    DeclinedUrl: returnUrl,
    CancelUrl: cancelUrl,
    UseCustomField1: '0',
    CustomField1Label: '',
    CustomField1Value: '',
    UseCustomField2: '0',
    CustomField2Label: '',
    CustomField2Value: '',
    ShowTransactionResult: '1',
    Locale: 'ES'
  };

  const signedValue = requestHashFields.map(field => fields[field] ?? '').join('') + ENV.azulAuthKey;
  fields.AuthHash = hmacSha512(ENV.azulAuthKey, signedValue);

  return {
    url: ENV.azulEnvironment === 'live'
      ? 'https://pagos.azul.com.do/PaymentPage/Default.aspx'
      : 'https://pruebas.azul.com.do/PaymentPage/',
    fields
  };
}

export function verifyAzulPaymentPageResponse(
  params: Record<string, string | undefined>,
  authKey = ENV.azulAuthKey
): boolean {
  const received = params.AuthHash?.trim().toLowerCase() || '';
  if (!authKey || !/^[a-f0-9]{128}$/.test(received)) return false;
  if (!responseHashFields.every(field => params[field] !== undefined)) return false;

  const signedValue = responseHashFields.map(field => params[field] ?? '').join('') + authKey;
  const expected = hmacSha512(authKey, Buffer.from(signedValue, 'utf16le'));
  return timingSafeEqual(Buffer.from(received, 'hex'), Buffer.from(expected, 'hex'));
}
