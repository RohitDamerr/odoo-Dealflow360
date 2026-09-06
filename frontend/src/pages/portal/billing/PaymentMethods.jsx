import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import billingApi from '../../../api/billing.api';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || 'pk_test_placeholder');

function AddPaymentMethodForm({ onSuccess, onCancel, autoSubscribe }) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [isDefault, setIsDefault] = useState(true);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!stripe || !elements) {
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const cardElement = elements.getElement(CardElement);
      
      const { error: stripeError, paymentMethod } = await stripe.createPaymentMethod({
        type: 'card',
        card: cardElement,
      });

      if (stripeError) {
        setError(stripeError.message);
        setLoading(false);
        return;
      }

      // Add payment method to backend
      await billingApi.addPaymentMethod(paymentMethod.id, isDefault);

      // If auto-subscribing, create subscription
      if (autoSubscribe && autoSubscribe.planId) {
        await billingApi.createSubscription(
          autoSubscribe.planId,
          autoSubscribe.billingCycle,
          paymentMethod.id
        );
      }

      alert('Payment method added successfully!');
      onSuccess();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to add payment method');
      setLoading(false);
    }
  };

  const cardElementOptions = {
    style: {
      base: {
        fontSize: '16px',
        color: '#1b1c19',
        fontFamily: '"Inter", "Segoe UI", system-ui, -apple-system, sans-serif',
        '::placeholder': {
          color: '#434842',
        },
      },
      invalid: {
        color: '#9e2a2b',
      },
    },
  };

  return (
    <form onSubmit={handleSubmit} className="stripe-form">
      <h2 style={{ color: 'var(--brown)', marginBottom: '1.5rem' }}>Add Payment Method</h2>

      {error && <div className="error-message">{error}</div>}

      <div className="form-group">
        <label>Card Details</label>
        <CardElement options={cardElementOptions} />
      </div>

      <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input
          type="checkbox"
          id="isDefault"
          checked={isDefault}
          onChange={(e) => setIsDefault(e.target.checked)}
          style={{ width: '18px', height: '18px', cursor: 'pointer' }}
        />
        <label htmlFor="isDefault" style={{ margin: 0, cursor: 'pointer' }}>
          Set as default payment method
        </label>
      </div>

      <div className="form-actions">
        <button type="submit" className="submit-btn" disabled={!stripe || loading}>
          {loading ? 'Processing...' : autoSubscribe ? 'Subscribe' : 'Add Payment Method'}
        </button>
        <button type="button" className="cancel-btn" onClick={onCancel} disabled={loading}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function PaymentMethods() {
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const autoSubscribe = location.state?.planId ? {
    planId: location.state.planId,
    billingCycle: location.state.billingCycle
  } : null;

  useEffect(() => {
    loadPaymentMethods();
    
    // If coming from plan selection, show add form immediately
    if (autoSubscribe) {
      setShowAddForm(true);
    }
  }, []);

  const loadPaymentMethods = async () => {
    try {
      setLoading(true);
      const data = await billingApi.getPaymentMethods();
      setPaymentMethods(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load payment methods');
    } finally {
      setLoading(false);
    }
  };

  const handleSetDefault = async (paymentMethodId) => {
    try {
      await billingApi.setDefaultPaymentMethod(paymentMethodId);
      loadPaymentMethods();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to set default payment method');
    }
  };

  const handleDelete = async (paymentMethodId) => {
    if (!confirm('Delete this payment method?')) return;

    try {
      await billingApi.deletePaymentMethod(paymentMethodId);
      loadPaymentMethods();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete payment method');
    }
  };

  const handleAddSuccess = () => {
    setShowAddForm(false);
    loadPaymentMethods();
    
    if (autoSubscribe) {
      navigate('/portal/billing');
    }
  };

  const handleCancel = () => {
    setShowAddForm(false);
    
    if (autoSubscribe) {
      navigate('/portal/billing/plans');
    }
  };

  if (loading && !showAddForm) {
    return (
      <div className="loading-spinner">
        <div className="spinner"></div>
      </div>
    );
  }

  return (
    <div className="payment-methods-page">
      <h1>Payment Methods</h1>

      {error && <div className="error-message">{error}</div>}

      {!showAddForm && (
        <>
          {paymentMethods.length === 0 ? (
            <div style={{ 
              background: 'var(--surface)', 
              border: '1px solid var(--border)', 
              borderRadius: 'var(--radius-card)', 
              padding: '3rem', 
              textAlign: 'center',
              marginBottom: '2rem'
            }}>
              <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
                No payment methods added yet
              </p>
              <button
                onClick={() => setShowAddForm(true)}
                className="add-payment-method-btn"
                style={{ width: 'auto', padding: '0.875rem 2rem' }}
              >
                <span className="material-symbols-outlined">add</span>
                Add Payment Method
              </button>
            </div>
          ) : (
            <>
              {paymentMethods.map((pm) => (
                <div key={pm.id} className={`payment-method-card ${pm.isDefault ? 'default' : ''}`}>
                  <div className="card-info">
                    <div className="card-icon">{pm.cardBrand?.toUpperCase() || 'CARD'}</div>
                    <div className="card-details">
                      <h3>
                        {pm.cardBrand || 'Card'} •••• {pm.cardLast4}
                        {pm.isDefault && (
                          <span style={{ 
                            marginLeft: '0.75rem',
                            padding: '0.25rem 0.625rem',
                            background: 'var(--gold)',
                            color: 'white',
                            borderRadius: 'var(--radius-pill)',
                            fontSize: '0.75rem',
                            fontWeight: 700
                          }}>
                            DEFAULT
                          </span>
                        )}
                      </h3>
                      <p className="card-number">
                        Expires {pm.cardExpMonth?.toString().padStart(2, '0')}/{pm.cardExpYear}
                      </p>
                    </div>
                  </div>
                  <div className="card-actions">
                    {!pm.isDefault && (
                      <button onClick={() => handleSetDefault(pm.id)}>
                        Set as Default
                      </button>
                    )}
                    <button className="danger" onClick={() => handleDelete(pm.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}

              <button
                onClick={() => setShowAddForm(true)}
                className="add-payment-method-btn"
              >
                <span className="material-symbols-outlined">add</span>
                Add Payment Method
              </button>
            </>
          )}

          {!autoSubscribe && (
            <div style={{ marginTop: '2rem', textAlign: 'center' }}>
              <button
                onClick={() => navigate('/portal/billing')}
                style={{
                  padding: '0.75rem 2rem',
                  background: 'var(--bg-soft)',
                  color: 'var(--text)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-control)',
                  fontSize: '1rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Back to Dashboard
              </button>
            </div>
          )}
        </>
      )}

      {showAddForm && (
        <Elements stripe={stripePromise}>
          <AddPaymentMethodForm
            onSuccess={handleAddSuccess}
            onCancel={handleCancel}
            autoSubscribe={autoSubscribe}
          />
        </Elements>
      )}
    </div>
  );
}
