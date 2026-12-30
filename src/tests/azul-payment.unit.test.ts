import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { ENV } from '../config/env.js';
import { Payment } from '../models/payment.entity.js';
import { buildAzulPaymentPage, verifyAzulPaymentPageResponse } from '../services/azul-payment.js';

test('AZUL hosted checkout signs the amount, order and callback fields', () => {
  const previous = {
    azulEnvironment: ENV.azulEnvironment,
    azulMerchantId: ENV.azulMerchantId,
    azulMerchantName: ENV.azulMerchantName,
    azulMerchantType: ENV.azulMerchantType,
    azulAuthKey: ENV.azulAuthKey,
    azulCurrencyCode: ENV.azulCurrencyCode,
    azulApplicationCurrency: ENV.azulApplicationCurrency,
    publicApiUrl: ENV.publicApiUrl
  };
  Object.assign(ENV, {
    azulEnvironment: 'test',
    azulMerchantId: '12345678901',
    azulMerchantName: 'Test Merchant',
    azulMerchantType: 'ECommerce',
    azulAuthKey: 'unit-test-auth-key',
    azulCurrencyCode: '$',
    azulApplicationCurrency: 'usd',
    publicApiUrl: 'https://api.example.test'
  });

  try {
    const payment = Object.assign(new Payment(), {
      id: 'payment-id',
      amount: 1250,
      currency: 'usd',
      providerReference: 'A1B2C3D4E5F6A7B'
    });
    const page = buildAzulPaymentPage(payment);
    const signedFields = [
      'MerchantId', 'MerchantName', 'MerchantType', 'CurrencyCode', 'OrderNumber', 'Amount',
      'ITBIS', 'ApprovedUrl', 'DeclinedUrl', 'CancelUrl', 'UseCustomField1', 'CustomField1Label',
      'CustomField1Value', 'UseCustomField2', 'CustomField2Label', 'CustomField2Value'
    ];
    const message = signedFields.map(field => page.fields[field] || '').join('') + ENV.azulAuthKey;
    const expectedHash = createHmac('sha512', ENV.azulAuthKey).update(message).digest('hex');
    assert.equal(page.url, 'https://pruebas.azul.com.do/PaymentPage/');
    assert.equal(page.fields.Amount, '1250');
    assert.equal(page.fields.OrderNumber, payment.providerReference);
    assert.equal(page.fields.AuthHash, expectedHash);
    assert.equal(page.fields.ApprovedUrl, 'https://api.example.test/api/payments/azul/return');
  } finally {
    Object.assign(ENV, previous);
  }
});

test('AZUL response validation accepts its signed response and rejects tampering', () => {
  const authKey = 'unit-test-auth-key';
  const params: Record<string, string> = {
    OrderNumber: 'A1B2C3D4E5F6A7B',
    Amount: '1250',
    AuthorizationCode: 'OK0190',
    DateTime: '20261230120000',
    ResponseCode: 'ISO8583',
    IsoCode: '00',
    ResponseMessage: 'APROBADA',
    ErrorDescription: '',
    RRN: '2026123012000044297821'
  };
  const message = [
    params.OrderNumber,
    params.Amount,
    params.AuthorizationCode,
    params.DateTime,
    params.ResponseCode,
    params.IsoCode,
    params.ResponseMessage,
    params.ErrorDescription,
    params.RRN,
    authKey
  ].join('');
  params.AuthHash = createHmac('sha512', authKey)
    .update(Buffer.from(message, 'utf16le'))
    .digest('hex');

  assert.equal(verifyAzulPaymentPageResponse(params, authKey), true);
  assert.equal(verifyAzulPaymentPageResponse({ ...params, Amount: '1251' }, authKey), false);
  assert.equal(verifyAzulPaymentPageResponse({ ...params, AuthHash: 'invalid' }, authKey), false);
});
