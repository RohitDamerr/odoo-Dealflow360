import { useState, useEffect } from 'react';
import billingApi from '../../../api/billing.api';

export default function InvoiceList() {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [retrying, setRetrying] = useState(null);

  useEffect(() => {
    loadInvoices();
  }, [filter]);

  const loadInvoices = async () => {
    try {
      setLoading(true);
      const params = filter !== 'all' ? { status: filter } : {};
      const data = await billingApi.getInvoices(params);
      setInvoices(data.invoices || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load invoices');
    } finally {
      setLoading(false);
    }
  };

  const handleRetryPayment = async (invoiceId) => {
    if (!confirm('Retry payment for this invoice?')) return;

    try {
      setRetrying(invoiceId);
      await billingApi.retryPayment(invoiceId);
      alert('Payment processed successfully!');
      loadInvoices();
    } catch (err) {
      alert(err.response?.data?.message || 'Payment failed');
    } finally {
      setRetrying(null);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(amount);
  };

  const getStatusBadge = (status) => {
    return <span className={`invoice-status ${status}`}>{status.toUpperCase()}</span>;
  };

  if (loading) {
    return (
      <div className="loading-spinner">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="invoices-page">
      <h1>Invoices</h1>

      {error && <div className="error-message">{error}</div>}

      <div style={{ marginBottom: '2rem', display: 'flex', gap: '1rem' }}>
        <button
          onClick={() => setFilter('all')}
          style={{
            padding: '0.625rem 1.25rem',
            background: filter === 'all' ? 'var(--primary)' : 'var(--surface)',
            color: filter === 'all' ? 'white' : 'var(--text)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            fontSize: '0.9375rem',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          All
        </button>
        <button
          onClick={() => setFilter('paid')}
          style={{
            padding: '0.625rem 1.25rem',
            background: filter === 'paid' ? 'var(--primary)' : 'var(--surface)',
            color: filter === 'paid' ? 'white' : 'var(--text)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            fontSize: '0.9375rem',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Paid
        </button>
        <button
          onClick={() => setFilter('pending')}
          style={{
            padding: '0.625rem 1.25rem',
            background: filter === 'pending' ? 'var(--primary)' : 'var(--surface)',
            color: filter === 'pending' ? 'white' : 'var(--text)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            fontSize: '0.9375rem',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Pending
        </button>
        <button
          onClick={() => setFilter('failed')}
          style={{
            padding: '0.625rem 1.25rem',
            background: filter === 'failed' ? 'var(--primary)' : 'var(--surface)',
            color: filter === 'failed' ? 'white' : 'var(--text)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-control)',
            fontSize: '0.9375rem',
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          Failed
        </button>
      </div>

      {invoices.length === 0 ? (
        <div className="invoice-table">
          <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            No invoices found
          </div>
        </div>
      ) : (
        <div className="invoice-table">
          <table>
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Due Date</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td style={{ fontWeight: 600 }}>{invoice.invoiceNumber}</td>
                  <td>{formatDate(invoice.createdAt)}</td>
                  <td>{formatDate(invoice.dueDate)}</td>
                  <td style={{ fontWeight: 600 }}>{formatCurrency(invoice.total)}</td>
                  <td>{getStatusBadge(invoice.status)}</td>
                  <td>
                    <div className="invoice-actions">
                      {invoice.status === 'failed' && (
                        <button
                          onClick={() => handleRetryPayment(invoice.id)}
                          disabled={retrying === invoice.id}
                        >
                          {retrying === invoice.id ? 'Retrying...' : 'Retry Payment'}
                        </button>
                      )}
                      <button onClick={() => alert('Download feature coming soon')}>
                        Download
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
