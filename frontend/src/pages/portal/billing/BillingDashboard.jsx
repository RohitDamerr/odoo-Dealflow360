import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import billingApi from '../../../api/billing.api';

export default function BillingDashboard() {
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadSubscription();
  }, []);

  const loadSubscription = async () => {
    try {
      setLoading(true);
      const data = await billingApi.getSubscription();
      setSubscription(data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load subscription');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!confirm('Are you sure you want to cancel your subscription? Access will continue until the end of your billing period.')) {
      return;
    }

    try {
      await billingApi.cancelSubscription();
      alert('Subscription canceled successfully');
      loadSubscription();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to cancel subscription');
    }
  };

  if (loading) {
    return (
      <div className="loading-spinner">
        <div className="spinner"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="billing-dashboard">
        <div className="error-message">{error}</div>
      </div>
    );
  }

  if (!subscription) {
    return (
      <div className="billing-dashboard">
        <h1>Billing & Subscription</h1>
        <div className="subscription-card">
          <p>No active subscription found.</p>
          <Link to="/portal/billing/plans">
            <button className="select-plan-btn">Choose a Plan</button>
          </Link>
        </div>
      </div>
    );
  }

  const usagePercent = subscription.usagePercent || 0;
  const isUnlimited = subscription.isUnlimited;
  const quotationsUsed = subscription.quotationsUsedThisPeriod || 0;
  const quotationsLimit = subscription.plan.quotationLimit;
  const quotationsRemaining = subscription.quotationsRemaining;

  const getStatusColor = (status) => {
    const map = {
      active: 'active',
      trialing: 'trialing',
      past_due: 'past_due',
      canceled: 'canceled'
    };
    return map[status] || 'active';
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const price = subscription.billingCycle === 'monthly' 
    ? subscription.plan.monthlyPrice 
    : subscription.plan.yearlyPrice;

  return (
    <div className="billing-dashboard">
      <h1>Billing & Subscription</h1>

      <div className="subscription-card">
        <div className="plan-name">{subscription.plan.name} Plan</div>
        
        <span className={`status-badge ${getStatusColor(subscription.status)}`}>
          {subscription.status.replace('_', ' ').toUpperCase()}
        </span>

        <div className="plan-price">
          ${price}
          <span className="period">/{subscription.billingCycle}</span>
        </div>

        {subscription.trialEndsAt && (
          <p style={{ color: 'var(--warn-text)', fontWeight: 600, marginBottom: '1rem' }}>
            Trial ends {formatDate(subscription.trialEndsAt)}
          </p>
        )}

        <div style={{ marginBottom: '1.5rem' }}>
          <p style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            <strong>Billing Cycle:</strong> {subscription.billingCycle}
          </p>
          <p style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            <strong>Current Period:</strong> {formatDate(subscription.currentPeriodStart)} - {formatDate(subscription.currentPeriodEnd)}
          </p>
          {subscription.scheduledPlanId && (
            <p style={{ color: 'var(--warn-text)', fontWeight: 600, marginTop: '1rem' }}>
              Scheduled downgrade at period end
            </p>
          )}
        </div>

        <div className="usage-section">
          <h3>Quotation Usage</h3>
          {isUnlimited ? (
            <p style={{ color: 'var(--text-muted)' }}>
              Unlimited quotations • {quotationsUsed} created this period
            </p>
          ) : (
            <>
              <div className="usage-stats">
                <span className="used">{quotationsUsed} used</span>
                <span className="limit">of {quotationsLimit} available</span>
              </div>
              <div className="progress-bar">
                <div 
                  className={`fill ${usagePercent >= 90 ? 'danger' : usagePercent >= 70 ? 'warning' : ''}`}
                  style={{ width: `${Math.min(usagePercent, 100)}%` }}
                ></div>
              </div>
              {quotationsRemaining !== null && quotationsRemaining <= 3 && quotationsRemaining > 0 && (
                <p style={{ color: 'var(--warn-text)', fontSize: '0.9rem', marginTop: '0.5rem' }}>
                  Only {quotationsRemaining} quotation{quotationsRemaining !== 1 ? 's' : ''} remaining this period
                </p>
              )}
              {quotationsRemaining === 0 && (
                <p style={{ color: 'var(--danger)', fontSize: '0.9rem', marginTop: '0.5rem', fontWeight: 600 }}>
                  Quotation limit reached. Upgrade your plan to continue.
                </p>
              )}
            </>
          )}
        </div>

        <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
          <Link to="/portal/billing/plans" style={{ flex: 1 }}>
            <button className="select-plan-btn">Change Plan</button>
          </Link>
          <Link to="/portal/billing/invoices" style={{ flex: 1 }}>
            <button className="select-plan-btn" style={{ background: 'var(--primary)' }}>
              View Invoices
            </button>
          </Link>
        </div>

        {subscription.status !== 'canceled' && price > 0 && (
          <div style={{ marginTop: '1rem' }}>
            <Link to="/portal/billing/payment-methods" style={{ width: '100%', display: 'block', marginBottom: '1rem' }}>
              <button className="select-plan-btn" style={{ background: 'var(--brown)' }}>
                Manage Payment Methods
              </button>
            </Link>
            <button 
              onClick={handleCancelSubscription}
              style={{
                width: '100%',
                padding: '0.75rem',
                background: 'transparent',
                color: 'var(--danger)',
                border: '1px solid var(--danger)',
                borderRadius: 'var(--radius-control)',
                fontSize: '0.9375rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Cancel Subscription
            </button>
          </div>
        )}
      </div>

      <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-card)', padding: '1.5rem' }}>
        <h3 style={{ color: 'var(--brown)', marginBottom: '1rem' }}>Features Included</h3>
        <ul className="features" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {subscription.plan.features.map((feature, idx) => (
            <li key={idx} style={{ padding: '0.5rem 0', display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
              <span style={{ color: 'var(--success)', fontWeight: 700 }}>✓</span>
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
