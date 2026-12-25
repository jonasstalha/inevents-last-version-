import { collection, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebaseConfig';
import { createInvoicePdf } from './pdfService';
import { Order, Invoice } from '../models/types';
import { getOrderById } from './orderService';

const CURRENCY = 'MAD';

const formatCurrency = (value: number) => Number(value.toFixed(2));

const generateInvoiceNumber = (): string => {
  const prefix = 'INV';
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 7).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
};

export async function getInvoiceByOrderId(orderId: string): Promise<Invoice | null> {
  const invoiceRef = doc(db, 'invoices', orderId);
  const invoiceSnap = await getDoc(invoiceRef);
  if (!invoiceSnap.exists()) return null;
  return { ...(invoiceSnap.data() as Invoice), id: invoiceSnap.id };
}

export async function uploadInvoicePdfFile(invoiceId: string, localUri: string): Promise<string> {
  const fileResponse = await fetch(localUri);
  const fileBlob = await fileResponse.blob();
  const storageRef = ref(storage, `invoices/${invoiceId}.pdf`);
  await uploadBytes(storageRef, fileBlob, { contentType: 'application/pdf' });
  return getDownloadURL(storageRef);
}

export async function createInvoiceForOrder(order: Order): Promise<Invoice> {
  const orderRef = doc(db, 'orders', order.id);
  const orderSnapshot = await getDoc(orderRef);
  if (!orderSnapshot.exists()) {
    throw new Error('Cannot create an invoice for an order that no longer exists');
  }

  const orderData = orderSnapshot.data();
  if (orderData.status !== 'completed') {
    throw new Error('An invoice can only be created after the order is completed');
  }

  const rawTotal =
    orderData.counterOfferPrice ??
    orderData.price ??
    orderData.totalPrice ??
    orderData.clientPrice ??
    orderData.budget ??
    0;
  const total = formatCurrency(Number(rawTotal) || 0);
  const invoiceOrder = {
    ...order,
    ...orderData,
    id: order.id,
    totalPrice: total,
    createdAt: order.createdAt,
  } as Order;

  const existing = await getInvoiceByOrderId(order.id);
  if (existing?.pdfUrl && existing.total === total) {
    await updateOrderInvoiceReference(order.id, existing.id, existing.pdfUrl);
    return existing;
  }

  const invoiceRef = doc(db, 'invoices', order.id);
  const invoiceNumber = existing?.invoiceNumber || generateInvoiceNumber();

  const invoice: Invoice = {
    id: invoiceRef.id,
    orderId: order.id,
    clientId: orderData.clientId,
    artistId: orderData.artistId,
    invoiceNumber,
    subtotal: total,
    taxes: 0,
    total,
    currency: CURRENCY,
    pdfUrl: '',
    createdAt: getInvoiceDate(existing?.createdAt),
  };

  if (existing) {
    await updateDoc(invoiceRef, {
      clientId: invoice.clientId,
      artistId: invoice.artistId,
      invoiceNumber: invoice.invoiceNumber,
      subtotal: invoice.subtotal,
      taxes: invoice.taxes,
      total: invoice.total,
      currency: invoice.currency,
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(invoiceRef, {
      ...invoice,
      createdAt: serverTimestamp(),
    });
  }

  const htmlFileUri = await createInvoicePdf(invoiceOrder, invoice);
  const pdfUrl = await uploadInvoicePdfFile(invoiceRef.id, htmlFileUri);

  await updateDoc(invoiceRef, {
    pdfUrl,
    updatedAt: serverTimestamp(),
  });

  await updateOrderInvoiceReference(order.id, invoiceRef.id, pdfUrl);

  return { ...invoice, pdfUrl };
}

function getInvoiceDate(value?: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  return new Date().toISOString();
}

async function updateOrderInvoiceReference(orderId: string, invoiceId: string, pdfUrl: string) {
  const orderRef = doc(db, 'orders', orderId);
  await updateDoc(orderRef, {
    invoiceId,
    invoiceUrl: pdfUrl,
    invoicePdfUrl: pdfUrl,
    updatedAt: serverTimestamp(),
  });
}
